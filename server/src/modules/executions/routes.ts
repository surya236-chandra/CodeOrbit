import {
  createExecutionBodySchema,
  executionHistoryQuerySchema,
  executionIdParamsSchema
} from '@codeorbit/shared';
import { type RequestHandler, Router } from 'express';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import type { ExecutionsController } from './controller.js';

export interface ExecutionsRouterDeps {
  controller: ExecutionsController;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function createExecutionsRouter(deps: ExecutionsRouterDeps): Router {
  const router = Router();
  const requireCsrf = createCsrfProtection(deps.csrfSecret);

  const readLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'exec-read',
    limit: 120,
    windowSec: 60
  });
  const submitLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'exec-submit',
    limit: 30,
    windowSec: 60
  });

  router.get('/executions/queue', deps.requireAuth, readLimit, deps.controller.queue);
  router.get(
    '/executions',
    deps.requireAuth,
    readLimit,
    validate({ query: executionHistoryQuerySchema }),
    deps.controller.list
  );
  router.post(
    '/executions',
    deps.requireAuth,
    requireCsrf,
    submitLimit,
    validate({ body: createExecutionBodySchema }),
    deps.controller.create
  );
  router.get(
    '/executions/:executionId',
    deps.requireAuth,
    readLimit,
    validate({ params: executionIdParamsSchema }),
    deps.controller.getOne
  );
  router.post(
    '/executions/:executionId/cancel',
    deps.requireAuth,
    requireCsrf,
    submitLimit,
    validate({ params: executionIdParamsSchema }),
    deps.controller.cancel
  );

  return router;
}
