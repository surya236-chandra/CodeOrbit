import type { AddressInfo } from 'node:net';
import type { MvpLanguageId, RunnerExecuteRequest, RunnerExecuteResult } from '@codeorbit/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { io as createSocketClient } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAppWithServices } from '../../../app.js';
import { parseEnv } from '../../../config/env.js';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { connectMongo, disconnectMongo, pingMongo } from '../../../core/db/mongo.js';
import { MemoryMailer } from '../../../core/mail/mailer.js';
import { CSRF_COOKIE_NAME } from '../../../core/security/csrf.js';
import { MemoryRateLimitStore } from '../../../core/security/rateLimit.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../../middleware/auth.js';
import { createHttpServer } from '../../../server.js';
import { attachExecutionSocket } from '../../../sockets/executionSocket.js';
import { MemoryExecutionGuardStore } from '../executionGuard.js';
import { ExecutionJobModel } from '../model.js';
import type { RunnerClient } from '../runnerClient.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

function createFakeRunner(
  overrides: {
    executeImpl?: (req: RunnerExecuteRequest, signal?: AbortSignal) => Promise<RunnerExecuteResult>;
    verifyImpl?: (lang: MvpLanguageId) => Promise<{ verified: boolean; reason?: string }>;
  } = {}
): RunnerClient & { cancelledJobIds: string[]; executeCount: number } {
  const cancelledJobIds: string[] = [];
  const runner = {
    cancelledJobIds,
    executeCount: 0,
    async execute(req: RunnerExecuteRequest, signal?: AbortSignal): Promise<RunnerExecuteResult> {
      runner.executeCount += 1;
      if (overrides.executeImpl) {
        return overrides.executeImpl(req, signal);
      }
      return {
        jobId: req.jobId,
        status: 'succeeded',
        verdict: 'ACCEPTED',
        stdout: `ran:${req.entryFile}:${req.stdin}\n`,
        stderr: '',
        outputTruncated: false,
        exitCode: 0,
        metrics: { compileMs: 0, runMs: 12, containerStartMs: 4, memoryKb: 2048 }
      };
    },
    async cancel(jobId: string): Promise<boolean> {
      cancelledJobIds.push(jobId);
      return true;
    },
    async verifyLanguage(language: MvpLanguageId): Promise<{ verified: boolean; reason?: string }> {
      if (overrides.verifyImpl) return overrides.verifyImpl(language);
      return { verified: true };
    },
    async health(): Promise<boolean> {
      return true;
    }
  };
  return runner;
}

