import crypto from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createAppWithServices } from '../../../app.js';
import { parseEnv } from '../../../config/env.js';
import { makeValidRawEnv } from '../../../config/__tests__/envFixture.js';
import { AuditLogModel } from '../../../core/audit/auditLog.model.js';
import { connectMongo, disconnectMongo, pingMongo } from '../../../core/db/mongo.js';
import { AppError } from '../../../core/errors/AppError.js';
import { MemoryMailer } from '../../../core/mail/mailer.js';
import { CSRF_COOKIE_NAME } from '../../../core/security/csrf.js';
import { MemoryRateLimitStore } from '../../../core/security/rateLimit.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../../middleware/auth.js';
import { CURATED_DOCS_CATALOG } from '../../../seeds/docsCatalog.js';
import {
  type GitHubApiClient,
  type GitHubProfile,
  type GitHubPushPayload,
  type GitHubRepoTreeSnapshot
} from '../client.js';
import { GITHUB_OAUTH_STATE_COOKIE } from '../index.js';
import { GitConnectionModel } from '../model.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

function createMockGitHubClient(
  overrides: {
    profile?: GitHubProfile;
    snapshot?: GitHubRepoTreeSnapshot;
    failAuthOnRepos?: boolean;
  } = {}
): GitHubApiClient & { pushedPayloads: GitHubPushPayload[] } {
  const pushedPayloads: GitHubPushPayload[] = [];
  return {
    pushedPayloads,
    async exchangeOAuthCode() {
      return { accessToken: 'gho_mock_oauth_token_123456', scopes: ['read:user', 'repo'] };
    },
    async getProfile() {
      return (
        overrides.profile ?? {
          accountId: 'gh-user-1001',
          username: 'surya-dev',
          email: 'surya@example.com',
          emailVerified: true
        }
      );
    },
    async listRepos() {
      if (overrides.failAuthOnRepos) {
        throw new AppError('GITHUB_REAUTH_REQUIRED', 'Token revoked');
      }
      return [
        {
          id: 1,
          owner: 'surya-dev',
          name: 'demo-repo',
          fullName: 'surya-dev/demo-repo',
          private: true,
          defaultBranch: 'main',
          sizeKb: 120,
          description: 'Demo repo',
          htmlUrl: 'https://github.com/surya-dev/demo-repo'
        }
      ];
    },
    async fetchRepoSnapshot() {
      return (
        overrides.snapshot ?? {
          defaultBranch: 'main',
          sizeKb: 120,
          files: [
            { path: 'index.js', content: 'console.log("remote");\n' },
            { path: 'huge.bin', content: '', isBinary: true, sizeBytes: 1024 },
            { path: '.gitmodules', content: '[submodule "x"]\n' }
          ]
        }
      );
    },
    async pushCommit(_token, payload) {
      pushedPayloads.push(payload);
      return {
        commitSha: 'abc123def456',
        branch: payload.branch,
        htmlUrl: `https://github.com/${payload.owner}/${payload.repo}/commit/abc123def456`
      };
    }
  };
}

