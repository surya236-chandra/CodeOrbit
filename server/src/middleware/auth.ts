import type { Role } from '@codeorbit/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../core/errors/AppError.js';
import { type JwtKeyRing, verifyAccessToken } from '../core/security/tokens.js';

export const ACCESS_COOKIE_NAME = 'codeorbit_access';
export const REFRESH_COOKIE_NAME = 'codeorbit_refresh';

export interface AuthenticatedContext {
  userId: string;
  role: Role;
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthenticatedContext;
  }
}

export interface AuthStatusChecker {
  getUserStatus(userId: string): Promise<'active' | 'suspended' | 'deleted' | null>;
  isSessionActive(sessionId: string): Promise<boolean>;
}

export function createRequireAuth(keyRing: JwtKeyRing, statusChecker: AuthStatusChecker) {
  return async function requireAuth(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const cookieToken =
        typeof req.cookies?.[ACCESS_COOKIE_NAME] === 'string'
          ? req.cookies[ACCESS_COOKIE_NAME]
          : '';
      const authHeader = req.header('authorization');
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const rawToken = cookieToken || bearerToken;

      if (!rawToken) {
        next(new AppError('UNAUTHENTICATED'));
        return;
      }

      const payload = verifyAccessToken(rawToken, keyRing);

      const [userStatus, sessionActive] = await Promise.all([
        statusChecker.getUserStatus(payload.sub),
        statusChecker.isSessionActive(payload.sid)
      ]);

      if (userStatus === 'suspended') {
        next(new AppError('ACCOUNT_SUSPENDED'));
        return;
      }
      if (userStatus !== 'active' || !sessionActive) {
        next(new AppError('UNAUTHENTICATED', 'Session is no longer active'));
        return;
      }

      req.auth = {
        userId: payload.sub,
        role: payload.role,
        sessionId: payload.sid
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...allowedRoles: Role[]) {
  const allowed = new Set<Role>(allowedRoles);
  return function requireRoleMiddleware(req: Request, _res: Response, next: NextFunction): void {
    if (!req.auth) {
      next(new AppError('UNAUTHENTICATED'));
      return;
    }
    if (!allowed.has(req.auth.role)) {
      next(new AppError('FORBIDDEN'));
      return;
    }
    next();
  };
}
