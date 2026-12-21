import type { RequestHandler, Router } from 'express';
import type { AppLimits } from '../../config/limits.js';
import type { RateLimitStore } from '../../core/security/rateLimit.js';
import type { FilesService } from '../files/index.js';
import { ProjectsController } from './controller.js';
import { ProjectsRepository } from './repository.js';
import { createProjectsRouter } from './routes.js';
import { ProjectsService } from './service.js';

export interface RegisterProjectsOptions {
  limits: AppLimits;
  filesService: FilesService;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerProjectsModule(options: RegisterProjectsOptions): {
  router: Router;
  service: ProjectsService;
} {
  const repository = new ProjectsRepository();
  const service = new ProjectsService(repository, options.filesService, options.limits);
  options.filesService.setProjectBridge(service);

  const controller = new ProjectsController(service);
  const router = createProjectsRouter({
    controller,
    requireAuth: options.requireAuth,
    rateLimitStore: options.rateLimitStore,
    csrfSecret: options.csrfSecret
  });

  return { router, service };
}

export type { ProjectsService } from './service.js';
