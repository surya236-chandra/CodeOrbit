import type { RequestHandler, Router } from 'express';
import type { AppLimits } from '../../config/limits.js';
import type { RateLimitStore } from '../../core/security/rateLimit.js';
import type { ExecutionGuardStore, RunnerClient } from '../executions/index.js';
import type { LanguagesService } from '../languages/index.js';
import { PracticeController } from './controller.js';
import { PracticeRepository } from './repository.js';
import { createPracticeRouter } from './routes.js';
import { PracticeService } from './service.js';

export interface RegisterPracticeOptions {
  limits: AppLimits;
  featureExecutionEnabled: boolean;
  languagesService: LanguagesService;
  runnerClient: RunnerClient;
  guardStore: ExecutionGuardStore;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerPracticeModule(options: RegisterPracticeOptions): {
  router: Router;
  service: PracticeService;
} {
  const repository = new PracticeRepository();
  const service = new PracticeService(
    repository,
    options.languagesService,
    options.runnerClient,
    options.guardStore,
    options.limits,
    options.featureExecutionEnabled
  );
  const controller = new PracticeController(service);
  const router = createPracticeRouter({
    controller,
    requireAuth: options.requireAuth,
    rateLimitStore: options.rateLimitStore,
    csrfSecret: options.csrfSecret
  });

  return { router, service };
}

export type { PracticeService } from './service.js';
