import {
  createSubmissionBodySchema,
  problemListQuerySchema,
  problemSlugParamsSchema,
  runPracticeSampleBodySchema,
  submissionHistoryQuerySchema,
  submissionIdParamsSchema
} from '@codeorbit/shared';
import { type RequestHandler, Router } from 'express';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import type { PracticeController } from './controller.js';

export interface PracticeRouterDeps {
  controller: PracticeController;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function createPracticeRouter(deps: PracticeRouterDeps): Router {
  const router = Router();
  const requireCsrf = createCsrfProtection(deps.csrfSecret);

  const readLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'practice-read',
    limit: 120,
    windowSec: 60
  });
  const judgeLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'practice-judge',
    limit: 30,
    windowSec: 60
  });

  router.get('/practice/dashboard', deps.requireAuth, readLimit, deps.controller.dashboard);
  router.get(
    '/practice/problems',
    deps.requireAuth,
    readLimit,
    validate({ query: problemListQuerySchema }),
    deps.controller.listProblems
  );
  router.get(
    '/practice/problems/:slug',
    deps.requireAuth,
    readLimit,
    validate({ params: problemSlugParamsSchema }),
    deps.controller.getProblem
  );
  router.post(
    '/practice/problems/:slug/run',
    deps.requireAuth,
    requireCsrf,
    judgeLimit,
    validate({ params: problemSlugParamsSchema, body: runPracticeSampleBodySchema }),
    deps.controller.runSample
  );
  router.post(
    '/practice/problems/:slug/submissions',
    deps.requireAuth,
    requireCsrf,
    judgeLimit,
    validate({ params: problemSlugParamsSchema, body: createSubmissionBodySchema }),
    deps.controller.submit
  );
  router.get(
    '/practice/submissions',
    deps.requireAuth,
    readLimit,
    validate({ query: submissionHistoryQuerySchema }),
    deps.controller.listSubmissions
  );
  router.get(
    '/practice/submissions/:submissionId',
    deps.requireAuth,
    readLimit,
    validate({ params: submissionIdParamsSchema }),
    deps.controller.getSubmission
  );

  return router;
}
