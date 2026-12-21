import type { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../core/http/response.js';
import type { HealthService } from './service.js';

export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  healthz = (_req: Request, res: Response): void => {
    sendSuccess(res, this.healthService.getLiveness(), 200);
  };

  readyz = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const readiness = await this.healthService.getReadiness();
      sendSuccess(res, readiness, 200);
    } catch (err) {
      next(err);
    }
  };

  features = (_req: Request, res: Response): void => {
    sendSuccess(res, this.healthService.getFeatureFlags(), 200);
  };
}
