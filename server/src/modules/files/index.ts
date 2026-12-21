import type { RequestHandler, Router } from 'express';
import type { AppLimits } from '../../config/limits.js';
import type { RateLimitStore } from '../../core/security/rateLimit.js';
import { FilesController } from './controller.js';
import { FilesRepository } from './repository.js';
import { createFilesRouter } from './routes.js';
import { FilesService } from './service.js';

export interface RegisterFilesOptions {
  limits: AppLimits;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerFilesModule(options: RegisterFilesOptions): {
  router: Router;
  service: FilesService;
} {
  const repository = new FilesRepository();
  const service = new FilesService(repository, options.limits);
  const controller = new FilesController(service);
  const router = createFilesRouter({
    controller,
    requireAuth: options.requireAuth,
    rateLimitStore: options.rateLimitStore,
    csrfSecret: options.csrfSecret
  });

  return { router, service };
}

export type { FilesService, ProjectOwnershipBridge } from './service.js';
