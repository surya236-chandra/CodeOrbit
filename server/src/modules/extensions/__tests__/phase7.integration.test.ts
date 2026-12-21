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
import { MemoryRateLimitStore } from '../../../core/security/rateLimit.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../../middleware/auth.js';
import { createHttpServer } from '../../../server.js';
import { attachExecutionSocket } from '../../../sockets/executionSocket.js';
import { attachTerminalNamespace } from '../../../sockets/terminalSocket.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

describe('Phase 7 Terminal Socket Isolation & Declarative Extensions Security', () => {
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

  function buildBundle(envOverrides: Record<string, string> = {}) {
    const env = parseEnv(
      makeValidRawEnv({
        MONGODB_URI: mongod.getUri(),
        FEATURE_TERMINAL: 'true',
        FEATURE_EXTENSIONS: 'true',
        ...envOverrides
      })
    );
    return createAppWithServices({
      env,
      mailer: new MemoryMailer(),
      rateLimitStore,
      readinessChecks: { checkMongo: pingMongo, checkRedis: async () => true }
    });
  }

  async function authAs(app: ReturnType<typeof createAppWithServices>['app'], email: string) {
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
      access,
      csrf,
      cookie: `${ACCESS_COOKIE_NAME}=${access}; ${REFRESH_COOKIE_NAME}=${refresh}; ${CSRF_COOKIE_NAME}=${csrf}`
    };
  }

  it('TC-SEC-P7-01 / EC-026 blocks unauthenticated /terminal socket & cross-user attach, and enforces C4 container/shell caps', async () => {
    const { app, terminalService, keyRing, authStatusChecker } = buildBundle();
    const server = createHttpServer(app);
    const execSocket = attachExecutionSocket({
      httpServer: server,
      clientOrigin: 'http://localhost:5173',
      keyRing,
      authStatusChecker,
      isJobOwnedByUser: async () => false
    });
    attachTerminalNamespace({
      io: execSocket.io,
      keyRing,
      authStatusChecker,
      isSessionOwnedByUser: (u, s) => terminalService.isSessionOwnedByUser(u, s)
    });

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as AddressInfo).port;
    const termUrl = `http://127.0.0.1:${port}/terminal`;

    try {
      const userA = await authAs(app, 'terma@example.com');
      const userB = await authAs(app, 'termb@example.com');

      // Create project & terminal session for User A
      const projRes = await request(app)
        .post('/api/v1/projects')
        .set('Cookie', userA.cookie)
        .set('X-CSRF-Token', userA.csrf)
        .send({ name: 'TermProj', language: 'javascript', template: 'blank-js' });
      const projectId = projRes.body.data.project.id as string;

      const sessRes = await request(app)
        .post('/api/v1/terminal/sessions')
        .set('Cookie', userA.cookie)
        .set('X-CSRF-Token', userA.csrf)
        .send({ projectId });
      expect(sessRes.status).toBe(201);
      const sessionId = sessRes.body.data.session.sessionId as string;

      // 2nd container for User A blocked (C4: 1 container per user)
      const secondSess = await request(app)
        .post('/api/v1/terminal/sessions')
        .set('Cookie', userA.cookie)
        .set('X-CSRF-Token', userA.csrf)
        .send({ projectId });
      expect(secondSess.status).toBe(429);

      // Open shells 2 and 3; 4th shell blocked (C4: <= 3 shells)
      expect(
        (
          await request(app)
            .post(`/api/v1/terminal/sessions/${sessionId}/shells`)
            .set('Cookie', userA.cookie)
            .set('X-CSRF-Token', userA.csrf)
            .send({ label: 's2' })
        ).status
      ).toBe(201);
      expect(
        (
          await request(app)
            .post(`/api/v1/terminal/sessions/${sessionId}/shells`)
            .set('Cookie', userA.cookie)
            .set('X-CSRF-Token', userA.csrf)
            .send({ label: 's3' })
        ).status
      ).toBe(201);
      expect(
        (
          await request(app)
            .post(`/api/v1/terminal/sessions/${sessionId}/shells`)
            .set('Cookie', userA.cookie)
            .set('X-CSRF-Token', userA.csrf)
            .send({ label: 's4' })
        ).status
      ).toBe(429);

      // User B HTTP reattach with User A's sessionId -> 404
      const foreignReattach = await request(app)
        .post(`/api/v1/terminal/sessions/${sessionId}/reattach`)
        .set('Cookie', userB.cookie)
        .set('X-CSRF-Token', userB.csrf)
        .send({});
      expect(foreignReattach.status).toBe(404);

      // Unauthenticated Socket.IO /terminal rejected
      const unauthErr = await new Promise<string>((resolve) => {
        const s = createSocketClient(termUrl, { transports: ['websocket'], reconnection: false });
        s.once('connect_error', (err) => {
          s.disconnect();
          resolve(err.message);
        });
      });
      expect(unauthErr).toContain('UNAUTHENTICATED');

      // User B Socket.IO attach:session with User A's sessionId -> DENIED (TC-SEC-P7-01)
      const sockB = createSocketClient(termUrl, {
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { Cookie: `${ACCESS_COOKIE_NAME}=${userB.access}` }
      });
      await new Promise<void>((resolve, reject) => {
        sockB.once('connect', () => resolve());
        sockB.once('connect_error', reject);
      });
      const attachB = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        sockB.emit('attach:session', sessionId, resolve);
      });
      expect(attachB.ok).toBe(false);
      expect(attachB.error).toBe('NOT_FOUND');
      sockB.disconnect();
    } finally {
      await execSocket.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('TC-SEC-P7-04 / TC-SEC-P7-05 enforces permission allow-list (403 PERMISSION_DENIED_EXT), update re-consent (EC-138), moderator force-disable (EC-139), and clean uninstall', async () => {
    const { app, extensionsService } = buildBundle();
    const user = await authAs(app, 'ext@example.com');

    // Publish valid declarative extension v1.0.0 with editor.snippets only
    const pubRes = await request(app)
      .post('/api/v1/extensions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        apiVersion: '1.0',
        slug: 'custom-orbit-helper',
        name: 'Custom Orbit Helper',
        version: '1.0.0',
        description: 'Custom declarative JS snippets.',
        permissions: ['editor.snippets'],
        contributes: {
          snippets: [{ prefix: 'orb', language: 'javascript', body: 'console.log("orbit");' }]
        }
      });
    expect(pubRes.status).toBe(201);

    // Install it
    const instRes = await request(app)
      .post('/api/v1/extensions/custom-orbit-helper/install')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ priority: 5 });
    expect(instRes.status).toBe(200);

    // Declared capability succeeds; undeclared capability -> 403 PERMISSION_DENIED_EXT + AuditLogs (EC-039)
    const allowedCap = await request(app)
      .post('/api/v1/extensions/custom-orbit-helper/check-capability')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ capability: 'editor.snippets' });
    expect(allowedCap.status).toBe(200);

    const deniedCap = await request(app)
      .post('/api/v1/extensions/custom-orbit-helper/check-capability')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ capability: 'editor.theme' });
    expect(deniedCap.status).toBe(403);
    expect(deniedCap.body.error.code).toBe('PERMISSION_DENIED_EXT');
    const permAudit = await AuditLogModel.findOne({ action: 'extension.permission_denied' }).exec();
    expect(permAudit).not.toBeNull();

    // Update extension requesting NEW permission (editor.theme) -> auto-disables until re-consent (EC-138)
    const updRes = await request(app)
      .put('/api/v1/extensions/custom-orbit-helper')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        apiVersion: '1.0',
        slug: 'custom-orbit-helper',
        name: 'Custom Orbit Helper',
        version: '1.1.0',
        description: 'Now adds theme contribution.',
        permissions: ['editor.snippets', 'editor.theme'],
        contributes: {
          snippets: [{ prefix: 'orb', language: 'javascript', body: 'console.log("orbit");' }],
          theme: {
            name: 'Orbit Glow',
            background: '#0b1020',
            foreground: '#f8fafc',
            accent: '#38bdf8',
            selection: '#1e3a5f'
          }
        }
      });
    expect(updRes.status).toBe(200);
    expect(updRes.body.data.disabledInstallations).toBe(1);

    // While pending re-consent, capability checks are blocked
    const blockedUntilReconsent = await request(app)
      .post('/api/v1/extensions/custom-orbit-helper/check-capability')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ capability: 'editor.snippets' });
    expect(blockedUntilReconsent.status).toBe(403);

    // Explicit re-consent restores enabled state & grants new permission
    const reconsentRes = await request(app)
      .post('/api/v1/extensions/custom-orbit-helper/reconsent')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({});
    expect(reconsentRes.status).toBe(200);
    expect(reconsentRes.body.data.extension.installed.enabled).toBe(true);

    // Moderator removal force-disables installed extension (EC-139)
    const mod = await extensionsService.moderateRemoveExtension(
      new mongoose.Types.ObjectId().toString(),
      'custom-orbit-helper',
      'Policy violation'
    );
    expect(mod.affectedUsers).toBe(1);
    const listAfterMod = await request(app)
      .get('/api/v1/extensions/installed')
      .set('Cookie', user.cookie);
    expect(listAfterMod.body.data.extensions[0].installed.enabled).toBe(false);

    // Uninstall leaves zero residue
    const uninst = await request(app)
      .delete('/api/v1/extensions/custom-orbit-helper/install')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf);
    expect(uninst.status).toBe(200);
    const listAfterUninst = await request(app)
      .get('/api/v1/extensions/installed')
      .set('Cookie', user.cookie);
    expect(listAfterUninst.body.data.extensions).toEqual([]);
  });
});
