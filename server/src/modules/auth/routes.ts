import {
  forgotPasswordBodySchema,
  loginBodySchema,
  logoutBodySchema,
  registerBodySchema,
  resendVerificationBodySchema,
  resetPasswordBodySchema,
  revokeSessionBodySchema,
  sessionIdParamsSchema,
  verifyEmailBodySchema
} from '@codeorbit/shared';
import { type Request, type RequestHandler, Router } from 'express';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import type { AuthController } from './controller.js';

export interface AuthRouterDeps {
  controller: AuthController;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
  loginRateLimitMax?: number;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();
  const requireCsrf = createCsrfProtection(deps.csrfSecret);

  const authStrictLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'auth-general',
    limit: 20,
    windowSec: 60
  });

  // EC-058: Per-(IP + email) brute-force login throttle
  const loginLimit = createRateLimiter({
    store: deps.rateLimitStore,
    prefix: 'auth-login',
    limit: deps.loginRateLimitMax ?? 5,
    windowSec: 900,
    keyFn: (req: Request) => {
      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : 'unknown';
      return `${req.ip ?? 'unknown'}:${email}`;
    }
  });

  // Public bootstrap CSRF token
  router.get('/csrf', deps.controller.csrf);

  // Public auth flows (rate-limited, fail-closed, strict Zod)
  router.post(
    '/register',
    authStrictLimit,
    validate({ body: registerBodySchema }),
    deps.controller.register
  );
  router.post(
    '/verify-email',
    authStrictLimit,
    validate({ body: verifyEmailBodySchema }),
    deps.controller.verifyEmail
  );
  router.post(
    '/resend-verification',
    authStrictLimit,
    validate({ body: resendVerificationBodySchema }),
    deps.controller.resendVerification
  );
  router.post('/login', loginLimit, validate({ body: loginBodySchema }), deps.controller.login);
  router.post(
    '/forgot-password',
    authStrictLimit,
    validate({ body: forgotPasswordBodySchema }),
    deps.controller.forgotPassword
  );
  router.post(
    '/reset-password',
    authStrictLimit,
    validate({ body: resetPasswordBodySchema }),
    deps.controller.resetPassword
  );

  // Cookie-authenticated state-changing endpoints require double-submit CSRF (SEC-02)
  router.post('/refresh', authStrictLimit, requireCsrf, deps.controller.refresh);
  router.post(
    '/logout',
    deps.requireAuth,
    requireCsrf,
    validate({ body: logoutBodySchema }),
    deps.controller.logout
  );

  // Authenticated reads & session management
  router.get('/me', deps.requireAuth, deps.controller.me);
  router.get('/sessions', deps.requireAuth, deps.controller.listSessions);
  router.delete(
    '/sessions/:sessionId',
    deps.requireAuth,
    requireCsrf,
    validate({ params: sessionIdParamsSchema, body: revokeSessionBodySchema }),
    deps.controller.revokeSession
  );

  return router;
}
