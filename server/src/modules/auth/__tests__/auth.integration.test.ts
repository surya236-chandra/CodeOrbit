import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { parseEnv } from '../../../config/env.js';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { AuditLogModel } from '../../../core/audit/auditLog.model.js';
import { connectMongo, disconnectMongo, pingMongo } from '../../../core/db/mongo.js';
import { MemoryMailer } from '../../../core/mail/mailer.js';
import { CSRF_COOKIE_NAME } from '../../../core/security/csrf.js';
import { MemoryRateLimitStore } from '../../../core/security/rateLimit.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../../middleware/auth.js';
import { EmailTokenModel, SessionModel, SettingsModel, UserModel } from '../model.js';

function extractCookieValue(setCookieHeader: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  for (const raw of list) {
    const match = raw.match(new RegExp(`^${name}=([^;]+)`));
    if (match?.[1]) return decodeURIComponent(match[1]);
  }
  return '';
}

function buildCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .filter(([, v]) => v.length > 0)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

describe('Phase 1 Auth Module Integration & Security Suite', () => {
  let mongod: MongoMemoryServer;
  let mailer: MemoryMailer;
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
    mailer = new MemoryMailer();
    rateLimitStore = new MemoryRateLimitStore();
    await Promise.all([
      UserModel.deleteMany({}),
      SessionModel.deleteMany({}),
      EmailTokenModel.deleteMany({}),
      SettingsModel.deleteMany({}),
      AuditLogModel.deleteMany({})
    ]);
  });

  function buildApp(opts: { refreshGraceMs?: number; loginRateLimitMax?: number } = {}) {
    const env = parseEnv(makeValidRawEnv({ MONGODB_URI: mongod.getUri() }));
    return createApp({
      env,
      mailer,
      rateLimitStore,
      refreshGraceMs: opts.refreshGraceMs,
      loginRateLimitMax: opts.loginRateLimitMax,
      readinessChecks: {
        checkMongo: pingMongo,
        checkRedis: async () => true
      }
    });
  }

  async function registerAndLogin(
    app: ReturnType<typeof createApp>,
    email = 'surya@example.com',
    password = 'StrongPassword!123'
  ) {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Surya',
      email,
      password
    });

    const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
    const rawSetCookie = loginRes.headers['set-cookie'];
    const access = extractCookieValue(rawSetCookie, ACCESS_COOKIE_NAME);
    const refresh = extractCookieValue(rawSetCookie, REFRESH_COOKIE_NAME);
    const csrf = extractCookieValue(rawSetCookie, CSRF_COOKIE_NAME);

    return {
      loginRes,
      access,
      refresh,
      csrf,
      cookieHeader: buildCookieHeader({
        [ACCESS_COOKIE_NAME]: access,
        [REFRESH_COOKIE_NAME]: refresh,
        [CSRF_COOKIE_NAME]: csrf
      })
    };
  }

  it('EC-053 duplicate email registration returns identical generic response to prevent account enumeration', async () => {
    const app = buildApp();
    const first = await request(app).post('/api/v1/auth/register').send({
      name: 'Surya',
      email: 'Surya@Example.com',
      password: 'StrongPassword!123'
    });
    const second = await request(app).post('/api/v1/auth/register').send({
      name: 'Other Person',
      email: 'surya@example.com',
      password: 'DifferentPassword!456'
    });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.data).toEqual(first.body.data);
    expect(mailer.sent.map((m) => m.metadata?.kind)).toEqual(['verify', 'already_registered']);
  });

  it('EC-056 email verification token succeeds once and returns 410 TOKEN_EXPIRED on reuse', async () => {
    const app = buildApp();
    await request(app).post('/api/v1/auth/register').send({
      name: 'Surya',
      email: 'verify@example.com',
      password: 'StrongPassword!123'
    });

    const token = mailer.sent[0]?.metadata?.token ?? '';
    expect(token.length).toBeGreaterThan(16);

    const firstVerify = await request(app).post('/api/v1/auth/verify-email').send({ token });
    expect(firstVerify.status).toBe(200);
    expect(firstVerify.body.data).toEqual({ verified: true });

    const secondVerify = await request(app).post('/api/v1/auth/verify-email').send({ token });
    expect(secondVerify.status).toBe(410);
    expect(secondVerify.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('SEC-02 login sets HttpOnly SameSite=Lax cookies and state-changing auth routes enforce CSRF', async () => {
    const app = buildApp();
    const { loginRes, cookieHeader, csrf } = await registerAndLogin(app);

    const setCookies = (loginRes.headers['set-cookie'] ?? []) as unknown as string[];
    const accessLine = setCookies.find((c) => c.startsWith(`${ACCESS_COOKIE_NAME}=`)) ?? '';
    const refreshLine = setCookies.find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`)) ?? '';
    expect(accessLine).toContain('HttpOnly');
    expect(accessLine).toContain('SameSite=Lax');
    expect(refreshLine).toContain('HttpOnly');
    expect(refreshLine).toContain('SameSite=Lax');

    // GET /me works and never returns passwordHash
    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('surya@example.com');
    expect(JSON.stringify(meRes.body)).not.toContain('passwordHash');

    // Logout without CSRF header -> 403 FORBIDDEN
    const noCsrfLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader)
      .send({});
    expect(noCsrfLogout.status).toBe(403);
    expect(noCsrfLogout.body.error.code).toBe('FORBIDDEN');

    // Logout with valid CSRF header -> 200
    const okLogout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(okLogout.status).toBe(200);

    // Subsequent /me with revoked session -> 401
    const afterLogout = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader);
    expect(afterLogout.status).toBe(401);
  });

  it('EC-021 refresh token reuse revokes entire session family, clears cookies, and writes AuditLogs', async () => {
    // Disable grace window to simulate delayed stolen-token replay
    const app = buildApp({ refreshGraceMs: 0 });
    const { refresh: refresh1, csrf: csrf1, cookieHeader: cookie1 } = await registerAndLogin(app);

    // Legitimate rotation -> refresh2
    const rot1 = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1)
      .set('X-CSRF-Token', csrf1);
    expect(rot1.status).toBe(200);
    const refresh2 = extractCookieValue(rot1.headers['set-cookie'], REFRESH_COOKIE_NAME);
    const csrf2 = extractCookieValue(rot1.headers['set-cookie'], CSRF_COOKIE_NAME);
    expect(refresh2).not.toBe(refresh1);

    // Attacker replays old rotated refresh1 -> 401 TOKEN_REUSED + full family revoked!
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookie1)
      .set('X-CSRF-Token', csrf1);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('TOKEN_REUSED');

    // Victim's newest refresh2 in the SAME family is now also revoked!
    const victimRetry = await request(app)
      .post('/api/v1/auth/refresh')
      .set(
        'Cookie',
        buildCookieHeader({ [REFRESH_COOKIE_NAME]: refresh2, [CSRF_COOKIE_NAME]: csrf2 })
      )
      .set('X-CSRF-Token', csrf2);
    expect(victimRetry.status).toBe(401);
    expect(victimRetry.body.error.code).toBe('TOKEN_REUSED');

    const audit = await AuditLogModel.findOne({ action: 'auth.refresh_token_reused' }).lean();
    expect(audit).not.toBeNull();
  });

  it('EC-022 concurrent refresh calls from two tabs coalesce inside grace window without false TOKEN_REUSED', async () => {
    const app = buildApp({ refreshGraceMs: 5000 });
    const { cookieHeader, csrf } = await registerAndLogin(app);

    const first = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf);
    const second = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader)
      .set('X-CSRF-Token', csrf);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
  });

  it('EC-023 password reset consumes token once and immediately revokes all active sessions across devices', async () => {
    const app = buildApp();
    const device1 = await registerAndLogin(app, 'reset@example.com', 'OldPassword!123');
    const device2Login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'reset@example.com', password: 'OldPassword!123' });
    const device2Access = extractCookieValue(
      device2Login.headers['set-cookie'],
      ACCESS_COOKIE_NAME
    );

    await request(app).post('/api/v1/auth/forgot-password').send({ email: 'reset@example.com' });
    const resetMsg = mailer.sent.find((m) => m.metadata?.kind === 'reset');
    const resetToken = resetMsg?.metadata?.token ?? '';
    expect(resetToken.length).toBeGreaterThan(16);

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      password: 'BrandNewPassword!456'
    });
    expect(resetRes.status).toBe(200);

    // Reusing reset token fails with 410 TOKEN_EXPIRED
    const reuseReset = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      password: 'AnotherPassword!789'
    });
    expect(reuseReset.status).toBe(410);
    expect(reuseReset.body.error.code).toBe('TOKEN_EXPIRED');

    // Both previously active devices are immediately revoked
    const d1Me = await request(app).get('/api/v1/auth/me').set('Cookie', device1.cookieHeader);
    const d2Me = await request(app)
      .get('/api/v1/auth/me')
      .set('Cookie', `${ACCESS_COOKIE_NAME}=${device2Access}`);
    expect(d1Me.status).toBe(401);
    expect(d2Me.status).toBe(401);
  });

  it('EC-058 brute-force login triggers per-(IP+email) throttling with 429 RATE_LIMITED and Retry-After', async () => {
    const app = buildApp({ loginRateLimitMax: 3 });
    await request(app).post('/api/v1/auth/register').send({
      name: 'Surya',
      email: 'throttle@example.com',
      password: 'StrongPassword!123'
    });

    for (let i = 0; i < 3; i += 1) {
      const attempt = await request(app).post('/api/v1/auth/login').send({
        email: 'throttle@example.com',
        password: 'WrongPassword!123'
      });
      expect(attempt.status).toBe(401);
    }

    const blocked = await request(app).post('/api/v1/auth/login').send({
      email: 'throttle@example.com',
      password: 'StrongPassword!123'
    });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('EC-019 rate-limit store outage fails auth login CLOSED with 503 SERVICE_UNAVAILABLE', async () => {
    const app = buildApp();
    rateLimitStore.setUnavailable(true);

    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'any@example.com',
      password: 'StrongPassword!123'
    });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });

  it('EC-024 suspended user is blocked mid-session with 403 ACCOUNT_SUSPENDED', async () => {
    const app = buildApp();
    const { cookieHeader } = await registerAndLogin(app, 'suspend@example.com');

    await UserModel.updateOne({ email: 'suspend@example.com' }, { $set: { status: 'suspended' } });

    const meRes = await request(app).get('/api/v1/auth/me').set('Cookie', cookieHeader);
    expect(meRes.status).toBe(403);
    expect(meRes.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('EC-008 & EC-065 cross-user session delete returns 404 NOT_FOUND and self-revoke requires confirmSelf', async () => {
    const app = buildApp();
    const userA = await registerAndLogin(app, 'usera@example.com');
    const userB = await registerAndLogin(app, 'userb@example.com');

    const sessionsA = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Cookie', userA.cookieHeader);
    expect(sessionsA.status).toBe(200);
    const sessionAId = sessionsA.body.data.sessions[0].id as string;
    expect(sessionsA.body.data.sessions[0].isCurrent).toBe(true);

    // User B tries to delete User A's session -> 404 NOT_FOUND (anti-enumeration)
    const crossDelete = await request(app)
      .delete(`/api/v1/auth/sessions/${sessionAId}`)
      .set('Cookie', userB.cookieHeader)
      .set('X-CSRF-Token', userB.csrf)
      .send({ confirmSelf: false });
    expect(crossDelete.status).toBe(404);
    expect(crossDelete.body.error.code).toBe('NOT_FOUND');

    // User A tries to revoke own current session without confirmSelf -> 400 VALIDATION_FAILED
    const unconfirmedSelf = await request(app)
      .delete(`/api/v1/auth/sessions/${sessionAId}`)
      .set('Cookie', userA.cookieHeader)
      .set('X-CSRF-Token', userA.csrf)
      .send({ confirmSelf: false });
    expect(unconfirmedSelf.status).toBe(400);
    expect(unconfirmedSelf.body.error.code).toBe('VALIDATION_FAILED');

    // User A confirms self-revoke -> 200
    const confirmedSelf = await request(app)
      .delete(`/api/v1/auth/sessions/${sessionAId}`)
      .set('Cookie', userA.cookieHeader)
      .set('X-CSRF-Token', userA.csrf)
      .send({ confirmSelf: true });
    expect(confirmedSelf.status).toBe(200);
    expect(confirmedSelf.body.data).toEqual({ revoked: true, revokedCurrent: true });
  });
});
