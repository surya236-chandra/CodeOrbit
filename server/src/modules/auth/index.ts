import type { RequestHandler, Router } from 'express';
import type { AppEnv } from '../../config/env.js';
import type { Mailer } from '../../core/mail/mailer.js';
import type { RateLimitStore } from '../../core/security/rateLimit.js';
import type { JwtKeyRing } from '../../core/security/tokens.js';
import { type AuthStatusChecker, createRequireAuth } from '../../middleware/auth.js';
import { AuthController } from './controller.js';
import { AuthRepository } from './repository.js';
import { createAuthRouter } from './routes.js';
import { AuthService } from './service.js';

export interface RegisterAuthOptions {
  env: AppEnv;
  mailer: Mailer;
  rateLimitStore: RateLimitStore;
  keyRing?: JwtKeyRing;
  refreshGraceMs?: number;
  loginRateLimitMax?: number;
}

export function registerAuthModule(options: RegisterAuthOptions): {
  router: Router;
  requireAuth: RequestHandler;
  service: AuthService;
  repository: AuthRepository;
  keyRing: JwtKeyRing;
  authStatusChecker: AuthStatusChecker;
} {
  const keyRing: JwtKeyRing = options.keyRing ?? {
    currentKid: 'v1',
    keys: { v1: options.env.JWT_ACCESS_SECRET }
  };

  const repository = new AuthRepository();
  const service = new AuthService(
    repository,
    options.mailer,
    options.env,
    keyRing,
    options.refreshGraceMs
  );
  const controller = new AuthController(service, options.env);
  const authStatusChecker: AuthStatusChecker = {
    getUserStatus: (userId) => repository.getUserStatus(userId),
    isSessionActive: (sessionId) => repository.isSessionActive(sessionId)
  };
  const requireAuth = createRequireAuth(keyRing, authStatusChecker);

  const router = createAuthRouter({
    controller,
    requireAuth,
    rateLimitStore: options.rateLimitStore,
    csrfSecret: options.env.CSRF_SECRET,
    loginRateLimitMax: options.loginRateLimitMax
  });

  return { router, requireAuth, service, repository, keyRing, authStatusChecker };
}

export { AuthRepository };
export type { UserDoc, UserStatus } from './model.js';
