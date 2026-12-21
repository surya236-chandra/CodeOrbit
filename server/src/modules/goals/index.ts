import {
  createGoalBodySchema,
  goalIdParamsSchema,
  recordHeartbeatBodySchema,
  updateGoalBodySchema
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
import { GoalsService } from './service.js';

export interface RegisterGoalsOptions {
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerGoalsModule(options: RegisterGoalsOptions): {
  router: Router;
  service: GoalsService;
} {
  const service = new GoalsService();
  const router = Router();
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'goals-read',
    limit: 120,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'goals-write',
    limit: 90,
    windowSec: 60
  });

  router.get(
    '/goals/analytics',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const tz =
          typeof req.query.tz === 'string' && req.query.tz.length > 0 ? req.query.tz : 'UTC';
        const days = Number(req.query.days ?? 90);
        const summary = await service.getAnalytics(
          req.auth.userId,
          tz,
          Number.isFinite(days) ? days : 90
        );
        sendSuccess(res, summary, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/goals',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const tz =
          typeof req.query.tz === 'string' && req.query.tz.length > 0 ? req.query.tz : 'UTC';
        const goals = await service.listGoals(req.auth.userId, tz);
        sendSuccess(res, { goals }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/goals',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: createGoalBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const goal = await service.createGoal(req.auth.userId, req.body);
        sendSuccess(res, { goal }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    '/goals/:goalId',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: goalIdParamsSchema, body: updateGoalBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const goal = await service.updateGoal(req.auth.userId, String(req.params.goalId), req.body);
        sendSuccess(res, { goal }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/activity/heartbeat',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: recordHeartbeatBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.recordHeartbeat(req.auth.userId, req.body);
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export type { GoalsService } from './service.js';
