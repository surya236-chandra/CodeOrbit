import type { FeatureFlags } from '@codeorbit/shared';
import { AppError } from '../../core/errors/AppError.js';

export interface ReadinessChecks {
  checkMongo: () => Promise<boolean>;
  checkRedis: () => Promise<boolean>;
}

export interface ReadinessResult {
  status: 'ready';
  dependencies: {
    mongo: 'up';
    redis: 'up';
  };
}

export class HealthService {
  constructor(
    private readonly checks: ReadinessChecks,
    private readonly featureFlags: Readonly<FeatureFlags>
  ) {}

  getLiveness(): { status: 'ok'; uptimeSec: number } {
    return {
      status: 'ok',
      uptimeSec: Math.floor(process.uptime())
    };
  }

  async getReadiness(): Promise<ReadinessResult> {
    const [mongoUp, redisUp] = await Promise.all([
      this.checks.checkMongo(),
      this.checks.checkRedis()
    ]);

    if (!mongoUp || !redisUp) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'One or more required dependencies are unavailable',
        {
          retryAfterSec: 5,
          details: {
            mongo: mongoUp ? 'up' : 'down',
            redis: redisUp ? 'up' : 'down'
          }
        }
      );
    }

    return {
      status: 'ready',
      dependencies: {
        mongo: 'up',
        redis: 'up'
      }
    };
  }

  getFeatureFlags(): Readonly<FeatureFlags> {
    return { ...this.featureFlags };
  }
}
