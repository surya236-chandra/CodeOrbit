import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAppWithServices } from '../../../app.js';
import { parseEnv } from '../../../config/env.js';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { connectMongo, disconnectMongo, pingMongo } from '../../../core/db/mongo.js';
import { MemoryMailer } from '../../../core/mail/mailer.js';
import { CSRF_COOKIE_NAME } from '../../../core/security/csrf.js';
import { MemoryRateLimitStore } from '../../../core/security/rateLimit.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../../middleware/auth.js';
import type {
  TerminalSandboxHandle,
  TerminalSandboxProvider,
  TerminalWorkspaceFile
} from '../vercelTerminalSandbox.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

function createMockTerminalProvider() {
  const active = new Map<
    string,
    {
      files: TerminalWorkspaceFile[];
      cwd: string;
      previewUrls: Array<{ port: number; url: string }>;
    }
  >();
  const destroySpy = vi.fn(async (sessionId: string) => {
    active.delete(sessionId);
  });

  const provider: TerminalSandboxProvider = {
    mode: 'firecracker',
    networkPolicy: 'package-registries',
    async createWorkspaceSandbox(sessionId, files): Promise<TerminalSandboxHandle> {
      const entry = {
        files: [...files],
        cwd: '/vercel/workspace',
        previewUrls: [
          { port: 3000, url: `https://${sessionId.slice(0, 8)}-3000.vercel.run` },
          { port: 5173, url: `https://${sessionId.slice(0, 8)}-5173.vercel.run` }
        ]
      };
      active.set(sessionId, entry);
      return { cwd: entry.cwd, previewUrls: entry.previewUrls };
    },
    async execCommand(sessionId, input) {
      const vm = active.get(sessionId);
      if (!vm) throw new Error('Sandbox not found');
      if (input.command.startsWith('cd ')) {
        vm.cwd = '/vercel/workspace/src';
        return {
          stdout: '',
          stderr: '',
          exitCode: 0,
          cwd: vm.cwd,
          durationMs: 12,
          truncated: false,
          detached: false,
          previewUrls: vm.previewUrls
        };
      }
      if (input.command === 'npm init -y') {
        vm.files.push({ path: 'package.json', content: '{"name":"demo","version":"1.0.0"}\n' });
      }
      return {
        stdout: `executed: ${input.command}\n`,
        stderr: '',
        exitCode: 0,
        cwd: input.cwd ?? vm.cwd,
        durationMs: 25,
        truncated: false,
        detached: Boolean(input.detached),
        previewUrls: vm.previewUrls
      };
    },
    async readWorkspaceFiles(sessionId) {
      return active.get(sessionId)?.files ?? [];
    },
    async writeWorkspaceFiles(sessionId, files) {
      const vm = active.get(sessionId);
      if (!vm) throw new Error('Sandbox not found');
      for (const f of files) {
        const idx = vm.files.findIndex((x) => x.path === f.path);
        if (idx >= 0) vm.files[idx] = f;
        else vm.files.push(f);
      }
      return { writtenCount: files.length };
    },
    async installPackages(sessionId, input) {
      const vm = active.get(sessionId);
      if (!vm) throw new Error('Sandbox not found');
      vm.files.push({
        path: 'package-installed.txt',
        content: `${input.manager}:${input.packages.join(',')}\n`
      });
      return {
        stdout: `installed ${input.packages.join(' ')} via ${input.manager}\n`,
        stderr: '',
        exitCode: 0,
        durationMs: 40
      };
    },
    async uninstallPackages(_sessionId, input) {
      return {
        stdout: `removed ${input.packages.join(' ')} via ${input.manager}\n`,
        stderr: '',
        exitCode: 0,
        durationMs: 20
      };
    },
    async checkListeningPorts(sessionId) {
      const vm = active.get(sessionId);
      if (!vm) return [];
      return vm.previewUrls.map((p) => ({ port: p.port, url: p.url, listening: p.port === 5173 }));
    },
    async startDevServer(sessionId, opts) {
      const vm = active.get(sessionId);
      if (!vm) throw new Error('Sandbox not found');
      const port = opts?.port ?? 5173;
      const entry = vm.previewUrls.find((p) => p.port === port) ?? vm.previewUrls[0]!;
      return {
        ready: true,
        port: entry.port,
        url: entry.url,
        installedDeps: true,
        command: 'npm run dev',
        logs: 'VITE ready in 250ms',
        ports: vm.previewUrls.map((p) => ({
          port: p.port,
          url: p.url,
          listening: p.port === entry.port
        }))
      };
    },
    getSessionMeta(sessionId) {
      const vm = active.get(sessionId);
      return vm ? { cwd: vm.cwd, previewUrls: vm.previewUrls } : null;
    },
    destroyWorkspaceSandbox: destroySpy
  };

  return { provider, active, destroySpy };
}

