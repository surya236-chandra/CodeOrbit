import { strToU8, unzipSync, zipSync } from 'fflate';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { parseEnv } from '../../../config/env.js';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { connectMongo, disconnectMongo, pingMongo } from '../../../core/db/mongo.js';
import { MemoryMailer } from '../../../core/mail/mailer.js';
import { StorageQuotaModel } from '../../../core/quota/storageQuota.js';
import { CSRF_COOKIE_NAME } from '../../../core/security/csrf.js';
import { MemoryRateLimitStore } from '../../../core/security/rateLimit.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../../middleware/auth.js';
import { EmailTokenModel, SessionModel, SettingsModel, UserModel } from '../../auth/model.js';
import { FileModel, FileRevisionModel } from '../../files/model.js';
import { ProjectModel } from '../model.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

describe('Phase 2.1 Projects CRUD, Ownership, Quotas & ZIP Safety', () => {
  let mongod: MongoMemoryServer;
  let rateLimitStore: MemoryRateLimitStore;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectMongo(mongod.getUri());
  });

  afterAll(async () => {
    await disconnectMongo();
    await mongod.stop();
  });

  beforeEach(async () => {
    rateLimitStore = new MemoryRateLimitStore();
    await Promise.all([
      UserModel.deleteMany({}),
      SessionModel.deleteMany({}),
      EmailTokenModel.deleteMany({}),
      SettingsModel.deleteMany({}),
      ProjectModel.deleteMany({}),
      FileModel.deleteMany({}),
      FileRevisionModel.deleteMany({}),
      StorageQuotaModel.deleteMany({})
    ]);
  });

  function buildApp(envOverrides: Record<string, string> = {}) {
    const env = parseEnv(makeValidRawEnv({ MONGODB_URI: mongod.getUri(), ...envOverrides }));
    return createApp({
      env,
      mailer: new MemoryMailer(),
      rateLimitStore,
      readinessChecks: { checkMongo: pingMongo, checkRedis: async () => true }
    });
  }

  async function authAs(app: ReturnType<typeof createApp>, email: string) {
    await request(app).post('/api/v1/auth/register').send({
      name: 'User',
      email,
      password: 'StrongPassword!123'
    });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'StrongPassword!123' });
    const access = getCookie(login.headers['set-cookie'], ACCESS_COOKIE_NAME);
    const refresh = getCookie(login.headers['set-cookie'], REFRESH_COOKIE_NAME);
    const csrf = getCookie(login.headers['set-cookie'], CSRF_COOKIE_NAME);
    return {
      csrf,
      cookie: `${ACCESS_COOKIE_NAME}=${access}; ${REFRESH_COOKIE_NAME}=${refresh}; ${CSRF_COOKIE_NAME}=${csrf}`
    };
  }

  it('creates projects from templates, auto-suffixes duplicate names, enforces project quota, and isolates owners (EC-008)', async () => {
    const app = buildApp({ LIMIT_PROJECTS_PER_USER: '3' });
    const userA = await authAs(app, 'a@example.com');
    const userB = await authAs(app, 'b@example.com');

    const tplRes = await request(app).get('/api/v1/templates');
    expect(tplRes.status).toBe(200);
    expect(tplRes.body.data.templates.length).toBeGreaterThanOrEqual(6);

    const p1 = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ name: 'Demo', language: 'javascript', template: 'node-starter' });
    expect(p1.status).toBe(201);
    expect(p1.body.data.project.name).toBe('Demo');
    expect(p1.body.data.project.storageBytes).toBeGreaterThan(0);

    // Duplicate name auto-suffixed
    const p2 = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ name: 'Demo', language: 'python', template: 'python-starter' });
    expect(p2.status).toBe(201);
    expect(p2.body.data.project.name).toBe('Demo (1)');

    // Duplicate project action works
    const p3 = await request(app)
      .post(`/api/v1/projects/${p1.body.data.project.id}/duplicate`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf);
    expect(p3.status).toBe(201);

    // 4th project exceeds LIMIT_PROJECTS_PER_USER=3
    const p4 = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ name: 'Overflow', language: 'javascript', template: 'blank-js' });
    expect(p4.status).toBe(413);
    expect(p4.body.error.code).toBe('QUOTA_EXCEEDED');

    // EC-008: User B cannot read, update, export, or delete User A's project -> 404 NOT_FOUND
    const crossGet = await request(app)
      .get(`/api/v1/projects/${p1.body.data.project.id}`)
      .set('Cookie', userB.cookie);
    expect(crossGet.status).toBe(404);
    expect(crossGet.body.error.code).toBe('NOT_FOUND');

    const crossDel = await request(app)
      .delete(`/api/v1/projects/${p1.body.data.project.id}`)
      .set('Cookie', userB.cookie)
      .set('X-CSRF-Token', userB.csrf);
    expect(crossDel.status).toBe(404);
  });

  it('EC-080 exports project as valid ZIP and EC-048 / EC-079 rejects traversal/zip-bomb while skipping binary files', async () => {
    const app = buildApp();
    const user = await authAs(app, 'zip@example.com');

    const created = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ name: 'ZipProj', language: 'javascript', template: 'node-starter' });
    const projectId = created.body.data.project.id as string;

    // Export ZIP
    const exportRes = await request(app)
      .get(`/api/v1/projects/${projectId}/export`)
      .set('Cookie', user.cookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(exportRes.status).toBe(200);
    const unzipped = unzipSync(new Uint8Array(exportRes.body as Buffer));
    expect(Object.keys(unzipped)).toContain('src/index.js');

    // EC-048: Path traversal inside ZIP -> 422 ARCHIVE_REJECTED
    const traversalZip = zipSync({ '../evil.js': strToU8('alert(1)') });
    const badZipRes = await request(app)
      .post(`/api/v1/projects/${projectId}/import`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Content-Type', 'application/zip')
      .send(Buffer.from(traversalZip));
    expect(badZipRes.status).toBe(422);
    expect(badZipRes.body.error.code).toBe('ARCHIVE_REJECTED');

    // EC-048: High compression ratio zip bomb (>100:1) -> 422 ARCHIVE_REJECTED
    const bombPayload = new Uint8Array(200_000).fill(65); // 200KB of 'A' compresses to ~250 bytes (>800:1 ratio)
    const bombZip = zipSync({ 'bomb.txt': bombPayload }, { level: 9 });
    const bombRes = await request(app)
      .post(`/api/v1/projects/${projectId}/import`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Content-Type', 'application/zip')
      .send(Buffer.from(bombZip));
    expect(bombRes.status).toBe(422);
    expect(bombRes.body.error.code).toBe('ARCHIVE_REJECTED');

    // EC-079: Safe ZIP with one valid text file + one PNG binary file imports text and reports skipped binary
    const mixedZip = zipSync({
      'imported/hello.ts': strToU8('export const x = 42;\n'),
      'imported/logo.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    });
    const mixedRes = await request(app)
      .post(`/api/v1/projects/${projectId}/import`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Content-Type', 'application/zip')
      .send(Buffer.from(mixedZip));
    expect(mixedRes.status).toBe(200);
    expect(mixedRes.body.data.importedCount).toBe(1);
    expect(mixedRes.body.data.skipped).toHaveLength(1);
    expect(mixedRes.body.data.skipped[0].path).toBe('imported/logo.png');
  });
});
