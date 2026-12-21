import {
  createFileBodySchema,
  fileIdParamsSchema,
  projectIdParamsSchema,
  projectSearchQuerySchema,
  renameFileBodySchema,
  renameFolderBodySchema,
  restoreFileBodySchema,
  updateFileBodySchema
} from '@codeorbit/shared';
import express, { type RequestHandler, Router } from 'express';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import type { FilesController } from './controller.js';

export interface FilesRouterDeps {
  controller: FilesController;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function createFilesRouter(deps: FilesRouterDeps): Router {
  const router = Router();
  const requireCsrf = createCsrfProtection(deps.csrfSecret);

  const readLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'files-read',
    limit: 120,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'files-write',
    limit: 90,
    windowSec: 60
  });

  // File endpoints allow up to 384kb JSON wrapper so 256KB source files pass cleanly while huge payloads hit 413
  const fileBodyParser = express.json({ limit: '384kb' });

  router.get(
    '/projects/:projectId/files',
    deps.requireAuth,
    readLimit,
    validate({ params: projectIdParamsSchema }),
    deps.controller.list
  );
  router.post(
    '/projects/:projectId/files',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    fileBodyParser,
    validate({ params: projectIdParamsSchema, body: createFileBodySchema }),
    deps.controller.create
  );
  router.get(
    '/projects/:projectId/files/:fileId',
    deps.requireAuth,
    readLimit,
    validate({ params: fileIdParamsSchema }),
    deps.controller.getOne
  );
  router.patch(
    '/projects/:projectId/files/:fileId',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    fileBodyParser,
    validate({ params: fileIdParamsSchema, body: updateFileBodySchema }),
    deps.controller.update
  );
  router.post(
    '/projects/:projectId/files/:fileId/rename',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: fileIdParamsSchema, body: renameFileBodySchema }),
    deps.controller.rename
  );
  router.delete(
    '/projects/:projectId/files/:fileId',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: fileIdParamsSchema }),
    deps.controller.remove
  );
  router.get(
    '/projects/:projectId/files/:fileId/revisions',
    deps.requireAuth,
    readLimit,
    validate({ params: fileIdParamsSchema }),
    deps.controller.revisions
  );
  router.post(
    '/projects/:projectId/files/:fileId/restore',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: fileIdParamsSchema, body: restoreFileBodySchema }),
    deps.controller.restore
  );
  router.post(
    '/projects/:projectId/folders/rename',
    deps.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: projectIdParamsSchema, body: renameFolderBodySchema }),
    deps.controller.renameFolder
  );
  router.get(
    '/projects/:projectId/search',
    deps.requireAuth,
    readLimit,
    validate({ params: projectIdParamsSchema, query: projectSearchQuerySchema }),
    deps.controller.search
  );

  return router;
}
