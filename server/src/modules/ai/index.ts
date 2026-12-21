import {
  aiByoKeyBodySchema,
  aiChatRequestBodySchema,
  aiValidateProposalBodySchema
} from '@codeorbit/shared';
import {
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
import type { ExecutionGuardStore } from '../executions/index.js';
import { type AiProviderGateway, HttpAiProviderGateway } from './provider.js';
import { type AiFilesBridge, type AiProjectBridge, AiService } from './service.js';

export interface RegisterAiOptions {
  env: AppEnv;
  limits: AppLimits;
  projectBridge: AiProjectBridge;
  filesBridge: AiFilesBridge;
  guardStore: ExecutionGuardStore;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  gateway?: AiProviderGateway;
}

export function registerAiModule(options: RegisterAiOptions): {
  router: Router;
  service: AiService;
} {
  const keyRing = buildCryptoKeyRing(
    options.env.ENCRYPTION_KEY_ID,
    options.env.ENCRYPTION_KEY_CURRENT,
    options.env.ENCRYPTION_KEYS_PREVIOUS
  );
  const cryptoBox = new EnvelopeCrypto(keyRing);
  const gateway = options.gateway ?? new HttpAiProviderGateway(options.env.OLLAMA_BASE_URL);

  const serverProfiles: Array<{
    id: 'gemini' | 'groq';
    label: string;
    apiKey: string;
    baseUrl: string;
    defaultModel: string;
  }> = [];

  if (options.env.AI_BYO_API_KEY.trim().length > 0) {
    serverProfiles.push({
      id: 'gemini',
      label: 'Google Gemini',
      apiKey: options.env.AI_BYO_API_KEY.trim(),
      baseUrl: options.env.AI_BYO_BASE_URL,
      defaultModel: options.env.AI_BYO_MODEL
    });
  }
  if (options.env.AI_GROQ_API_KEY.trim().length > 0) {
    serverProfiles.push({
      id: 'groq',
      label: 'Groq (GPT-OSS 120B)',
      apiKey: options.env.AI_GROQ_API_KEY.trim(),
      baseUrl: options.env.AI_GROQ_BASE_URL,
      defaultModel: options.env.AI_GROQ_MODEL
    });
  }

  const service = new AiService(
    gateway,
    options.guardStore,
    cryptoBox,
    options.projectBridge,
    options.filesBridge,
    options.limits,
    {
      featureAiEnabled: options.env.FEATURE_AI,
      defaultProvider: options.env.AI_DEFAULT_PROVIDER,
      ollamaBaseUrl: options.env.OLLAMA_BASE_URL,
      serverProfiles
    }
  );

  const router = Router();
  const requireCsrf = createCsrfProtection(options.env.CSRF_SECRET);

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'ai-read',
    limit: 60,
    windowSec: 60
  });
  const chatLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'ai-chat',
    limit: 20,
    windowSec: 60
  });

  router.get(
    '/ai/health',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const health = await service.getHealth(req.auth.userId);
        sendSuccess(res, health, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/ai/chat',
    options.requireAuth,
    requireCsrf,
    chatLimit,
    validate({ body: aiChatRequestBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      const abortController = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) abortController.abort();
      });
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.chat(req.auth.userId, req.body, abortController.signal);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/ai/conversations',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
        const conversations = await service.listConversations(req.auth.userId, projectId);
        sendSuccess(res, { conversations }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/ai/validate-edits',
    options.requireAuth,
    requireCsrf,
    readLimit,
    validate({ body: aiValidateProposalBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.validateProposedEdits(req.auth.userId, req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/ai/byo-key',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const status = await service.getByoKeyStatus(req.auth.userId);
        sendSuccess(res, status, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/ai/byo-key',
    options.requireAuth,
    requireCsrf,
    chatLimit,
    validate({ body: aiByoKeyBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.saveByoKey(req.auth.userId, req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/ai/byo-key',
    options.requireAuth,
    requireCsrf,
    chatLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.deleteByoKey(req.auth.userId);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export type { AiProviderGateway, AiService };
