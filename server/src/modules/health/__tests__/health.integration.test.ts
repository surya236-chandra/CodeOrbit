import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { parseEnv } from '../../../config/env.js';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { connectMongo, disconnectMongo, pingMongo } from '../../../core/db/mongo.js';
import { createHttpServer } from '../../../server.js';

describe('Phase 0 Health, Security Middleware & MongoDB Integration', () => {
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectMongo(mongod.getUri());
  });

  afterAll(async () => {
    await disconnectMongo();
    await mongod.stop();
  });

  function buildTestApp(
    overrides: {
      checkMongo?: () => Promise<boolean>;
      checkRedis?: () => Promise<boolean>;
      jsonBodyLimit?: string;
    } = {}
  ) {
    const env = parseEnv(makeValidRawEnv({ MONGODB_URI: mongod.getUri() }));
    return createApp({
      env,
      jsonBodyLimit: overrides.jsonBodyLimit,
      readinessChecks: {
        checkMongo: overrides.checkMongo ?? pingMongo,
        checkRedis: overrides.checkRedis ?? (async () => true)
      }
    });
  }

  it('TC-ARCH-P0-02 GET /api/v1/healthz returns 200 with uniform envelope and matching X-Request-Id', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/api/v1/healthz').set('X-Request-Id', 'req_trace_001');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('req_trace_001');
    expect(res.body).toMatchObject({
      success: true,
      data: { status: 'ok' },
      error: null,
      requestId: 'req_trace_001'
    });
    expect(typeof res.body.data.uptimeSec).toBe('number');
  });

  it('TC-ARCH-P0-03 GET /api/v1/readyz returns 200 when live mongodb-memory-server and Redis are healthy', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/api/v1/readyz');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({
      status: 'ready',
      dependencies: { mongo: 'up', redis: 'up' }
    });
  });

  it('EC-020 GET /api/v1/readyz returns 503 SERVICE_UNAVAILABLE with Retry-After when Mongo is down', async () => {
    const app = buildTestApp({ checkMongo: async () => false });
    const res = await request(app).get('/api/v1/readyz');

    expect(res.status).toBe(503);
    expect(res.headers['retry-after']).toBe('5');
    expect(res.body).toMatchObject({
      success: false,
      data: null,
      error: {
        code: 'SERVICE_UNAVAILABLE',
        details: { mongo: 'down', redis: 'up' }
      }
    });
  });

  it('EC-019 GET /api/v1/readyz fails closed with 503 SERVICE_UNAVAILABLE when Redis is down', async () => {
    const app = buildTestApp({ checkRedis: async () => false });
    const res = await request(app).get('/api/v1/readyz');

    expect(res.status).toBe(503);
    expect(res.headers['retry-after']).toBe('5');
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.body.error.details).toEqual({ mongo: 'up', redis: 'down' });
  });

  it('TC-ARCH-P0-04 GET /api/v1/config/features exposes only the 6 boolean flags and zero secrets', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/api/v1/config/features');

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      FEATURE_EXECUTION: false,
      FEATURE_TERMINAL: false,
      FEATURE_AI: false,
      FEATURE_GITHUB_PUSH: false,
      FEATURE_EXTENSIONS: false,
      FEATURE_PREVIEW: false
    });
    expect(JSON.stringify(res.body)).not.toContain('JWT_ACCESS_SECRET');
    expect(JSON.stringify(res.body)).not.toContain('RUNNER_SERVICE_TOKEN');
  });

  it('EC-155 CORS allows configured CLIENT_ORIGIN, rejects unlisted origins, and sets Helmet security headers', async () => {
    const app = buildTestApp();

    const allowed = await request(app)
      .get('/api/v1/healthz')
      .set('Origin', 'http://localhost:5173');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['content-security-policy']).toContain("default-src 'self'");
    expect(allowed.headers['x-powered-by']).toBeUndefined();

    const blocked = await request(app)
      .get('/api/v1/healthz')
      .set('Origin', 'https://evil.example.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('EC-153 oversized JSON request body is rejected with 413 FILE_TOO_LARGE', async () => {
    const app = buildTestApp({ jsonBodyLimit: '1kb' });
    const huge = { payload: 'a'.repeat(4096) };

    const res = await request(app).post('/api/v1/healthz').send(huge);
    expect(res.status).toBe(413);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('TC-SEC-P0-03 NoSQL operator injection payload ($ne / dotted key) is rejected with 400 VALIDATION_FAILED', async () => {
    const app = buildTestApp();

    const bodyAttack = await request(app)
      .post('/api/v1/healthz')
      .send({ email: { $ne: null } });
    expect(bodyAttack.status).toBe(400);
    expect(bodyAttack.body.error.code).toBe('VALIDATION_FAILED');

    const queryAttack = await request(app).get('/api/v1/healthz?user.role=admin');
    expect(queryAttack.status).toBe(400);
    expect(queryAttack.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('EC-154 HTTP server factory configures Slowloris headersTimeout and requestTimeout', () => {
    const app = buildTestApp();
    const srv = createHttpServer(app);
    expect(srv.headersTimeout).toBe(10000);
    expect(srv.requestTimeout).toBe(30000);
    expect(srv.keepAliveTimeout).toBe(5000);
  });

  it('unknown routes return uniform 404 NOT_FOUND envelope with requestId', async () => {
    const app = buildTestApp();
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(typeof res.body.requestId).toBe('string');
  });
});
