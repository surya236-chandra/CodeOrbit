import type { Redis } from 'ioredis';
import { AppError } from '../../core/errors/AppError.js';

export interface DailyQuotaCheck {
  allowed: boolean;
  count: number;
  limit: number;
}

export interface ExecutionGuardStore {
  acquireConcurrencySlot(userId: string, maxConcurrent: number, ttlSec: number): Promise<boolean>;
  releaseConcurrencySlot(userId: string): Promise<void>;
  consumeDailyQuota(userId: string, dailyLimit: number): Promise<DailyQuotaCheck>;
}

function getUtcDayKey(now = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

function secondsUntilNextUtcMidnight(now = new Date()): number {
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(60, Math.ceil((tomorrow - now.getTime()) / 1000));
}

/**
 * In-memory execution concurrency & quota guard for unit/integration tests.
 * Supports simulating Redis unavailability to verify fail-closed 503 behavior (EC-019).
 */
export class MemoryExecutionGuardStore implements ExecutionGuardStore {
  private readonly activeCounts = new Map<string, number>();
  private readonly dailyCounts = new Map<string, number>();
  private unavailable = false;

  setUnavailable(flag: boolean): void {
    this.unavailable = flag;
  }

  clear(): void {
    this.activeCounts.clear();
    this.dailyCounts.clear();
  }

  private assertAvailable(): void {
    if (this.unavailable) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Execution concurrency guard is temporarily unavailable'
      );
    }
  }

  async acquireConcurrencySlot(userId: string, maxConcurrent: number): Promise<boolean> {
    this.assertAvailable();
    const current = this.activeCounts.get(userId) ?? 0;
    if (current >= maxConcurrent) {
      return false;
    }
    this.activeCounts.set(userId, current + 1);
    return true;
  }

  async releaseConcurrencySlot(userId: string): Promise<void> {
    if (this.unavailable) return;
    const current = this.activeCounts.get(userId) ?? 0;
    if (current <= 1) {
      this.activeCounts.delete(userId);
    } else {
      this.activeCounts.set(userId, current - 1);
    }
  }

  async consumeDailyQuota(userId: string, dailyLimit: number): Promise<DailyQuotaCheck> {
    this.assertAvailable();
    const key = `${userId}:${getUtcDayKey()}`;
    const current = this.dailyCounts.get(key) ?? 0;
    if (current >= dailyLimit) {
      return { allowed: false, count: current, limit: dailyLimit };
    }
    const next = current + 1;
    this.dailyCounts.set(key, next);
    return { allowed: true, count: next, limit: dailyLimit };
  }
}

const ACQUIRE_SLOT_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local maxConcurrent = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
if current >= maxConcurrent then
  return 0
end
local updated = redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ttl)
return updated
`;

const RELEASE_SLOT_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current <= 1 then
  redis.call('DEL', KEYS[1])
  return 0
end
return redis.call('DECR', KEYS[1])
`;

const CONSUME_QUOTA_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local limit = tonumber(ARGV[1])
local ttl = tonumber(ARGV[2])
if current >= limit then
  return {0, current}
end
local updated = redis.call('INCR', KEYS[1])
if updated == 1 then
  redis.call('EXPIRE', KEYS[1], ttl)
end
return {1, updated}
`;

/**
 * Redis-backed execution concurrency & daily quota guard.
 * Strictly fails CLOSED with 503 SERVICE_UNAVAILABLE when Redis is unreachable (EC-019).
 */
export class RedisExecutionGuardStore implements ExecutionGuardStore {
  constructor(private readonly redis: Redis) {}

  async acquireConcurrencySlot(
    userId: string,
    maxConcurrent: number,
    ttlSec: number
  ): Promise<boolean> {
    if (this.redis.status !== 'ready') {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Execution concurrency guard is temporarily unavailable'
      );
    }
    try {
      const key = `exec:conc:${userId}`;
      const res = Number(
        await this.redis.eval(ACQUIRE_SLOT_LUA, 1, key, String(maxConcurrent), String(ttlSec))
      );
      return res > 0;
    } catch {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Execution concurrency guard is temporarily unavailable'
      );
    }
  }

  async releaseConcurrencySlot(userId: string): Promise<void> {
    if (this.redis.status !== 'ready') return;
    try {
      const key = `exec:conc:${userId}`;
      await this.redis.eval(RELEASE_SLOT_LUA, 1, key);
    } catch {
      // TTL on exec:conc:<userId> guarantees eventual lock release if Redis drops mid-run.
      return;
    }
  }

  async consumeDailyQuota(userId: string, dailyLimit: number): Promise<DailyQuotaCheck> {
    if (this.redis.status !== 'ready') {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Execution quota service is temporarily unavailable'
      );
    }
    try {
      const key = `exec:daily:${userId}:${getUtcDayKey()}`;
      const ttl = secondsUntilNextUtcMidnight();
      const raw = (await this.redis.eval(
        CONSUME_QUOTA_LUA,
        1,
        key,
        String(dailyLimit),
        String(ttl)
      )) as [number, number];
      return {
        allowed: Number(raw[0]) === 1,
        count: Number(raw[1]),
        limit: dailyLimit
      };
    } catch {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Execution quota service is temporarily unavailable'
      );
    }
  }
}
