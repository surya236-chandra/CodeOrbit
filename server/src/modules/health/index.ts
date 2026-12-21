import type { FeatureFlags } from '@codeorbit/shared';
import type { Router } from 'express';
import { HealthController } from './controller.js';
import { createHealthRouter } from './routes.js';
import { HealthService, type ReadinessChecks } from './service.js';

export function registerHealthModule(
  checks: ReadinessChecks,
  featureFlags: Readonly<FeatureFlags>
): { router: Router; service: HealthService } {
  const service = new HealthService(checks, featureFlags);
  const controller = new HealthController(service);
  const router = createHealthRouter(controller);
  return { router, service };
}

export type { ReadinessChecks, ReadinessResult } from './service.js';
