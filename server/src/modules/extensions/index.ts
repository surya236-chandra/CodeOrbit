import {
  checkExtensionCapabilityBodySchema,
  extensionSlugParamsSchema,
  installExtensionBodySchema
} from '@codeorbit/shared';
import {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  Router
} from 'express';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { ExtensionsService } from './service.js';

export interface RegisterExtensionsOptions {
  featureExtensionsEnabled: boolean;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerExtensionsModule(options: RegisterExtensionsOptions): {
  router: Router;
  service: ExtensionsService;
} {
  const service = new ExtensionsService(options.featureExtensionsEnabled);
  const router = Router();
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'ext-read',
    limit: 120,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'ext-write',
    limit: 40,
    windowSec: 60
  });

  router.get(
    '/extensions',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.listCatalog(req.auth.userId);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/extensions/installed',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.listInstalled(req.auth.userId);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/extensions',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const extension = await service.publishExtension(req.auth.userId, req.body);
        sendSuccess(res, { extension }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.put(
    '/extensions/:slug',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: extensionSlugParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.updateExtension(
          req.auth.userId,
          String(req.params.slug),
          req.body
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/extensions/:slug/install',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: extensionSlugParamsSchema, body: installExtensionBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.installExtension(
          req.auth.userId,
          String(req.params.slug),
          req.body.priority
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/extensions/:slug/reconsent',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: extensionSlugParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const extension = await service.reconsentExtension(
          req.auth.userId,
          String(req.params.slug)
        );
        sendSuccess(res, { extension }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/extensions/:slug/install',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: extensionSlugParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.uninstallExtension(req.auth.userId, String(req.params.slug));
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/extensions/:slug/check-capability',
    options.requireAuth,
    requireCsrf,
    readLimit,
    validate({ params: extensionSlugParamsSchema, body: checkExtensionCapabilityBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.assertCapability(
          req.auth.userId,
          String(req.params.slug),
          req.body.capability
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export type { ExtensionsService } from './service.js';
