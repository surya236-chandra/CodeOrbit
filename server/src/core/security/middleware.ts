import cors from 'cors';
import helmet from 'helmet';
import type { RequestHandler } from 'express';

export function createHelmetMiddleware(): RequestHandler {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"]
      }
    },
    crossOriginResourcePolicy: { policy: 'same-origin' }
  });
}

/**
 * Strict CORS allow-list (SEC-01 / EC-155):
 * Only CLIENT_ORIGIN receives Access-Control-Allow-Origin.
 * Unlisted browser origins are denied cleanly without throwing 500.
 */
export function createCorsMiddleware(allowedOrigins: readonly string[]): RequestHandler {
  const allowSet = new Set(allowedOrigins);
  return cors({
    origin(origin, callback) {
      if (!origin || allowSet.has(origin)) {
        callback(null, Boolean(origin));
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'X-Request-Id',
      'Idempotency-Key'
    ],
    exposedHeaders: ['X-Request-Id', 'Retry-After']
  });
}
