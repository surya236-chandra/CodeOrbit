import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';

const FORBIDDEN_PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function hasDisallowedMongoKey(value: unknown, depth = 0): boolean {
  if (depth > 20 || value === null || typeof value !== 'object') {
    return false;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasDisallowedMongoKey(item, depth + 1));
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key.startsWith('$') || key.includes('.') || FORBIDDEN_PROTOTYPE_KEYS.has(key)) {
      return true;
    }
    if (hasDisallowedMongoKey(record[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Rejects NoSQL operator injection keys (`$` prefix, `.` dotted paths) and prototype pollution keys
 * in request body, query, and params (SEC-05).
 */
export function noSqlSanitizeMiddleware(req: Request, _res: Response, next: NextFunction): void {
  if (
    hasDisallowedMongoKey(req.body) ||
    hasDisallowedMongoKey(req.query) ||
    hasDisallowedMongoKey(req.params)
  ) {
    next(
      new AppError('VALIDATION_FAILED', 'Disallowed characters in request keys', {
        details: [
          { path: 'request', message: 'Keys starting with $ or containing . are forbidden' }
        ]
      })
    );
    return;
  }
  next();
}
