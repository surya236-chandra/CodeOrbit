import type { RequestHandler, Router } from 'express';
import type { AppLimits } from '../../config/limits.js';
import type { RateLimitStore } from '../../core/security/rateLimit.js';
import type { LanguagesService } from '../languages/index.js';
import { ExecutionsController } from './controller.js';
import {
  type ExecutionGuardStore,
  MemoryExecutionGuardStore,
  RedisExecutionGuardStore
} from './executionGuard.js';
import { ExecutionsRepository } from './repository.js';
import { createExecutionsRouter } from './routes.js';
import { HttpRunnerClient, type RunnerClient } from './runnerClient.js';
import { VercelSandboxRunnerClient } from './vercelSandboxClient.js';
import {
  type ExecutionEventEmitter,
  type ExecutionFilesBridge,
  type ExecutionProjectBridge,
  type ExecutionSocketEvent,
  ExecutionsService
} from './service.js';

export interface RegisterExecutionsOptions {
  limits: AppLimits;
  featureExecutionEnabled: boolean;
  languagesService: LanguagesService;
  projectBridge: ExecutionProjectBridge;
  filesBridge: ExecutionFilesBridge;
  runnerClient: RunnerClient;
  guardStore: ExecutionGuardStore;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
  eventEmitter?: ExecutionEventEmitter | null;
}

export function registerExecutionsModule(options: RegisterExecutionsOptions): {
  router: Router;
  service: ExecutionsService;
} {
  const repository = new ExecutionsRepository();
  const service = new ExecutionsService(
    repository,
    options.languagesService,
    options.projectBridge,
    options.filesBridge,
    options.runnerClient,
    options.guardStore,
    options.limits,
    options.featureExecutionEnabled,
    options.eventEmitter ?? null
  );
  const controller = new ExecutionsController(service);
  const router = createExecutionsRouter({
    controller,
    requireAuth: options.requireAuth,
    rateLimitStore: options.rateLimitStore,
    csrfSecret: options.csrfSecret
  });

  return { router, service };
}

export {
  ExecutionsService,
  HttpRunnerClient,
  MemoryExecutionGuardStore,
  RedisExecutionGuardStore,
  VercelSandboxRunnerClient
};
export type { ExecutionEventEmitter, ExecutionGuardStore, ExecutionSocketEvent, RunnerClient };
