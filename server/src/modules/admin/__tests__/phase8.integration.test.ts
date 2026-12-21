import type { AddressInfo } from 'node:net';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { io as createSocketClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAppWithServices } from '../../../app.js';
import { parseEnv } from '../../../config/env.js';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { AuditLogModel } from '../../../core/audit/auditLog.model.js';
import { connectMongo, disconnectMongo, pingMongo } from '../../../core/db/mongo.js';
import { MemoryMailer } from '../../../core/mail/mailer.js';
import { CSRF_COOKIE_NAME } from '../../../core/security/csrf.js';
import { hashPassword } from '../../../core/security/password.js';
import { MemoryRateLimitStore } from '../../../core/security/rateLimit.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../../middleware/auth.js';
import { createHttpServer } from '../../../server.js';
import { attachExecutionSocket } from '../../../sockets/executionSocket.js';
import { AuthRepository } from '../../auth/index.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

describe('Phase 8 Admin Governance, Real-Time Suspend, GDPR Export & Deletion Cascade', () => {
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
    const collections = Object.values(mongoose.connection.collections);
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });

  function buildBundle(mailer = new MemoryMailer()) {
    const env = parseEnv(
      makeValidRawEnv({
        MONGODB_URI: mongod.getUri(),
        FEATURE_TERMINAL: 'true',
        FEATURE_EXTENSIONS: 'true',
        FEATURE_AI: 'true',
        FEATURE_EXECUTION: 'false'
      })
    );
    return {
      mailer,
      ...createAppWithServices({
        env,
        mailer,
        rateLimitStore,
        readinessChecks: { checkMongo: pingMongo, checkRedis: async () => true }
      })
    };
  }

  async function registerAndLogin(
    app: ReturnType<typeof createAppWithServices>['app'],
    email: string,
    name = 'Regular User'
  ) {
    await request(app).post('/api/v1/auth/register').send({
      name,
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
      userId: String(login.body.data.user.id),
      access,
      csrf,
      cookie: `${ACCESS_COOKIE_NAME}=${access}; ${REFRESH_COOKIE_NAME}=${refresh}; ${CSRF_COOKIE_NAME}=${csrf}`
    };
  }

  async function seedAdminAndLogin(
    app: ReturnType<typeof createAppWithServices>['app'],
    email: string
  ) {
    const repo = new AuthRepository();
    const passwordHash = await hashPassword('AdminPassword!1234');
    await repo.upsertCliAdminUser({
      name: 'CLI Seeded Admin',
      email,
      emailCanonical: email,
      passwordHash
    });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'AdminPassword!1234' });
    const access = getCookie(login.headers['set-cookie'], ACCESS_COOKIE_NAME);
    const refresh = getCookie(login.headers['set-cookie'], REFRESH_COOKIE_NAME);
    const csrf = getCookie(login.headers['set-cookie'], CSRF_COOKIE_NAME);
    return {
      userId: String(login.body.data.user.id),
      access,
      csrf,
      cookie: `${ACCESS_COOKIE_NAME}=${access}; ${REFRESH_COOKIE_NAME}=${refresh}; ${CSRF_COOKIE_NAME}=${csrf}`
    };
  }

  it('TC-SEC-P8-01 & EC-050 block non-admin access, expose no HTTP admin bootstrap, and protect the last active admin', async () => {
    const { app } = buildBundle();
    const regular = await registerAndLogin(app, 'member@example.com');
    const admin = await seedAdminAndLogin(app, 'root-admin@example.com');

    // Non-admin user gets 403 FORBIDDEN on admin endpoints
    const forbidden = await request(app).get('/api/v1/admin/users').set('Cookie', regular.cookie);
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    // Public HTTP admin bootstrap route must never exist
    const noBootstrap = await request(app)
      .post('/api/v1/admin/bootstrap')
      .send({ email: 'hacker@example.com', password: 'StrongPassword!123' });
    expect(noBootstrap.status).toBe(404);

    // EC-050: Last active admin cannot demote or suspend themselves
    const demoteLast = await request(app)
      .patch(`/api/v1/admin/users/${admin.userId}/role`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ role: 'user' });
    expect(demoteLast.status).toBe(400);
    expect(demoteLast.body.error.code).toBe('VALIDATION_FAILED');

    const suspendLast = await request(app)
      .post(`/api/v1/admin/users/${admin.userId}/suspend`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Self-suspension test' });
    expect(suspendLast.status).toBe(400);
    expect(suspendLast.body.error.code).toBe('VALIDATION_FAILED');

    // Promoting a second admin allows demoting the first
    const promoteSecond = await request(app)
      .patch(`/api/v1/admin/users/${regular.userId}/role`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ role: 'admin' });
    expect(promoteSecond.status).toBe(200);
    expect(promoteSecond.body.data.user.role).toBe('admin');

    const demoteFirst = await request(app)
      .patch(`/api/v1/admin/users/${admin.userId}/role`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ role: 'user' });
    expect(demoteFirst.status).toBe(200);
    expect(demoteFirst.body.data.user.role).toBe('user');
  });

  it('TC-SEC-P8-02 / EC-024 / TC-SEC-P8-03 revokes sessions, terminates terminals, force-disconnects live Socket.IO, and writes AuditLogs on suspend', async () => {
    const { app, adminService, executionsService, keyRing, authStatusChecker } = buildBundle();
    const server = createHttpServer(app);
    const execSocket = attachExecutionSocket({
      httpServer: server,
      clientOrigin: 'http://localhost:5173',
      keyRing,
      authStatusChecker,
      isJobOwnedByUser: async () => false
    });
    adminService.setForceDisconnectHandler(async (userId, reason) => {
      await execSocket.disconnectUserSockets(userId, reason);
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const victim = await registerAndLogin(app, 'victim@example.com');
      const admin = await seedAdminAndLogin(app, 'ops-admin@example.com');

      // Create a project & terminal session for victim
      const proj = await request(app)
        .post('/api/v1/projects')
        .set('Cookie', victim.cookie)
        .set('X-CSRF-Token', victim.csrf)
        .send({
          name: 'VictimApp',
          language: 'javascript',
          template: 'blank-js',
          visibility: 'private'
        });
      expect(proj.status).toBe(201);

      const term = await request(app)
        .post('/api/v1/terminal/sessions')
        .set('Cookie', victim.cookie)
        .set('X-CSRF-Token', victim.csrf)
        .send({ projectId: proj.body.data.project.id });
      expect(term.status).toBe(201);

      // Connect victim over live authenticated Socket.IO /executions
      const victimSocket = createSocketClient(`${baseUrl}/executions`, {
        auth: { token: victim.access },
        transports: ['websocket'],
        reconnection: false
      });
      await new Promise<void>((resolve, reject) => {
        victimSocket.once('connect', () => resolve());
        victimSocket.once('connect_error', reject);
      });

      const disconnectPromise = new Promise<string>((resolve) => {
        victimSocket.once('disconnect', (reason) => resolve(reason));
      });

      // Admin suspends victim
      const suspendRes = await request(app)
        .post(`/api/v1/admin/users/${victim.userId}/suspend`)
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .send({ reason: 'Abuse detected' });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.user.status).toBe('suspended');
      expect(suspendRes.body.data.revokedSessions).toBeGreaterThanOrEqual(1);
      expect(suspendRes.body.data.terminatedTerminals).toBe(1);

      // Live WebSocket must be force-disconnected immediately (TC-SEC-P8-02)
      const disconnectReason = await disconnectPromise;
      expect(disconnectReason).toBeTruthy();

      // Victim's next HTTP request fails immediately with 403 ACCOUNT_SUSPENDED (EC-024)
      const nextReq = await request(app).get('/api/v1/auth/me').set('Cookie', victim.cookie);
      expect(nextReq.status).toBe(403);
      expect(nextReq.body.error.code).toBe('ACCOUNT_SUSPENDED');

      // Admin toggles language & verifies queue + AuditLogs (TC-SEC-P8-03)
      const langToggle = await request(app)
        .patch('/api/v1/admin/languages/python')
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .send({ enabled: false });
      expect(langToggle.status).toBe(200);
      expect(langToggle.body.data.language.enabled).toBe(false);

      const queueRes = await request(app).get('/api/v1/admin/queue').set('Cookie', admin.cookie);
      expect(queueRes.status).toBe(200);
      expect(queueRes.body.data.activeTerminalSessions).toBe(0);

      const auditRes = await request(app)
        .get('/api/v1/admin/audit-logs')
        .set('Cookie', admin.cookie);
      expect(auditRes.status).toBe(200);
      const actions = (auditRes.body.data.logs as Array<{ action: string }>).map((l) => l.action);
      expect(actions).toContain('admin.user_suspended');
      expect(actions).toContain('admin.language_toggled');

      // EC-052: graceful execution drain completes cleanly
      await expect(executionsService.drainActiveJobs()).resolves.toBeUndefined();
    } finally {
      await execSocket.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('EC-025 & EC-040 support profile/timezone updates, redacted GDPR export, 7-day grace deletion, and idempotent cascade purge preserving anonymized AuditLogs', async () => {
    const mailer = new MemoryMailer();
    const { app, usersService } = buildBundle(mailer);
    const alice = await registerAndLogin(app, 'alice@example.com', 'Alice Dev');

    // Create project, goal, bookmark, and encrypted BYO AI key for Alice
    const proj = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', alice.cookie)
      .set('X-CSRF-Token', alice.csrf)
      .send({
        name: 'ExportMe',
        language: 'javascript',
        template: 'blank-js',
        visibility: 'private'
      });
    expect(proj.status).toBe(201);

    await request(app)
      .post('/api/v1/goals')
      .set('Cookie', alice.cookie)
      .set('X-CSRF-Token', alice.csrf)
      .send({ goalType: 'daily_minutes', target: 45, timezone: 'Asia/Kolkata' });

    await request(app)
      .post('/api/v1/docs/bookmarks')
      .set('Cookie', alice.cookie)
      .set('X-CSRF-Token', alice.csrf)
      .send({
        docKey: 'mdn-js',
        title: 'MDN JavaScript',
        url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript'
      });

    await request(app)
      .put('/api/v1/ai/byo-key')
      .set('Cookie', alice.cookie)
      .set('X-CSRF-Token', alice.csrf)
      .send({
        apiKey: 'sk-super-secret-never-export-123456',
        baseUrl: 'https://api.openai.com/v1',
        defaultModel: 'gpt-4o-mini'
      });

    // Update profile timezone (EC-040)
    const profilePatch = await request(app)
      .patch('/api/v1/users/me/profile')
      .set('Cookie', alice.cookie)
      .set('X-CSRF-Token', alice.csrf)
      .send({ name: 'Alice Updated', timezone: 'Asia/Kolkata' });
    expect(profilePatch.status).toBe(200);
    expect(profilePatch.body.data.timezoneNotice).toContain('EC-040');

    // GDPR export includes projects & files but NEVER leaks passwordHash or API keys
    const exportRes = await request(app).get('/api/v1/users/me/export').set('Cookie', alice.cookie);
    expect(exportRes.status).toBe(200);
    const serializedExport = JSON.stringify(exportRes.body.data);
    expect(exportRes.body.data.projects).toHaveLength(1);
    expect(exportRes.body.data.projects[0].files.length).toBeGreaterThanOrEqual(1);
    expect(exportRes.body.data.goalsCount).toBe(1);
    expect(exportRes.body.data.bookmarksCount).toBe(1);
    expect(serializedExport).not.toContain('passwordHash');
    expect(serializedExport).not.toContain('sk-super-secret-never-export');

    // Wrong confirmation email rejected
    const badDelete = await request(app)
      .post('/api/v1/users/me/delete-request')
      .set('Cookie', alice.cookie)
      .set('X-CSRF-Token', alice.csrf)
      .send({ confirmEmail: 'wrong@example.com' });
    expect(badDelete.status).toBe(400);

    // Valid deletion request schedules 7-day grace window & revokes active session immediately
    const delRes = await request(app)
      .post('/api/v1/users/me/delete-request')
      .set('Cookie', alice.cookie)
      .set('X-CSRF-Token', alice.csrf)
      .send({ confirmEmail: 'alice@example.com', reason: 'Closing test account' });
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deletion.status).toBe('deleted');
    expect(delRes.body.data.deletion.graceDays).toBe(7);

    // Next request with revoked session fails immediately
    const afterDel = await request(app).get('/api/v1/auth/me').set('Cookie', alice.cookie);
    expect(afterDel.status).toBe(401);

    // Confirmation email was queued
    expect(
      mailer.sent.some((m) => m.to === 'alice@example.com' && m.subject.includes('deletion'))
    ).toBe(true);

    // Running purge before 7 days deletes 0 users
    const earlyPurge = await usersService.purgeExpiredDeletedUsers(new Date());
    expect(earlyPurge).toHaveLength(0);

    // Running purge after 8 days executes full cascade and anonymizes AuditLogs
    const eightDaysLater = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    const purged = await usersService.purgeExpiredDeletedUsers(eightDaysLater);
    expect(purged).toHaveLength(1);
    expect(purged[0]?.userDeleted).toBe(true);
    expect(purged[0]?.deletedFilesAndProjects).toBeGreaterThanOrEqual(2);
    expect(purged[0]?.deletedAiRecords).toBeGreaterThanOrEqual(1);
    expect(purged[0]?.deletedGoalsAndActivity).toBeGreaterThanOrEqual(1);
    expect(purged[0]?.deletedBookmarks).toBe(1);

    // AuditLogs retained in anonymized form (EC-025)
    const remainingAudits = await AuditLogModel.find({}).lean().exec();
    expect(remainingAudits.length).toBeGreaterThanOrEqual(2);
    expect(remainingAudits.every((a) => a.actorId === null)).toBe(true);

    // Re-running purge is idempotent (0 additional users)
    const rerun = await usersService.purgeExpiredDeletedUsers(eightDaysLater);
    expect(rerun).toHaveLength(0);
  });
});
