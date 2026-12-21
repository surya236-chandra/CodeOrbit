import {
  adminAuditLogsQuerySchema,
  adminLanguageIdParamsSchema,
  adminListUsersQuerySchema,
  adminModerateExtensionBodySchema,
  adminSuspendUserBodySchema,
  adminToggleLanguageBodySchema,
  adminUpdateUserRoleBodySchema,
  adminUserIdParamsSchema,
  extensionSlugParamsSchema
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
import { requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AdminService, type AdminServiceDeps, type ForceDisconnectUserFn } from './service.js';

export interface RegisterAdminOptions extends AdminServiceDeps {
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerAdminModule(options: RegisterAdminOptions): {
  router: Router;
  service: AdminService;
} {
  const service = new AdminService(options);
  const router = Router();
  const requireAdmin = requireRole('admin');
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const adminLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'admin-api',
    limit: 60,
    windowSec: 60
  });

  // All /admin routes strictly require authenticated admin role (TC-SEC-P8-01).
  // There is intentionally NO HTTP route to create or self-promote an admin (CLI seed only).
  router.get(
    '/admin/users',
    options.requireAuth,
    requireAdmin,
    adminLimit,
    validate({ query: adminListUsersQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await service.listUsers(req.query as never);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/users/:userId/suspend',
    options.requireAuth,
    requireAdmin,
    requireCsrf,
    adminLimit,
    validate({ params: adminUserIdParamsSchema, body: adminSuspendUserBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.suspendUser(
          req.auth.userId,
          String(req.params.userId),
          req.body.reason,
          req.ip ?? 'unknown'
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/users/:userId/restore',
    options.requireAuth,
    requireAdmin,
    requireCsrf,
    adminLimit,
    validate({ params: adminUserIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const user = await service.restoreUser(
          req.auth.userId,
          String(req.params.userId),
          req.ip ?? 'unknown'
        );
        sendSuccess(res, { user }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/admin/users/:userId/role',
    options.requireAuth,
    requireAdmin,
    requireCsrf,
    adminLimit,
    validate({ params: adminUserIdParamsSchema, body: adminUpdateUserRoleBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const user = await service.updateUserRole(
          req.auth.userId,
          String(req.params.userId),
          req.body.role,
          req.ip ?? 'unknown'
        );
        sendSuccess(res, { user }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/admin/languages/:languageId',
    options.requireAuth,
    requireAdmin,
    requireCsrf,
    adminLimit,
    validate({ params: adminLanguageIdParamsSchema, body: adminToggleLanguageBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const language = await service.toggleLanguage(
          req.auth.userId,
          req.params.languageId as never,
          req.body.enabled,
          req.ip ?? 'unknown'
        );
        sendSuccess(res, { language }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/admin/extensions/:slug/moderate',
    options.requireAuth,
    requireAdmin,
    requireCsrf,
    adminLimit,
    validate({ params: extensionSlugParamsSchema, body: adminModerateExtensionBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.moderateExtension(
          req.auth.userId,
          String(req.params.slug),
          req.body.reason,
          req.ip ?? 'unknown'
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/admin/queue',
    options.requireAuth,
    requireAdmin,
    adminLimit,
    async (_req: Request, res: Response, next: NextFunction) => {
      try {
        const overview = await service.getQueueOverview();
        sendSuccess(res, overview, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/admin/audit-logs',
    options.requireAuth,
    requireAdmin,
    adminLimit,
    validate({ query: adminAuditLogsQuerySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const result = await service.listAuditLogs(req.query as never);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export { AdminService };
export type { ForceDisconnectUserFn };
