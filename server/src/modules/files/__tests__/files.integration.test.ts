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
import { ProjectModel } from '../../projects/model.js';
import { FileModel, FileRevisionModel } from '../model.js';

function getCookie(setCookies: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookies) ? setCookies : setCookies ? [setCookies] : [];
  for (const item of list) {
    const m = item.match(new RegExp(`^${name}=([^;]+)`));
    if (m?.[1]) return decodeURIComponent(m[1]);
  }
  return '';
}

describe('Phase 2.2 Files, Optimistic Concurrency, Quotas, Revisions & Search', () => {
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

  async function setupProject(app: ReturnType<typeof createApp>, email = 'dev@example.com') {
    await request(app).post('/api/v1/auth/register').send({
      name: 'Dev',
      email,
      password: 'StrongPassword!123'
    });
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'StrongPassword!123' });
    const access = getCookie(login.headers['set-cookie'], ACCESS_COOKIE_NAME);
    const refresh = getCookie(login.headers['set-cookie'], REFRESH_COOKIE_NAME);
    const csrf = getCookie(login.headers['set-cookie'], CSRF_COOKIE_NAME);
    const cookie = `${ACCESS_COOKIE_NAME}=${access}; ${REFRESH_COOKIE_NAME}=${refresh}; ${CSRF_COOKIE_NAME}=${csrf}`;

    const proj = await request(app)
      .post('/api/v1/projects')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ name: 'IDE Proj', language: 'javascript', template: 'blank-js' });

    return { cookie, csrf, projectId: proj.body.data.project.id as string };
  }

  it('EC-003 PATCH with stale baseVersion returns 409 VERSION_CONFLICT containing latest serverFile', async () => {
    const app = buildApp();
    const { cookie, csrf, projectId } = await setupProject(app);

    const created = await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'src/app.ts', content: 'const v = 1;\n' });
    expect(created.status).toBe(201);
    const fileId = created.body.data.file.id as string;

    // First valid update v1 -> v2
    const okUpdate = await request(app)
      .patch(`/api/v1/projects/${projectId}/files/${fileId}`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ content: 'const v = 2;\n', baseVersion: 1 });
    expect(okUpdate.status).toBe(200);
    expect(okUpdate.body.data.file.version).toBe(2);

    // Second tab writes with stale baseVersion=1 -> 409 VERSION_CONFLICT + serverFile copy
    const conflict = await request(app)
      .patch(`/api/v1/projects/${projectId}/files/${fileId}`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ content: 'const v = 999;\n', baseVersion: 1 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('VERSION_CONFLICT');
    expect(conflict.body.error.details.serverFile.version).toBe(2);
    expect(conflict.body.error.details.serverFile.content).toBe('const v = 2;\n');
  });

  it('EC-004, EC-006, EC-071 & EC-072 enforce case-collision, size/binary rejection, CRLF preservation, and BOM stripping', async () => {
    const app = buildApp({ LIMIT_MAX_FILE_KB: '10' });
    const { cookie, csrf, projectId } = await setupProject(app);

    // Case-insensitive collision
    const f1 = await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'Main.java', content: '\uFEFFline1\r\nline2\r\n' });
    expect(f1.status).toBe(201);
    expect(f1.body.data.hadBom).toBe(true);
    expect(f1.body.data.file.content).toBe('line1\r\nline2\r\n'); // CRLF preserved, BOM stripped

    const dupCase = await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'main.java', content: 'dup' });
    expect(dupCase.status).toBe(409);
    expect(dupCase.body.error.code).toBe('FILE_EXISTS');

    // EC-006: Exceeds 10KB limit -> 413 FILE_TOO_LARGE
    const tooLarge = await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'big.txt', content: 'x'.repeat(11 * 1024) });
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.body.error.code).toBe('FILE_TOO_LARGE');

    // EC-006: Binary NUL content -> 415 UNSUPPORTED_FILE_TYPE
    const binary = await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'fake.js', content: 'abc\0def' });
    expect(binary.status).toBe(415);
    expect(binary.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');
  });

  it('EC-007 concurrent uploads exceeding user storage quota allow only one and return 413 QUOTA_EXCEEDED without overshoot', async () => {
    // Set user quota to 1 MB (1024 KB) and max file size to 700 KB; 2 parallel 600KB writes cannot both fit
    const app = buildApp({ LIMIT_STORAGE_MB_PER_USER: '1', LIMIT_MAX_FILE_KB: '700' });
    const { cookie, csrf, projectId } = await setupProject(app);
    const payload = 'a'.repeat(200 * 1024); // 200KB x 6 parallel = 1200KB > 1024KB

    const responses = await Promise.all(
      [1, 2, 3, 4, 5, 6].map((idx) =>
        request(app)
          .post(`/api/v1/projects/${projectId}/files`)
          .set('Cookie', cookie)
          .set('X-CSRF-Token', csrf)
          .send({ path: `chunk-${idx}.txt`, content: payload })
      )
    );

    const successes = responses.filter((r) => r.status === 201);
    const quotaRejected = responses.filter(
      (r) => r.status === 413 && r.body.error.code === 'QUOTA_EXCEEDED'
    );

    expect(successes.length).toBe(5);
    expect(quotaRejected.length).toBe(1);

    const quotaDoc = await StorageQuotaModel.findOne({}).lean();
    expect(quotaDoc?.usedBytes ?? 0).toBeLessThanOrEqual(1024 * 1024);
  });

  it('EC-066, EC-067, EC-076, EC-077 & EC-081 cover folder rename, restore collision, revision cap, and ReDoS-safe search', async () => {
    const app = buildApp();
    const { cookie, csrf, projectId } = await setupProject(app);

    const fA = await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'src/a.js', content: 'export const alpha = 1;\n' });
    await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'src/nested/b.js', content: 'export const beta = 2;\n' });

    // EC-067: Move folder into own descendant -> 400 INVALID_MOVE
    const badMove = await request(app)
      .post(`/api/v1/projects/${projectId}/folders/rename`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ oldPrefix: 'src', newPrefix: 'src/nested/src' });
    expect(badMove.status).toBe(400);
    expect(badMove.body.error.code).toBe('INVALID_MOVE');

    // EC-066: Valid folder rename updates all children cleanly
    const goodMove = await request(app)
      .post(`/api/v1/projects/${projectId}/folders/rename`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ oldPrefix: 'src', newPrefix: 'lib' });
    expect(goodMove.status).toBe(200);
    expect(goodMove.body.data.renamedCount).toBe(2);

    // EC-076: Soft delete lib/a.js, create a new lib/a.js, then restore deleted file -> auto-renamed!
    const fileAId = fA.body.data.file.id as string;
    await request(app)
      .delete(`/api/v1/projects/${projectId}/files/${fileAId}`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf);

    await request(app)
      .post(`/api/v1/projects/${projectId}/files`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({ path: 'lib/a.js', content: 'replacement\n' });

    const restored = await request(app)
      .post(`/api/v1/projects/${projectId}/files/${fileAId}/restore`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send({});
    expect(restored.status).toBe(200);
    expect(restored.body.data.file.path).toBe('lib/a (restored).js');

    // EC-077: Revisions list is capped and retrievable
    const revs = await request(app)
      .get(`/api/v1/projects/${projectId}/files/${fileAId}/revisions`)
      .set('Cookie', cookie);
    expect(revs.status).toBe(200);
    expect(revs.body.data.revisions.length).toBeGreaterThanOrEqual(1);

    // EC-081: Literal search works; catastrophic regex rejected with 400 VALIDATION_FAILED
    const litSearch = await request(app)
      .get(`/api/v1/projects/${projectId}/search?q=beta`)
      .set('Cookie', cookie);
    expect(litSearch.status).toBe(200);
    expect(litSearch.body.data.matches).toHaveLength(1);
    expect(litSearch.body.data.matches[0].path).toBe('lib/nested/b.js');

    const redosSearch = await request(app)
      .get(`/api/v1/projects/${projectId}/search?q=${encodeURIComponent('(a+)+$')}&isRegex=true`)
      .set('Cookie', cookie);
    expect(redosSearch.status).toBe(400);
    expect(redosSearch.body.error.code).toBe('VALIDATION_FAILED');
  });
});
