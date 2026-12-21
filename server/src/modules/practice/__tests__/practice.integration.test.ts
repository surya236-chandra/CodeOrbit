import type { MvpLanguageId, RunnerExecuteRequest, RunnerExecuteResult } from '@codeorbit/shared';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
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
import { MemoryExecutionGuardStore, type RunnerClient } from '../../executions/index.js';
import { ProblemModel, SubmissionModel, TestCaseModel } from '../model.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

function makeFakeJudgeRunner(
  handler: (req: RunnerExecuteRequest) => Promise<RunnerExecuteResult>
): RunnerClient & { requests: RunnerExecuteRequest[] } {
  const requests: RunnerExecuteRequest[] = [];
  return {
    requests,
    async execute(req: RunnerExecuteRequest): Promise<RunnerExecuteResult> {
      requests.push(req);
      return handler(req);
    },
    async cancel(): Promise<boolean> {
      return true;
    },
    async verifyLanguage(_language: MvpLanguageId) {
      return { verified: true };
    },
    async health(): Promise<boolean> {
      return true;
    }
  };
}

describe('Phase 4 DSA Problems, Judge Verdicts, Hidden Test Security & Practice Dashboard', () => {
  let mongod: MongoMemoryServer;
  let rateLimitStore: MemoryRateLimitStore;
  let guardStore: MemoryExecutionGuardStore;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectMongo(mongod.getUri());
    await SubmissionModel.syncIndexes();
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

  function buildBundle(runner: RunnerClient) {
    const env = parseEnv(
      makeValidRawEnv({
        MONGODB_URI: mongod.getUri(),
        FEATURE_EXECUTION: 'true'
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
      name: 'Solver',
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

  it('TC-SEC-P4-01 / EC-036 never leaks hidden TestCases in problem or submission endpoints and hides drafts / rejects 0-test publish', async () => {
    const runner = makeFakeJudgeRunner(async (req) => ({
      jobId: req.jobId,
      status: 'succeeded',
      verdict: 'ACCEPTED',
      stdout: req.stdin.includes('-5 1 5')
        ? '1\n'
        : req.stdin.includes('-2 -3')
          ? '0\n'
          : 'WRONG\n',
      stderr: '',
      outputTruncated: false,
      exitCode: 0,
      metrics: { compileMs: 0, runMs: 7, containerStartMs: 2, memoryKb: 1024 }
    }));

    const { app, languagesService, practiceService } = buildBundle(runner);
    await languagesService.verifyRuntime('javascript', runner);
    const userA = await authAs(app, 'dsa-a@example.com');
    const userB = await authAs(app, 'dsa-b@example.com');

    // Problem detail includes ONLY visible sample tests (hidden marker secret never exposed)
    const detailRes = await request(app)
      .get('/api/v1/practice/problems/prefix-elevation-peak')
      .set('Cookie', userA.cookie);
    expect(detailRes.status).toBe(200);
    const detailText = JSON.stringify(detailRes.body);
    expect(detailRes.body.data.problem.sampleTests.length).toBe(2);
    expect(detailRes.body.data.problem.hiddenTestCount).toBe(2);
    // Hidden test case input "4 3 -2 5" must NEVER appear in problem detail response
    expect(detailText).not.toContain('4 3 -2 5');

    // Submit a solution that passes samples but FAILS on hidden tests -> still ZERO leakage!
    const subRes = await request(app)
      .post('/api/v1/practice/problems/prefix-elevation-peak/submissions')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .set('Idempotency-Key', 'sub-hidden-check-1')
      .send({ language: 'javascript', code: 'console.log(0);', stopOnFirstFail: false });
    expect(subRes.status).toBe(201);
    expect(subRes.body.data.submission.verdict).toBe('WRONG_ANSWER');

    const subText = JSON.stringify(subRes.body);
    expect(subText).not.toContain('4 3 -2 5');
    expect(subText).not.toContain('"expectedOutput":"10"');
    const hiddenEntries = subRes.body.data.submission.results.filter(
      (r: { hidden: boolean }) => r.hidden
    );
    expect(hiddenEntries.length).toBe(2);
    for (const h of hiddenEntries) {
      expect(h.input).toBeUndefined();
      expect(h.expectedOutput).toBeUndefined();
      expect(h.actualOutput).toBeUndefined();
      expect(h.stderr).toBeUndefined();
    }

    // Cross-user submission GET returns 404 (EC-008)
    const subId = subRes.body.data.submission.id as string;
    const foreignGet = await request(app)
      .get(`/api/v1/practice/submissions/${subId}`)
      .set('Cookie', userB.cookie);
    expect(foreignGet.status).toBe(404);

    // Draft problem with 0 tests is hidden from users (404) and cannot be published
    const draft = await ProblemModel.create({
      slug: 'internal-draft-zero-tests',
      title: 'Draft Zero',
      topic: 'math',
      difficulty: 'easy',
      statement: 'Draft problem statement with enough length.',
      constraints: ['1 <= N <= 10'],
      starterCode: { javascript: 'x', python: 'x', java: 'x', cpp: 'x' },
      hints: [],
      editorial: 'Draft editorial content with enough length.',
      license: 'CC-BY-4.0 (CodeOrbit Original)',
      status: 'draft',
      timeLimitSec: 5,
      memoryLimitMb: 256,
      stopOnFirstFail: true,
      checker: { mode: 'exact' }
    });
    const draftRes = await request(app)
      .get('/api/v1/practice/problems/internal-draft-zero-tests')
      .set('Cookie', userA.cookie);
    expect(draftRes.status).toBe(404);
    await expect(practiceService.publishProblem(draft._id.toString())).rejects.toThrow(
      /zero test cases/i
    );
  });

  it('covers all 8 canonical verdicts, EC-107 stdin metacharacter safety, EC-109 sandboxed special checker, TC-AH-P4-03 auto-retry once, and EC-110 64KB cap', async () => {
    let mode:
      | 'accept'
      | 'wa'
      | 'ce'
      | 're'
      | 'tle'
      | 'mle'
      | 'ole'
      | 'fault-once'
      | 'fault-always'
      | 'special-pass'
      | 'special-crash' = 'accept';
    let faultCount = 0;

    const runner = makeFakeJudgeRunner(async (req) => {
      if (req.entryFile === 'checker.mjs') {
        if (mode === 'special-crash') {
          return {
            jobId: req.jobId,
            status: 'timeout',
            verdict: 'TIME_LIMIT',
            stdout: '',
            stderr: 'checker timed out',
            outputTruncated: false,
            exitCode: null,
            metrics: { compileMs: 0, runMs: 3000, containerStartMs: 2, memoryKb: 1024 }
          };
        }
        return {
          jobId: req.jobId,
          status: 'succeeded',
          verdict: 'ACCEPTED',
          stdout: '',
          stderr: '',
          outputTruncated: false,
          exitCode: 0,
          metrics: { compileMs: 0, runMs: 4, containerStartMs: 2, memoryKb: 512 }
        };
      }

      if (mode === 'ce') {
        return {
          jobId: req.jobId,
          status: 'failed',
          verdict: 'COMPILATION_ERROR',
          stdout: '',
          stderr: 'syntax error on line 1',
          outputTruncated: false,
          exitCode: 1,
          metrics: { compileMs: 12, runMs: 0, containerStartMs: 2, memoryKb: 0 }
        };
      }
      if (mode === 're') {
        return {
          jobId: req.jobId,
          status: 'failed',
          verdict: 'RUNTIME_ERROR',
          stdout: '',
          stderr: 'Segmentation fault',
          outputTruncated: false,
          exitCode: 139,
          metrics: { compileMs: 0, runMs: 5, containerStartMs: 2, memoryKb: 1024 }
        };
      }
      if (mode === 'tle') {
        return {
          jobId: req.jobId,
          status: 'timeout',
          verdict: 'TIME_LIMIT',
          stdout: '',
          stderr: 'Time limit exceeded',
          outputTruncated: false,
          exitCode: null,
          metrics: { compileMs: 0, runMs: 5000, containerStartMs: 2, memoryKb: 1024 }
        };
      }
      if (mode === 'mle') {
        return {
          jobId: req.jobId,
          status: 'memory',
          verdict: 'MEMORY_LIMIT',
          stdout: '',
          stderr: 'OOM killed',
          outputTruncated: false,
          exitCode: 137,
          metrics: { compileMs: 0, runMs: 100, containerStartMs: 2, memoryKb: 262144 }
        };
      }
      if (mode === 'ole') {
        return {
          jobId: req.jobId,
          status: 'failed',
          verdict: 'OUTPUT_LIMIT',
          stdout: '[output truncated]',
          stderr: '',
          outputTruncated: true,
          exitCode: null,
          metrics: { compileMs: 0, runMs: 20, containerStartMs: 2, memoryKb: 1024 }
        };
      }
      if (mode === 'fault-always') {
        return {
          jobId: req.jobId,
          status: 'error',
          verdict: 'INTERNAL_EXECUTION_ERROR',
          stdout: '',
          stderr: 'runner socket dropped',
          outputTruncated: false,
          exitCode: null,
          metrics: { compileMs: 0, runMs: 0, containerStartMs: 0, memoryKb: 0 }
        };
      }
      if (mode === 'fault-once' && faultCount === 0) {
        faultCount += 1;
        return {
          jobId: req.jobId,
          status: 'error',
          verdict: 'INTERNAL_EXECUTION_ERROR',
          stdout: '',
          stderr: 'transient docker fault',
          outputTruncated: false,
          exitCode: null,
          metrics: { compileMs: 0, runMs: 0, containerStartMs: 0, memoryKb: 0 }
        };
      }

      // Produce exact expected answers for stairway-hop-ways (1->1, 3->3, 5->8, 45->836311896)
      const trimmed = req.stdin.trim();
      const map: Record<string, string> = {
        '1': '1',
        '3': '3',
        '5': '8',
        '45': '836311896'
      };
      const out = mode === 'wa' ? '999999\n' : `${map[trimmed] ?? '0 1'}\n`;
      return {
        jobId: req.jobId,
        status: 'succeeded',
        verdict: 'ACCEPTED',
        stdout: out,
        stderr: '',
        outputTruncated: false,
        exitCode: 0,
        metrics: { compileMs: 0, runMs: 8, containerStartMs: 2, memoryKb: 1024 }
      };
    });

    const { app, languagesService } = buildBundle(runner);
    await languagesService.verifyRuntime('javascript', runner);
    const user = await authAs(app, 'judge@example.com');

    // EC-110: > 64KB submission rejected with 400 VALIDATION_FAILED
    const hugeRes = await request(app)
      .post('/api/v1/practice/problems/stairway-hop-ways/submissions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'huge-sub-1')
      .send({ language: 'javascript', code: 'a'.repeat(70_000) });
    expect(hugeRes.status).toBe(400);
    expect(hugeRes.body.error.code).toBe('VALIDATION_FAILED');

    // Test all 8 canonical verdicts + idempotency + retry-once on INTERNAL_EXECUTION_ERROR
    const cases: Array<{ m: typeof mode; expected: string }> = [
      { m: 'ce', expected: 'COMPILATION_ERROR' },
      { m: 're', expected: 'RUNTIME_ERROR' },
      { m: 'tle', expected: 'TIME_LIMIT' },
      { m: 'mle', expected: 'MEMORY_LIMIT' },
      { m: 'ole', expected: 'OUTPUT_LIMIT' },
      { m: 'wa', expected: 'WRONG_ANSWER' },
      { m: 'fault-always', expected: 'INTERNAL_EXECUTION_ERROR' },
      { m: 'fault-once', expected: 'ACCEPTED' },
      { m: 'accept', expected: 'ACCEPTED' }
    ];

    for (const [idx, tc] of cases.entries()) {
      mode = tc.m;
      faultCount = 0;
      const res = await request(app)
        .post('/api/v1/practice/problems/stairway-hop-ways/submissions')
        .set('Cookie', user.cookie)
        .set('X-CSRF-Token', user.csrf)
        .set('Idempotency-Key', `verdict-case-${idx}`)
        .send({ language: 'javascript', code: '// solution' });
      expect(res.status).toBe(201);
      expect(res.body.data.submission.verdict).toBe(tc.expected);
    }

    // Duplicate Idempotency-Key replays existing submission without re-running judge
    const countBeforeReplay = runner.requests.length;
    const replay = await request(app)
      .post('/api/v1/practice/problems/stairway-hop-ways/submissions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'verdict-case-8')
      .send({ language: 'javascript', code: '// solution' });
    expect(replay.status).toBe(200);
    expect(replay.body.data.deduplicated).toBe(true);
    expect(runner.requests.length).toBe(countBeforeReplay);

    // TC-SEC-P4-03 / EC-109: Special checker runs inside sandboxed RunnerClient (pass & crash)
    mode = 'special-pass';
    const specialOk = await request(app)
      .post('/api/v1/practice/problems/orbit-pair-target/submissions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'special-ok-1')
      .send({ language: 'javascript', code: '// pair solution' });
    expect(specialOk.status).toBe(201);
    expect(specialOk.body.data.submission.verdict).toBe('ACCEPTED');
    expect(runner.requests.some((r) => r.entryFile === 'checker.mjs')).toBe(true);

    mode = 'special-crash';
    const specialCrash = await request(app)
      .post('/api/v1/practice/problems/orbit-pair-target/submissions')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .set('Idempotency-Key', 'special-crash-1')
      .send({ language: 'javascript', code: '// pair solution' });
    expect(specialCrash.status).toBe(201);
    expect(specialCrash.body.data.submission.verdict).toBe('INTERNAL_EXECUTION_ERROR');

    // TC-SEC-P4-02 / EC-107: Shell metacharacters in test input pass strictly via stdin
    const shellPayload = '$(whoami); rm -rf / | `id`';
    const probDoc = await ProblemModel.findOne({ slug: 'mirror-phrase-check' }).exec();
    expect(probDoc).not.toBeNull();
    await TestCaseModel.updateOne(
      { problemId: probDoc!._id, orderIndex: 0 },
      { $set: { input: `${shellPayload}\n`, expectedOutput: 'NO' } }
    );
    mode = 'accept';
    const metacharRun = await request(app)
      .post('/api/v1/practice/problems/mirror-phrase-check/run')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ language: 'javascript', code: '// safe' });
    expect(metacharRun.status).toBe(200);
    const matchingReq = runner.requests.find((r) => r.stdin.includes(shellPayload));
    expect(matchingReq).toBeDefined();
    expect(matchingReq?.entryFile).toBe('index.js');

    // Practice Dashboard progress reflects real DB solved count & Daily Four stays stable all day
    const dash1 = await request(app)
      .get('/api/v1/practice/dashboard?tz=Asia/Calcutta')
      .set('Cookie', user.cookie);
    expect(dash1.status).toBe(200);
    expect(dash1.body.data.totalProblems).toBeGreaterThanOrEqual(30);
    expect(dash1.body.data.solvedCount).toBe(2); // stairway-hop-ways + orbit-pair-target
    expect(dash1.body.data.streakDays).toBe(1);
    expect(dash1.body.data.dailyFour.length).toBe(4);

    const dash2 = await request(app)
      .get('/api/v1/practice/dashboard?tz=Asia/Calcutta')
      .set('Cookie', user.cookie);
    expect(dash2.body.data.dailyFour.map((d: { slug: string }) => d.slug)).toEqual(
      dash1.body.data.dailyFour.map((d: { slug: string }) => d.slug)
    );
  });
});
