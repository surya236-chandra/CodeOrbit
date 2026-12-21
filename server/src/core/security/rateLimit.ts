import type { NextFunction, Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { AppError } from '../errors/AppError.js';

export interface RateLimitResult {
  count: number;
  ttlSec: number;
}

export interface RateLimitStore {
  increment(key: string, windowSec: number): Promise<RateLimitResult>;
}

/**
 * Redis-backed rate limit store. Throws when Redis is unreachable so the limiter fails CLOSED (EC-019).
 */
export class RedisRateLimitStore implements RateLimitStore {
  constructor(private readonly redis: Redis) {}

  async increment(key: string, windowSec: number): Promise<RateLimitResult> {
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, windowSec);
      return { count, ttlSec: windowSec };
    }
    const ttl = await this.redis.ttl(key);
    return { count, ttlSec: ttl > 0 ? ttl : windowSec };
  }
}

/**
 * In-memory rate limit store for unit/integration tests with injectable outage simulation (EC-019).
 */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, { count: number; expiresAt: number }>();
  private unavailable = false;

  setUnavailable(isDown: boolean): void {
    this.unavailable = isDown;
  }

  clear(): void {
    this.buckets.clear();
  }

  async increment(key: string, windowSec: number): Promise<RateLimitResult> {
    if (this.unavailable) {
      throw new Error('Rate limit store unavailable');
    }
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.buckets.set(key, { count: 1, expiresAt: now + windowSec * 1000 });
      return { count: 1, ttlSec: windowSec };
    }
    existing.count += 1;
    const ttlSec = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
    return { count: existing.count, ttlSec };
  }
}

export interface RateLimiterOptions {
  store: RateLimitStore;
  prefix: string;
  limit: number;
  windowSec: number;
  keyFn?: (req: Request) => string;
}

/**
 * Fail-closed rate limiter middleware (SEC-07 / EC-019 / EC-058).
 * If the backing store fails, responds 503 SERVICE_UNAVAILABLE instead of allowing requests through.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  return async function rateLimitMiddleware(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const rawKey = options.keyFn ? options.keyFn(req) : (req.ip ?? 'unknown');
    const fullKey = `rl:${options.prefix}:${rawKey}`;

    try {
      const { count, ttlSec } = await options.store.increment(fullKey, options.windowSec);
      res.setHeader('X-RateLimit-Limit', String(options.limit));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, options.limit - count)));

      if (count > options.limit) {
        next(
          new AppError('RATE_LIMITED', 'Too many attempts, please try again later', {
            retryAfterSec: ttlSec
          })
        );
        return;
      }
      next();
    } catch {
      next(
        new AppError('SERVICE_UNAVAILABLE', 'Security rate-limit store unavailable', {
          retryAfterSec: 5
        })
      );
    }
  };
}