describe('Firecracker Terminal Exec, File Sync & Cross-User Isolation', () => {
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

  async function authAs(app: ReturnType<typeof createAppWithServices>['app'], email: string) {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Dev User',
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

  it('provisions Firecracker sandbox, executes commands, syncs generated files to MongoDB, enforces IDOR isolation, and cleans up on terminate', async () => {
    const mockTerm = createMockTerminalProvider();
    const env = parseEnv(
      makeValidRawEnv({
        MONGODB_URI: mongod.getUri(),
        FEATURE_TERMINAL: 'true'
      })
    );
    const { app } = createAppWithServices({
      env,
      mailer: new MemoryMailer(),
      rateLimitStore,
      terminalSandboxProvider: mockTerm.provider,
      readinessChecks: { checkMongo: pingMongo, checkRedis: async () => true }
    });

    const userA = await authAs(app, 'fc-a@example.com');
    const userB = await authAs(app, 'fc-b@example.com');

    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ name: 'ReactApp', language: 'typescript', template: 'react-vite' });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data.project.id as string;

    // Start Firecracker terminal session
    const sessRes = await request(app)
      .post('/api/v1/terminal/sessions')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ projectId });
    expect(sessRes.status).toBe(201);
    expect(sessRes.body.data.session.sandboxMode).toBe('firecracker');
    expect(sessRes.body.data.session.networkPolicy).toBe('package-registries');
    expect(sessRes.body.data.session.previewUrls).toHaveLength(2);
    const sessionId = sessRes.body.data.session.sessionId as string;

    // Run real command + cwd change
    const execRes = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/exec`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ command: 'npm init -y' });
    expect(execRes.status).toBe(200);
    expect(execRes.body.data.result.exitCode).toBe(0);
    expect(execRes.body.data.result.stdout).toContain('npm init -y');

    // Reject path traversal outside /vercel/workspace
    const badCwd = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/exec`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ command: 'ls', cwd: '/etc' });
    expect(badCwd.status).toBe(400);

    // User B cannot exec or sync User A's terminal session (404 IDOR guard)
    const foreignExec = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/exec`)
      .set('Cookie', userB.cookie)
      .set('X-CSRF-Token', userB.csrf)
      .send({ command: 'whoami' });
    expect(foreignExec.status).toBe(404);

    // Sync files back into project Files collection
    const syncRes = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/sync`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({});
    expect(syncRes.status).toBe(200);
    expect(
      syncRes.body.data.sync.updatedCount + syncRes.body.data.sync.createdCount
    ).toBeGreaterThanOrEqual(1);

    // TC-SEC-P9-02: Live-push edited Monaco files into running VM & reject cross-user IDOR with 404
    const pushRes = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/push-files`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({
        files: [{ path: 'src/App.jsx', content: 'export default function App(){ return null; }\n' }]
      });
    expect(pushRes.status).toBe(200);
    expect(pushRes.body.data.push.writtenCount).toBe(1);

    const foreignPush = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/push-files`)
      .set('Cookie', userB.cookie)
      .set('X-CSRF-Token', userB.csrf)
      .send({ files: [{ path: 'src/App.jsx', content: 'hijack' }] });
    expect(foreignPush.status).toBe(404);

    // TC-SEC-P9-01: Reject shell injection in package name (400 VALIDATION_FAILED) and allow safe package install
    const badPkg = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/packages`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ manager: 'npm', packages: ['lodash; rm -rf /'] });
    expect(badPkg.status).toBe(400);

    const goodPkg = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/packages`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ manager: 'npm', packages: ['axios@^1.7.0'], dev: false });
    expect(goodPkg.status).toBe(200);
    expect(goodPkg.body.data.install.exitCode).toBe(0);
    expect(goodPkg.body.data.install.synced?.createdCount).toBeGreaterThanOrEqual(1);

    // One-click start-dev & port listening probe (prevents 502 SANDBOX_NOT_LISTENING)
    const devRes = await request(app)
      .post(`/api/v1/terminal/sessions/${sessionId}/start-dev`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ port: 5173 });
    expect(devRes.status).toBe(200);
    expect(devRes.body.data.dev.ready).toBe(true);
    expect(devRes.body.data.dev.port).toBe(5173);

    const portsRes = await request(app)
      .get(`/api/v1/terminal/sessions/${sessionId}/ports`)
      .set('Cookie', userA.cookie);
    expect(portsRes.status).toBe(200);
    expect(portsRes.body.data.ports.some((p: { listening: boolean }) => p.listening)).toBe(true);

    const rmPkg = await request(app)
      .delete(`/api/v1/terminal/sessions/${sessionId}/packages`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ manager: 'npm', packages: ['axios'] });
    expect(rmPkg.status).toBe(200);
    expect(rmPkg.body.data.remove.exitCode).toBe(0);

    // Terminate destroys underlying Firecracker VM
    const delRes = await request(app)
      .delete(`/api/v1/terminal/sessions/${sessionId}`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf);
    expect(delRes.status).toBe(200);
    expect(mockTerm.destroySpy).toHaveBeenCalledWith(sessionId);
  });
});
