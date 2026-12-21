import { Router } from 'express';
import type { HealthController } from './controller.js';

export function createHealthRouter(controller: HealthController): Router {
  const router = Router();

  // Route metadata: public read probes + feature flag surface (no auth required)
  router.get('/healthz', controller.healthz);
  router.get('/readyz', controller.readyz);
  router.get('/config/features', controller.features);

  return router;
}
