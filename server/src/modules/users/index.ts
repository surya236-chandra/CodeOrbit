import {
  requestAccountDeleteBodySchema,
  updateUserProfileBodySchema,
  updateUserSettingsBodySchema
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
import { UsersService, type UsersServiceDeps } from './service.js';

export interface RegisterUsersOptions extends UsersServiceDeps {
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerUsersModule(options: RegisterUsersOptions): {
  router: Router;
  service: UsersService;
} {
  const service = new UsersService(options);
  const router = Router();
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'users-read',
    limit: 60,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'users-write',
    limit: 20,
    windowSec: 60
  });

  router.get(
    '/users/me/profile',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const data = await service.getProfileAndSettings(req.auth.userId);
        sendSuccess(res, data, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/users/me/profile',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: updateUserProfileBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.updateProfile(req.auth.userId, req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/users/me/settings',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: updateUserSettingsBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const settings = await service.updateSettings(req.auth.userId, req.body);
        sendSuccess(res, { settings }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/users/me/export',
    options.requireAuth,
    writeLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const bundle = await service.exportUserData(req.auth.userId, req.ip ?? 'unknown');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="codearena-export-${req.auth.userId.slice(-6)}.json"`
        );
        sendSuccess(res, bundle, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/users/me/delete-request',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: requestAccountDeleteBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const deletion = await service.requestAccountDeletion(
          req.auth.userId,
          req.body,
          req.ip ?? 'unknown'
        );
        sendSuccess(res, { deletion }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export { UsersService };