describe('Phase 5 DevTools: GitHub Security, Isolated Live Preview & Curated Docs Hub', () => {
  let mongod: MongoMemoryServer;
  let rateLimitStore: MemoryRateLimitStore;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectMongo(mongod.getUri());
    await GitConnectionModel.syncIndexes();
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

  function buildApp(
    envOverrides: Record<string, string> = {},
    githubApiClient: GitHubApiClient = createMockGitHubClient()
  ) {
    const env = parseEnv(
      makeValidRawEnv({
        MONGODB_URI: mongod.getUri(),
        FEATURE_GITHUB_PUSH: 'true',
        FEATURE_PREVIEW: 'true',
        CLIENT_ORIGIN: 'http://localhost:5173',
        PREVIEW_ORIGIN: 'http://localhost:5174',
        GITHUB_WEBHOOK_SECRET: 'webhook-signing-secret-123456',
        ...envOverrides
      })
    );
    return createAppWithServices({
      env,
      mailer: new MemoryMailer(),
      rateLimitStore,
      githubApiClient,
      readinessChecks: { checkMongo: pingMongo, checkRedis: async () => true }
    }).app;
  }

  async function authAs(app: ReturnType<typeof buildApp>, email: string) {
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

  it('TC-SEC-P5-01 / TC-SEC-P5-02 enforces OAuth state replay audit (EC-059), verified email (EC-061), duplicate account block (EC-060), and encrypted token storage', async () => {
    const mockGh = createMockGitHubClient();
    const app = buildApp({}, mockGh);
    const userA = await authAs(app, 'gha@example.com');
    const userB = await authAs(app, 'ghb@example.com');

    // 1. Missing/tampered state cookie aborts & logs AuditLogs (EC-059)
    const badState = await request(app)
      .post('/api/v1/github/oauth/callback')
      .set('Cookie', userA.cookie)
      .set('X-CSRF-Token', userA.csrf)
      .send({ code: 'oauth-code-1', state: 'forged-state-value-123456' });
    expect(badState.status).toBe(401);
    const mismatchAudit = await AuditLogModel.findOne({
      action: 'github.oauth.state_mismatch'
    }).exec();
    expect(mismatchAudit).not.toBeNull();

    // 2. Valid OAuth start + callback succeeds and stores AES-256-GCM encrypted token
    const startA = await request(app).get('/api/v1/github/oauth/start').set('Cookie', userA.cookie);
    expect(startA.status).toBe(200);
    const stateCookieA = getCookie(startA.headers['set-cookie'], GITHUB_OAUTH_STATE_COOKIE);
    const stateValA = startA.body.data.state as string;

    const cbA = await request(app)
      .post('/api/v1/github/oauth/callback')
      .set('Cookie', `${userA.cookie}; ${GITHUB_OAUTH_STATE_COOKIE}=${stateCookieA}`)
      .set('X-CSRF-Token', userA.csrf)
      .send({ code: 'valid-code', state: stateValA });
    expect(cbA.status).toBe(200);
    expect(cbA.body.data.connection.username).toBe('surya-dev');
    // Raw access token is NEVER returned to client or stored in plaintext in DB
    expect(JSON.stringify(cbA.body)).not.toContain('gho_mock_oauth_token');
    const rawConn = await GitConnectionModel.findOne({ accountId: 'gh-user-1001' })
      .select('+encryptedToken')
      .exec();
    expect(rawConn?.encryptedToken).toBeDefined();
    expect(rawConn?.encryptedToken).not.toContain('gho_mock_oauth_token');

    // 3. Replaying the same OAuth state is rejected (EC-059)
    const replayA = await request(app)
      .post('/api/v1/github/oauth/callback')
      .set('Cookie', `${userA.cookie}; ${GITHUB_OAUTH_STATE_COOKIE}=${stateCookieA}`)
      .set('X-CSRF-Token', userA.csrf)
      .send({ code: 'valid-code', state: stateValA });
    expect(replayA.status).toBe(401);

    // 4. User B trying to link the same GitHub accountId is refused (EC-060 / TC-SEC-P5-02)
    const startB = await request(app).get('/api/v1/github/oauth/start').set('Cookie', userB.cookie);
    const stateCookieB = getCookie(startB.headers['set-cookie'], GITHUB_OAUTH_STATE_COOKIE);
    const cbB = await request(app)
      .post('/api/v1/github/oauth/callback')
      .set('Cookie', `${userB.cookie}; ${GITHUB_OAUTH_STATE_COOKIE}=${stateCookieB}`)
      .set('X-CSRF-Token', userB.csrf)
      .send({ code: 'valid-code', state: startB.body.data.state });
    expect(cbB.status).toBe(409);
    expect(cbB.body.error.code).toBe('DUPLICATE_REQUEST');

    // 5. Unverified GitHub email is blocked (EC-061)
    const unverifiedApp = buildApp(
      {},
      createMockGitHubClient({
        profile: {
          accountId: 'gh-unverified-99',
          username: 'unverified',
          email: 'u@example.com',
          emailVerified: false
        }
      })
    );
    const userC = await authAs(unverifiedApp, 'ghc@example.com');
    const startC = await request(unverifiedApp)
      .get('/api/v1/github/oauth/start')
      .set('Cookie', userC.cookie);
    const stateCookieC = getCookie(startC.headers['set-cookie'], GITHUB_OAUTH_STATE_COOKIE);
    const cbC = await request(unverifiedApp)
      .post('/api/v1/github/oauth/callback')
      .set('Cookie', `${userC.cookie}; ${GITHUB_OAUTH_STATE_COOKIE}=${stateCookieC}`)
      .set('X-CSRF-Token', userC.csrf)
      .send({ code: 'code', state: startC.body.data.state });
    expect(cbC.status).toBe(403);
    expect(cbC.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('TC-SEC-P5-03 / TC-AH-P5-01 enforces repo import filtering, pre-push secret scan + override audit, explicit confirmPush, force=false, and webhook HMAC dedupe', async () => {
    const mockGh = createMockGitHubClient();
    const app = buildApp({}, mockGh);
    const user = await authAs(app, 'push@example.com');

    // Connect GitHub
    const start = await request(app).get('/api/v1/github/oauth/start').set('Cookie', user.cookie);
    const stateCookie = getCookie(start.headers['set-cookie'], GITHUB_OAUTH_STATE_COOKIE);
    await request(app)
      .post('/api/v1/github/oauth/callback')
      .set('Cookie', `${user.cookie}; ${GITHUB_OAUTH_STATE_COOKIE}=${stateCookie}`)
      .set('X-CSRF-Token', user.csrf)
      .send({ code: 'code', state: start.body.data.state });

    // Import repo -> skips binary & .gitmodules cleanly (EC-116 / EC-125)
    const impRes = await request(app)
      .post('/api/v1/github/import')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ owner: 'surya-dev', repo: 'demo-repo' });
    expect(impRes.status).toBe(201);
    expect(impRes.body.data.importedCount).toBe(1);
    expect(impRes.body.data.skipped.length).toBe(2);
    const projectId = impRes.body.data.project.id as string;

    // Add a file containing a synthetic AWS key fixture
    const syntheticAws = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ path: 'secrets.js', content: `export const AWS = "${syntheticAws}";\n` });

    // Push without confirmPush -> 400 VALIDATION_FAILED (TC-AH-P5-01)
    const noConfirm = await request(app)
      .post(`/api/v1/github/projects/${projectId}/commit-push`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        owner: 'surya-dev',
        repo: 'demo-repo',
        commitMessage: 'add secrets',
        confirmPush: false
      });
    expect(noConfirm.status).toBe(400);

    // Push with confirmPush but secret in diff -> 422 SECRET_DETECTED with masked findings (EC-032)
    const blockedSecret = await request(app)
      .post(`/api/v1/github/projects/${projectId}/commit-push`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        owner: 'surya-dev',
        repo: 'demo-repo',
        commitMessage: 'add config',
        confirmPush: true
      });
    expect(blockedSecret.status).toBe(422);
    expect(blockedSecret.body.error.code).toBe('SECRET_DETECTED');
    expect(JSON.stringify(blockedSecret.body)).not.toContain(syntheticAws);

    // Explicit acknowledgeSecrets: true -> pushes with force: false and writes AuditLogs
    const overridePush = await request(app)
      .post(`/api/v1/github/projects/${projectId}/commit-push`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        owner: 'surya-dev',
        repo: 'demo-repo',
        commitMessage: 'add config intentionally',
        confirmPush: true,
        acknowledgeSecrets: true
      });
    expect(overridePush.status).toBe(200);
    expect(mockGh.pushedPayloads.length).toBe(1);
    expect(mockGh.pushedPayloads[0]?.force).toBe(false);
    const overrideAudit = await AuditLogModel.findOne({
      action: 'github.push.secret_override'
    }).exec();
    expect(overrideAudit).not.toBeNull();

    // Webhook HMAC verification & replay deduplication (EC-122)
    const payloadStr = JSON.stringify({ ref: 'refs/heads/main' });
    const sig = `sha256=${crypto
      .createHmac('sha256', 'webhook-signing-secret-123456')
      .update(payloadStr)
      .digest('hex')}`;

    const forged = await request(app)
      .post('/api/v1/github/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', 'sha256=deadbeef')
      .set('X-GitHub-Delivery', 'deliv-1')
      .send(payloadStr);
    expect(forged.status).toBe(401);

    const validWh = await request(app)
      .post('/api/v1/github/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sig)
      .set('X-GitHub-Delivery', 'deliv-1')
      .set('X-GitHub-Event', 'push')
      .send(payloadStr);
    expect(validWh.status).toBe(200);
    expect(validWh.body.data.duplicate).toBe(false);

    const dupWh = await request(app)
      .post('/api/v1/github/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', sig)
      .set('X-GitHub-Delivery', 'deliv-1')
      .set('X-GitHub-Event', 'push')
      .send(payloadStr);
    expect(dupWh.status).toBe(200);
    expect(dupWh.body.data.duplicate).toBe(true);
  });

  it('EC-047 / TC-AH-P5-03 isolates Live Preview with strict sandbox CSP (no allow-same-origin) and verifies TC-AH-P5-02 Docs Hub + EC-147 idempotent bookmarks', async () => {
    // 1. Env parser refuses FEATURE_PREVIEW=true when PREVIEW_ORIGIN === CLIENT_ORIGIN (TC-AH-P5-03)
    expect(() =>
      parseEnv(
        makeValidRawEnv({
          FEATURE_PREVIEW: 'true',
          CLIENT_ORIGIN: 'http://localhost:5173',
          PREVIEW_ORIGIN: 'http://localhost:5173'
        })
      )
    ).toThrow(/PREVIEW_ORIGIN/i);

    const app = buildApp();
    const user = await authAs(app, 'preview@example.com');

    // Create static web project and mint preview token
    const projRes = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({ name: 'WebDemo', language: 'html', template: 'web-html-css-js' });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.data.project.id as string;

    const tokRes = await request(app)
      .post(`/api/v1/preview/${projectId}/token`)
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({});
    expect(tokRes.status).toBe(201);
    const token = tokRes.body.data.token as string;
    expect(tokRes.body.data.previewUrl).toContain('http://localhost:5174/api/v1/preview/render/');

    const htmlRes = await request(app).get(`/api/v1/preview/render/${token}/index.html`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers['content-type']).toContain('text/html');
    expect(htmlRes.headers['content-security-policy']).toContain('sandbox allow-scripts');
    expect(htmlRes.headers['content-security-policy']).not.toContain('allow-same-origin');
    expect(htmlRes.headers['x-content-type-options']).toBe('nosniff');
    expect(htmlRes.text).toContain('codeorbit:preview-console');

    // 2. Curated Docs Hub licensing rule (TC-AH-P5-02) + contextual file recommendation + idempotent bookmarks (EC-147)
    for (const entry of CURATED_DOCS_CATALOG) {
      expect(entry.url.startsWith('https://')).toBe(true);
      expect(entry.summary.length).toBeLessThanOrEqual(240);
    }

    const docsPy = await request(app)
      .get('/api/v1/docs?fileName=solution.py')
      .set('Cookie', user.cookie);
    expect(docsPy.status).toBe(200);
    expect(docsPy.body.data.recommendedLanguage).toBe('python');
    expect(docsPy.body.data.docs.length).toBeGreaterThan(0);

    const b1 = await request(app)
      .post('/api/v1/docs/bookmarks')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        docKey: 'mdn-js-guide',
        title: 'MDN JavaScript Guide',
        url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide'
      });
    expect(b1.status).toBe(201);

    // Duplicate bookmark is idempotent (EC-147)
    const b2 = await request(app)
      .post('/api/v1/docs/bookmarks')
      .set('Cookie', user.cookie)
      .set('X-CSRF-Token', user.csrf)
      .send({
        docKey: 'mdn-js-guide',
        title: 'MDN JavaScript Guide',
        url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide'
      });
    expect(b2.status).toBe(201);
    expect(b2.body.data.bookmark.id).toBe(b1.body.data.bookmark.id);
  });
});
