import {
  createTerminalSessionBodySchema,
  openTerminalShellBodySchema,
  terminalSessionIdParamsSchema
} from '@codeorbit/shared';
import {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  Router
} from 'express';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { type TerminalProjectBridge, TerminalService } from './service.js';

export interface RegisterTerminalOptions {
  limits: AppLimits;
  featureTerminalEnabled: boolean;
  projectBridge: TerminalProjectBridge;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerTerminalModule(options: RegisterTerminalOptions): {
  router: Router;
  service: TerminalService;
} {
  const service = new TerminalService(
    options.projectBridge,
    options.limits,
    options.featureTerminalEnabled
  );
  const router = Router();
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'term-read',
    limit: 60,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'term-write',
    limit: 30,
    windowSec: 60
  });

  router.get(
    '/terminal/sessions',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const sessions = await service.listSessions(req.auth.userId);
        sendSuccess(res, { sessions }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: createTerminalSessionBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const session = await service.createSession(req.auth.userId, req.body.projectId);
        sendSuccess(res, { session }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/shells',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema, body: openTerminalShellBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const session = await service.openShell(req.auth.userId, String(req.params.sessionId));
        sendSuccess(res, { session }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/reattach',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const session = await service.reattachSession(
          req.auth.userId,
          String(req.params.sessionId)
        );
        sendSuccess(res, { session }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/terminal/sessions/:sessionId',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.terminateSession(
          req.auth.userId,
          String(req.params.sessionId)
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export type { TerminalService } from './service.js';
