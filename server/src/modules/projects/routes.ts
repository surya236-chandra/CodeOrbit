import {
  createProjectBodySchema,
  projectIdParamsSchema,
  updateProjectBodySchema
} from '@codeorbit/shared';
import express, { type RequestHandler, Router } from 'express';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import type { ProjectsController } from './controller.js';

export interface ProjectsRouterDeps {
  controller: ProjectsController;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function createProjectsRouter(deps: ProjectsRouterDeps): Router {
  const router = Router();
  const requireCsrf = createCsrfProtection(deps.csrfSecret);

  const readLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'projects-read',
    limit: 120,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'projects-write',
    limit: 60,
    windowSec: 60
  });

  const zipRawParser = express.raw({
    type: ['application/zip', 'application/octet-stream'],
    limit: '5mb'
  });

  router.get('/templates', readLimit, deps.controller.templates);

  router.get('/projects', deps.requireAuth, readLimit, deps.controller.list);
  router.post(
    '/projects',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: createProjectBodySchema }),
    deps.controller.create
  );
  router.get(
    '/projects/:projectId',
    deps.requireAuth,
    readLimit,
    validate({ params: projectIdParamsSchema }),
    deps.controller.getOne
  );
  router.patch(
    '/projects/:projectId',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: projectIdParamsSchema, body: updateProjectBodySchema }),
    deps.controller.update
  );
  router.delete(
    '/projects/:projectId',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: projectIdParamsSchema }),
    deps.controller.remove
  );
  router.post(
    '/projects/:projectId/duplicate',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: projectIdParamsSchema }),
    deps.controller.duplicate
  );
  router.post(
    '/projects/:projectId/archive',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: projectIdParamsSchema }),
    deps.controller.archive
  );
  router.get(
    '/projects/:projectId/export',
    deps.requireAuth,
    readLimit,
    validate({ params: projectIdParamsSchema }),
    deps.controller.exportZip
  );
  router.post(
    '/projects/:projectId/import',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    zipRawParser,
    validate({ params: projectIdParamsSchema }),
    deps.controller.importZip
  );

  return router;
}