describe('Phase 3 Languages, Executions API, Quotas, Reaper & Authenticated Socket.IO', () => {
  let mongod: MongoMemoryServer;
  let rateLimitStore: MemoryRateLimitStore;
  let guardStore: MemoryExecutionGuardStore;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectMongo(mongod.getUri());
    await ExecutionJobModel.syncIndexes();
  });

  afterAll(async () => {
    await disconnectMongo();
    await mongod.stop();
  });

  beforeEach(async () => {
    rateLimitStore = new MemoryRateLimitStore();
    guardStore = new MemoryExecutionGuardStore();
    const collections = Object.values(mongoose.connection.collections);
    await Promise.all(collections.map((c) => c.deleteMany({})));
  });

  function buildBundle(
    envOverrides: Record<string, string> = {},
    runner: RunnerClient = createFakeRunner()
  ) {
    const env = parseEnv(
      makeValidRawEnv({
        MONGODB_URI: mongod.getUri(),
        FEATURE_EXECUTION: 'true',
        ...envOverrides
      })
    );
    return createAppWithServices({
      env,
      mailer: new MemoryMailer(),
      rateLimitStore,
      executionGuardStore: guardStore,
      runnerClient: runner,
      readinessChecks: { checkMongo: pingMongo, checkRedis: async () => true }
    });
  }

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
      access,
      csrf,
      cookie: `${ACCESS_COOKIE_NAME}=${access}; ${REFRESH_COOKIE_NAME}=${refresh}; ${CSRF_COOKIE_NAME}=${csrf}`
    };
  }

  async function createStarterProject(
    app: ReturnType<typeof createAppWithServices>['app'],
    user: { cookie: string; csrf: string },
    template = 'blank-js',
    language = 'javascript'
  ): Promise<string> {
    const res = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ name: `Proj-${Date.now()}`, language, template });
    expect(res.status).toBe(201);
    return res.body.data.project.id as string;
  }

  it('reports unverified languages as unavailable (AH-04 / EC-016) and unlocks only after verifyRuntime succeeds', async () => {
    const runner = createFakeRunner({
      verifyImpl: async (lang) =>
        lang === 'javascript' ? { verified: true } : { verified: false, reason: 'image missing' }
    });
    const { app, languagesService } = buildBundle({}, runner);
    const user = await authAs(app, 'lang@example.com');
    const projectId = await createStarterProject(app, user);

    // Before verification, all languages are unavailable
    const listBefore = await request(app).get('/api/v1/languages');
    expect(listBefore.status).toBe(200);
    expect(
      listBefore.body.data.languages.every(
        (l: { status: string; verifiedAt: string | null }) =>
          l.status === 'unavailable' && l.verifiedAt === null
      )
    ).toBe(true);

    // Executing unverified language -> 422 LANGUAGE_UNAVAILABLE
    const blocked = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'key-unverified-1')
      .send({ projectId, language: 'javascript', entryFile: 'index.js' });
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('LANGUAGE_UNAVAILABLE');

    // Verify JS (passes) and Python (fails)
    const jsCheck = await languagesService.verifyRuntime('javascript', runner);
    expect(jsCheck.language.status).toBe('available');
    const pyCheck = await languagesService.verifyRuntime('python', runner);
    expect(pyCheck.language.status).toBe('unavailable');

    // JS now runs cleanly
    const okRun = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'key-verified-1')
      .send({ projectId, language: 'javascript', entryFile: 'index.js' });
    expect(okRun.status).toBe(202);
  });

  it('respects FEATURE_EXECUTION=false (503 RUNNER_UNAVAILABLE), deduplicates Idempotency-Key (EC-014), enforces entryFile on multi-file projects (EC-097), and isolates users (EC-008)', async () => {
    const disabled = buildBundle({ FEATURE_EXECUTION: 'false' });
    const uDisabled = await authAs(disabled.app, 'off@example.com');
    const pDisabled = await createStarterProject(disabled.app, uDisabled);
    const offRes = await request(disabled.app)
      .post('/api/v1/executions')
      .set('Cookie', uDisabled.cookie)
      .set('X-CSRF-Token', uDisabled.csrf)
      .set('Idempotency-Key', 'off-key')
      .send({ projectId: pDisabled, language: 'javascript' });
    expect(offRes.status).toBe(503);
    expect(offRes.body.error.code).toBe('RUNNER_UNAVAILABLE');

    const runner = createFakeRunner();
    const { app, languagesService, executionsService } = buildBundle({}, runner);
    await languagesService.verifyRuntime('javascript', runner);

    const userA = await authAs(app, 'execa@example.com');
    const userB = await authAs(app, 'execb@example.com');
    const projectId = await createStarterProject(app, userA);

    // Add a second file -> multi-file without entryFile returns 422 NO_ENTRYPOINT (EC-097)
    await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ path: 'helper.js', content: 'export const x = 1;\n' });

    const missingEntry = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .set('Idempotency-Key', 'no-entry-1')
      .send({ projectId, language: 'javascript' });
    expect(missingEntry.status).toBe(422);
    expect(missingEntry.body.error.code).toBe('NO_ENTRYPOINT');

    // Valid run + duplicate click with identical Idempotency-Key (EC-014)
    const first = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .set('Idempotency-Key', 'dup-click-1')
      .send({ projectId, language: 'javascript', entryFile: 'index.js', stdin: '42' });
    expect(first.status).toBe(202);
    const jobId = first.body.data.job.id as string;

    const second = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .set('Idempotency-Key', 'dup-click-1')
      .send({ projectId, language: 'javascript', entryFile: 'index.js', stdin: '42' });
    expect(second.status).toBe(200);
    expect(second.body.data.deduplicated).toBe(true);
    expect(second.body.data.job.id).toBe(jobId);

    await executionsService.waitForJob(jobId);
    expect(runner.executeCount).toBe(1);

    // Owner sees completed output
    const getOwned = await request(app)
      .get(`/api/v1/executions/${jobId}`)
      .set('Cookie', userA.cookie);
    expect(getOwned.status).toBe(200);
    expect(getOwned.body.data.job.status).toBe('succeeded');
    expect(getOwned.body.data.job.stdout).toContain('ran:index.js:42');

    // Cross-user GET & cancel return 404 (EC-008)
    const getForeign = await request(app)
      .get(`/api/v1/executions/${jobId}`)
      .set('Cookie', userB.cookie);
    expect(getForeign.status).toBe(404);

    const cancelForeign = await request(app)
      .post(`/api/v1/executions/${jobId}/cancel`)
      .set('Cookie', userB.cookie)
      .set('X-CSRF-Token', userB.csrf);
    expect(cancelForeign.status).toBe(404);

    // Cancelling already-finished job returns 409 ALREADY_FINISHED (EC-018)
    const cancelFinished = await request(app)
      .post(`/api/v1/executions/${jobId}/cancel`)
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf);
    expect(cancelFinished.status).toBe(409);
    expect(cancelFinished.body.error.code).toBe('ALREADY_FINISHED');
  });

  it('enforces concurrency lock (EC-102), active cancel, daily quota, fail-closed guard outage (EC-019), and stuck-job reaper (EC-015)', async () => {
    let releaseRunner: (() => void) | null = null;
    let notifyRunnerEntered: (() => void) | null = null;
    const waitForRunnerEntry = () =>
      new Promise<void>((resolve) => {
        if (releaseRunner) {
          resolve();
          return;
        }
        notifyRunnerEntered = resolve;
      });

    const runner = createFakeRunner({
      executeImpl: (req, signal) =>
        new Promise((resolve) => {
          const done = () =>
            resolve({
              jobId: req.jobId,
              status: 'succeeded',
              verdict: 'ACCEPTED',
              stdout: 'done\n',
              stderr: '',
              outputTruncated: false,
              exitCode: 0,
              metrics: { compileMs: 0, runMs: 50, containerStartMs: 5, memoryKb: 1024 }
            });
          if (signal?.aborted) {
            done();
            return;
          }
          releaseRunner = done;
          notifyRunnerEntered?.();
          notifyRunnerEntered = null;
          signal?.addEventListener('abort', done, { once: true });
        })
    });

    const { app, languagesService, executionsService } = buildBundle(
      { LIMIT_CONCURRENT_EXEC_PER_USER: '1', LIMIT_DAILY_EXECUTIONS: '2' },
      runner
    );
    await languagesService.verifyRuntime('javascript', runner);

    const user = await authAs(app, 'limits@example.com');
    const projectId = await createStarterProject(app, user);

    // Start job 1 (stays running until released/cancelled)
    const run1 = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'conc-1')
      .send({ projectId, language: 'javascript', entryFile: 'index.js' });
    expect(run1.status).toBe(202);
    const job1Id = run1.body.data.job.id as string;

    // Concurrent job 2 hits concurrency cap -> 429 RATE_LIMITED (EC-102)
    const run2 = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'conc-2')
      .send({ projectId, language: 'javascript', entryFile: 'index.js' });
    expect(run2.status).toBe(429);
    expect(run2.body.error.code).toBe('RATE_LIMITED');

    // Cancel running job 1 -> 200 cancelled
    const cancelRes = await request(app)
      .post(`/api/v1/executions/${job1Id}/cancel`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.job.status).toBe('cancelled');
    await executionsService.waitForJob(job1Id);
    expect(runner.cancelledJobIds).toContain(job1Id);

    // Job 2 now succeeds (consumes 2nd of 2 daily quota)
    releaseRunner = null;
    const run3 = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'daily-2')
      .send({ projectId, language: 'javascript', entryFile: 'index.js' });
    expect(run3.status).toBe(202);
    const job3Id = run3.body.data.job.id as string;
    await waitForRunnerEntry();
    releaseRunner?.();
    await executionsService.waitForJob(job3Id);

    // Job 3 exceeds daily limit -> 429 DAILY_LIMIT_REACHED
    const run4 = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'daily-3')
      .send({ projectId, language: 'javascript', entryFile: 'index.js' });
    expect(run4.status).toBe(429);
    expect(run4.body.error.code).toBe('DAILY_LIMIT_REACHED');

    // Guard store outage fails CLOSED -> 503 SERVICE_UNAVAILABLE (EC-019)
    guardStore.setUnavailable(true);
    const outageRes = await request(app)
      .post('/api/v1/executions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'outage-1')
      .send({ projectId, language: 'javascript', entryFile: 'index.js' });
    expect(outageRes.status).toBe(503);
    expect(outageRes.body.error.code).toBe('SERVICE_UNAVAILABLE');
    guardStore.setUnavailable(false);

    // Stuck running job reaper transitions stale heartbeat job to error (EC-015)
    const staleDate = new Date(Date.now() - 120_000);
    const stuckDoc = await ExecutionJobModel.create({
      userId: new mongoose.Types.ObjectId(),
      projectId: new mongoose.Types.ObjectId(projectId),
      language: 'javascript',
      entryFile: 'index.js',
      stdin: '',
      status: 'running',
      idempotencyKey: 'stuck-job-1',
      queuedAt: staleDate,
      startedAt: staleDate,
      lastHeartbeatAt: staleDate
    });
    const reaped = await executionsService.reapStuckJobs(60_000);
    expect(reaped).toBe(1);
    const refreshed = await ExecutionJobModel.findById(stuckDoc._id).exec();
    expect(refreshed?.status).toBe('error');
    expect(refreshed?.verdict).toBe('INTERNAL_EXECUTION_ERROR');
  });

  it('authenticates Socket.IO /executions handshake (EC-026) and blocks cross-user job room joins (TC-SEC-P3-06)', async () => {
    let finishJob!: () => void;
    const runner = createFakeRunner({
      executeImpl: (req) =>
        new Promise((resolve) => {
          finishJob = () =>
            resolve({
              jobId: req.jobId,
              status: 'succeeded',
              verdict: 'ACCEPTED',
              stdout: 'streamed-output\n',
              stderr: '',
              outputTruncated: false,
              exitCode: 0,
              metrics: { compileMs: 0, runMs: 15, containerStartMs: 3, memoryKb: 512 }
            });
        })
    });

    const { app, languagesService, executionsService, keyRing, authStatusChecker } = buildBundle(
      {},
      runner
    );
    await languagesService.verifyRuntime('javascript', runner);

    const server = createHttpServer(app);
    const socketHandle = attachExecutionSocket({
      httpServer: server,
      clientOrigin: 'http://localhost:5173',
      keyRing,
      authStatusChecker,
      isJobOwnedByUser: (userId, jobId) => executionsService.isJobOwnedByUser(userId, jobId)
    });
    executionsService.setEventEmitter(socketHandle.emitJobEvent);

    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}/executions`;

    try {
      const userA = await authAs(app, 'socka@example.com');
      const userB = await authAs(app, 'sockb@example.com');
      const projectId = await createStarterProject(app, userA);

      // 1. Unauthenticated Socket.IO connection is rejected (EC-026)
      const unauthErr = await new Promise<string>((resolve) => {
        const s = createSocketClient(baseUrl, {
          transports: ['websocket'],
          reconnection: false
        });
        s.once('connect_error', (err) => {
          s.disconnect();
          resolve(err.message);
        });
      });
      expect(unauthErr).toContain('UNAUTHENTICATED');

      // 2. Start User A's job
      const runRes = await request(app)
        .post('/api/v1/executions')
        .set('Cookie', userA.cookie)
        .set('X-CSRF-Token', userA.csrf)
        .set('Idempotency-Key', 'sock-job-1')
        .send({ projectId, language: 'javascript', entryFile: 'index.js' });
      expect(runRes.status).toBe(202);
      const jobId = runRes.body.data.job.id as string;

      // 3. Connect User A and User B with valid JWT cookies
      const socketA = createSocketClient(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { Cookie: `${ACCESS_COOKIE_NAME}=${userA.access}` }
      });
      const socketB = createSocketClient(baseUrl, {
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { Cookie: `${ACCESS_COOKIE_NAME}=${userB.access}` }
      });

      await Promise.all([
        new Promise<void>((resolve, reject) => {
          socketA.once('connect', () => resolve());
          socketA.once('connect_error', reject);
        }),
        new Promise<void>((resolve, reject) => {
          socketB.once('connect', () => resolve());
          socketB.once('connect_error', reject);
        })
      ]);

      // 4. User B attempts to join User A's job room -> DENIED (TC-SEC-P3-06)
      const joinB = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        socketB.emit('join:job', jobId, resolve);
      });
      expect(joinB.ok).toBe(false);
      expect(joinB.error).toBe('NOT_FOUND');

      // 5. User A joins own job room -> ALLOWED & receives live completion event
      const joinA = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
        socketA.emit('join:job', jobId, resolve);
      });
      expect(joinA.ok).toBe(true);

      let bReceivedEvent = false;
      socketB.on('job:update', () => {
        bReceivedEvent = true;
      });

      const aEventPromise = new Promise<{ type: string; job: { stdout: string; status: string } }>(
        (resolve) => {
          socketA.once('job:update', resolve);
        }
      );

      finishJob();
      const received = await aEventPromise;
      await executionsService.waitForJob(jobId);

      expect(received.type).toBe('completed');
      expect(received.job.status).toBe('succeeded');
      expect(received.job.stdout).toContain('streamed-output');
      expect(bReceivedEvent).toBe(false);

      socketA.disconnect();
      socketB.disconnect();
    } finally {
      await socketHandle.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
