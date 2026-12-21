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
import { AiConversationModel, AiProviderKeyModel } from '../../ai/model.js';
import type { AiGenerateRequest, AiProviderGateway } from '../../ai/provider.js';
import { MemoryExecutionGuardStore } from '../../executions/index.js';
import { ActivityModel, DailyStatModel, GoalModel } from '../model.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

function createFakeAiGateway(replyText = 'Use a hash map for O(N) lookup.'): AiProviderGateway & {
  capturedRequests: AiGenerateRequest[];
} {
  const capturedRequests: AiGenerateRequest[] = [];
  return {
    capturedRequests,
    async checkOllamaHealth() {
      return { reachable: false, models: [] };
    },
    async generate(req: AiGenerateRequest) {
      capturedRequests.push(req);
      return { content: replyText, tokensUsed: 42 };
    }
  };
}

describe('Phase 6 Goals, Heartbeat Abuse, Analytics & Provider-Independent AI Security', () => {
  let mongod: MongoMemoryServer;
  let rateLimitStore: MemoryRateLimitStore;
  let guardStore: MemoryExecutionGuardStore;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectMongo(mongod.getUri());
    await Promise.all([
      ActivityModel.syncIndexes(),
      DailyStatModel.syncIndexes(),
      AiProviderKeyModel.syncIndexes()
    ]);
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

  function buildApp(
    envOverrides: Record<string, string> = {},
    aiGateway: AiProviderGateway = createFakeAiGateway()
  ) {
    const env = parseEnv(
      makeValidRawEnv({
        MONGODB_URI: mongod.getUri(),
        FEATURE_AI: 'true',
        AI_DAILY_LIMIT: '3',
        ...envOverrides
      })
    );
    return createAppWithServices({
      env,
      mailer: new MemoryMailer(),
      rateLimitStore,
      executionGuardStore: guardStore,
      aiProviderGateway: aiGateway,
      readinessChecks: { checkMongo: pingMongo, checkRedis: async () => true }
    }).app;
  }

  async function authAs(app: ReturnType<typeof buildApp>, email: string) {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Coder',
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

  it('enforces versioned goal edits (EC-042), starter suggestions (EC-144), heartbeat clamping/dedupe (EC-141), and backdate bounds (EC-143)', async () => {
    const app = buildApp();
    const user = await authAs(app, 'goals@example.com');

    // Empty analytics returns starter goal suggestions (EC-144)
    const emptyAnalytics = await request(app)
      .get('/api/v1/goals/analytics?tz=Asia/Calcutta')
      .set('Cookie', user.cookie);
    expect(emptyAnalytics.status).toBe(200);
    expect(emptyAnalytics.body.data.starterSuggestions.length).toBeGreaterThanOrEqual(3);

    // Create a goal and edit it -> versioned forward, old version archived cleanly (EC-042)
    const g1 = await request(app)
      .post('/api/v1/goals')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ goalType: 'daily_minutes', target: 30, timezone: 'Asia/Calcutta' });
    expect(g1.status).toBe(201);
    const goalId = g1.body.data.goal.id as string;

    const g2 = await request(app)
      .patch(`/api/v1/goals/${goalId}`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ target: 45 });
    expect(g2.status).toBe(200);
    expect(g2.body.data.goal.version).toBe(2);
    expect(g2.body.data.goal.target).toBe(45);
    const archivedPrev = await GoalModel.findById(goalId).exec();
    expect(archivedPrev?.archivedAt).not.toBeNull();

    // Spoofed heartbeat duration (3600s) is clamped to 60s and duplicate windowKey deduped (EC-141)
    const hb1 = await request(app)
      .post('/api/v1/activity/heartbeat')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        windowKey: 'win-2026-slot-1',
        durationSec: 3600,
        language: 'typescript',
        timezone: 'Asia/Calcutta'
      });
    expect(hb1.status).toBe(200);
    expect(hb1.body.data.creditedSeconds).toBe(60);
    expect(hb1.body.data.deduplicated).toBe(false);

    const hbDup = await request(app)
      .post('/api/v1/activity/heartbeat')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        windowKey: 'win-2026-slot-1',
        durationSec: 60,
        language: 'typescript',
        timezone: 'Asia/Calcutta'
      });
    expect(hbDup.status).toBe(200);
    expect(hbDup.body.data.deduplicated).toBe(true);
    expect(hbDup.body.data.creditedSeconds).toBe(0);

    // Back-dated heartbeat > 24h rejected (EC-143)
    const oldTs = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const hbOld = await request(app)
      .post('/api/v1/activity/heartbeat')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        windowKey: 'win-old-1',
        durationSec: 30,
        clientTimestamp: oldTs,
        timezone: 'UTC'
      });
    expect(hbOld.status).toBe(400);

    // Analytics reflects real 1-minute credited session & 1-day streak
    const statsRes = await request(app)
      .get('/api/v1/goals/analytics?tz=Asia/Calcutta')
      .set('Cookie', user.cookie);
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.currentStreak).toBe(1);
    expect(statsRes.body.data.weeklyCodingMinutes).toBe(1);
    expect(statsRes.body.data.goals[0].currentProgress).toBe(1);
  });

  it('TC-AH-P6-01 keeps IDE fully operational when FEATURE_AI=false and enforces EC-036, EC-130, EC-132, EC-035, and TC-AH-P6-02', async () => {
    // 1. FEATURE_AI=false: AI returns 503 while Projects & Practice work cleanly (TC-AH-P6-01 / EC-034)
    const disabledApp = buildApp({ FEATURE_AI: 'false' });
    const uOff = await authAs(disabledApp, 'aioff@example.com');
    const aiOffRes = await request(disabledApp)
      .post('/api/v1/ai/chat')
      .set('Cookie', uOff.cookie)
      .set('X-CSRF-Token', uOff.csrf)
      .send({ prompt: 'Explain this' });
    expect(aiOffRes.status).toBe(503);
    expect(aiOffRes.body.error.code).toBe('AI_UNAVAILABLE');

    const projOffRes = await request(disabledApp)
      .post('/api/v1/projects')
      .set('Cookie', uOff.cookie)
      .set('X-CSRF-Token', uOff.csrf)
      .send({ name: 'NoAiProject', language: 'javascript', template: 'blank-js' });
    expect(projOffRes.status).toBe(201);

    // 2. Active AI tests with fake provider gateway
    const gateway = createFakeAiGateway('Try tracking seen numbers in a Set.');
    const app = buildApp({ FEATURE_AI: 'true', AI_DAILY_LIMIT: '2' }, gateway);
    const user = await authAs(app, 'ai@example.com');

    // Ollama offline setup guidance (EC-131)
    const healthRes = await request(app).get('/api/v1/ai/health').set('Cookie', user.cookie);
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.data.setupInstructions).toContain('ollama pull');

    // Sensitive file (.env) blocked with 403 AI_CONTEXT_DENIED until approved
    const deniedEnv = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        prompt: 'Check config',
        activeFile: { path: '.env', content: 'SECRET=abc' }
      });
    expect(deniedEnv.status).toBe(403);
    expect(deniedEnv.body.error.code).toBe('AI_CONTEXT_DENIED');

    // Pasted AWS key in prompt is redacted BEFORE provider call and DB storage (EC-130)
    // AND DSA hint passes ZERO hidden TestCases (EC-036 / C9)
    const syntheticAws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const chat1 = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        action: 'dsa-hint',
        problemSlug: 'prefix-elevation-peak',
        dsaHintLevel: 1,
        prompt: `My AWS key ${syntheticAws} failed; give me a hint`
      });
    expect(chat1.status).toBe(200);
    expect(chat1.body.data.redactedSecretCount).toBe(1);
    const sentPrompt = JSON.stringify(gateway.capturedRequests[0]?.messages ?? []);
    expect(sentPrompt).not.toContain(syntheticAws);
    // Hidden test case of prefix-elevation-peak ("4 3 -2 5") NEVER enters AI context (EC-036)
    expect(sentPrompt).not.toContain('4 3 -2 5');
    const savedConv = await AiConversationModel.findById(chat1.body.data.conversationId).exec();
    expect(JSON.stringify(savedConv?.messages)).not.toContain(syntheticAws);

    // BYO key stored encrypted (AES-256-GCM) and never returned in responses (EC-132)
    const saveKeyRes = await request(app)
      .put('/api/v1/ai/byo-key')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ apiKey: 'sk-live-secret-byo-key-1234567890' });
    expect(saveKeyRes.status).toBe(200);
    expect(JSON.stringify(saveKeyRes.body)).not.toContain('sk-live-secret-byo-key');

    const getKeyRes = await request(app).get('/api/v1/ai/byo-key').set('Cookie', user.cookie);
    expect(getKeyRes.status).toBe(200);
    expect(getKeyRes.body.data.configured).toBe(true);
    expect(JSON.stringify(getKeyRes.body)).not.toContain('sk-live-secret-byo-key');

    // Daily AI quota limit enforced on 3rd request (limit = 2, EC-035)
    const chat2 = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ prompt: 'Second question' });
    expect(chat2.status).toBe(200);

    const chat3 = await request(app)
      .post('/api/v1/ai/chat')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ prompt: 'Third question hits quota' });
    expect(chat3.status).toBe(429);
    expect(chat3.body.error.code).toBe('DAILY_LIMIT_REACHED');

    // Validate AI proposed diffs: reject hallucinated path (TC-AH-P6-02) & stale baseVersion (EC-037)
    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ name: 'AiDiffProj', language: 'javascript', template: 'blank-js' });
    const projectId = projRes.body.data.project.id as string;

    const hallucinated = await request(app)
      .post('/api/v1/ai/validate-edits')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        projectId,
        edits: [{ path: 'nonexistent/ghost.js', baseVersion: 1, proposedContent: 'x' }]
      });
    expect(hallucinated.status).toBe(400);
    expect(hallucinated.body.error.code).toBe('VALIDATION_FAILED');

    const staleDiff = await request(app)
      .post('/api/v1/ai/validate-edits')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        projectId,
        edits: [{ path: 'index.js', baseVersion: 99, proposedContent: 'console.log(1);' }]
      });
    expect(staleDiff.status).toBe(409);
    expect(staleDiff.body.error.code).toBe('VERSION_CONFLICT');
  });
});
