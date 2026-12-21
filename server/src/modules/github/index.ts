import {
  githubCallbackBodySchema,
  githubCommitPushBodySchema,
  githubImportBodySchema,
  projectIdParamsSchema
} from '@codeorbit/shared';
import express, {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  Router
} from 'express';
import type { AppEnv } from '../../config/env.js';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import { EnvelopeCrypto, buildCryptoKeyRing } from '../../core/security/crypto.js';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { type GitHubApiClient, HttpGitHubApiClient } from './client.js';
import {
  GITHUB_OAUTH_STATE_COOKIE,
  type GitHubFilesBridge,
  type GitHubProjectBridge,
  GitHubService
} from './service.js';

export interface RegisterGitHubOptions {
  env: AppEnv;
  limits: AppLimits;
  projectBridge: GitHubProjectBridge;
  filesBridge: GitHubFilesBridge;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  apiClient?: GitHubApiClient;
}

export function registerGitHubModule(options: RegisterGitHubOptions): {
  router: Router;
  service: GitHubService;
} {
  const keyRing = buildCryptoKeyRing(
    options.env.ENCRYPTION_KEY_ID,
    options.env.ENCRYPTION_KEY_CURRENT,
    options.env.ENCRYPTION_KEYS_PREVIOUS
  );
  const cryptoBox = new EnvelopeCrypto(keyRing);
  const apiClient =
    options.apiClient ??
    new HttpGitHubApiClient(
      options.env.GITHUB_CLIENT_ID,
      options.env.GITHUB_CLIENT_SECRET,
      `${options.env.CLIENT_ORIGIN.replace(/\/+$/, '')}/github/callback`
    );
  const oauthConfigured = Boolean(
    options.env.GITHUB_CLIENT_ID.trim() && options.env.GITHUB_CLIENT_SECRET.trim()
  );

  const service = new GitHubService(
    apiClient,
    cryptoBox,
    options.projectBridge,
    options.filesBridge,
    options.limits,
    {
      clientId: options.env.GITHUB_CLIENT_ID,
      clientOrigin: options.env.CLIENT_ORIGIN,
      stateSigningSecret: options.env.CSRF_SECRET,
      webhookSecret: options.env.GITHUB_WEBHOOK_SECRET,
      featurePushEnabled: options.env.FEATURE_GITHUB_PUSH
    }
  );

  const router = Router();
  const requireCsrf = createCsrfProtection(options.env.CSRF_SECRET);
  const isProd = options.env.NODE_ENV === 'production';
  let crossSiteProd = false;
  if (isProd) {
    try {
      crossSiteProd =
        new URL(options.env.CLIENT_ORIGIN).hostname !== new URL(options.env.API_BASE_URL).hostname;
    } catch {
      crossSiteProd = false;
    }
  }
  const oauthCookieSameSite: 'lax' | 'none' = crossSiteProd ? 'none' : 'lax';

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'gh-read',
    limit: 60,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'gh-write',
    limit: 20,
    windowSec: 60
  });

  router.get(
    '/github/connection',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const connection = await service.getConnection(req.auth.userId);
        sendSuccess(res, { connection, oauthConfigured }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/github/connection',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.disconnect(req.auth.userId);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/github/oauth/start',
    options.requireAuth,
    readLimit,
    (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const started = service.startOAuth(req.auth.userId);
        res.cookie(GITHUB_OAUTH_STATE_COOKIE, started.stateCookieValue, {
          httpOnly: true,
          secure: isProd,
          sameSite: req.header('x-vercel-id') ? 'lax' : oauthCookieSameSite,
          maxAge: 10 * 60 * 1000,
          path: '/'
        });
        sendSuccess(res, { authUrl: started.authUrl, state: started.state }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/github/oauth/callback',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: githubCallbackBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const rawCookie =
          typeof req.cookies?.[GITHUB_OAUTH_STATE_COOKIE] === 'string'
            ? req.cookies[GITHUB_OAUTH_STATE_COOKIE]
            : undefined;
        res.clearCookie(GITHUB_OAUTH_STATE_COOKIE, {
          path: '/',
          secure: isProd,
          sameSite: req.header('x-vercel-id') ? 'lax' : oauthCookieSameSite
        });
        const connection = await service.completeOAuth(req.auth.userId, req.body, rawCookie);
        sendSuccess(res, { connection }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/github/repos',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.listRepos(req.auth.userId);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/github/import',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: githubImportBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.importRepo(req.auth.userId, req.body);
        sendSuccess(res, result, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/github/projects/:projectId/scan-secrets',
    options.requireAuth,
    requireCsrf,
    readLimit,
    validate({ params: projectIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.scanProjectSecrets(
          req.auth.userId,
          String(req.params.projectId)
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/github/projects/:projectId/commit-push',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: projectIdParamsSchema, body: githubCommitPushBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.commitAndPush(
          req.auth.userId,
          String(req.params.projectId),
          req.body
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/github/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const raw = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
        const result = await service.handleWebhook(
          raw,
          req.header('x-hub-signature-256'),
          req.header('x-github-delivery'),
          req.header('x-github-event')
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export { GITHUB_OAUTH_STATE_COOKIE };
export type { GitHubApiClient, GitHubService };
