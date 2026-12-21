import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError.js';

export const CSRF_COOKIE_NAME = 'codeorbit_csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

function signNonce(nonce: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(nonce, 'utf8').digest('base64url');
}

export function generateCsrfToken(secret: string): string {
  const nonce = crypto.randomBytes(24).toString('base64url');
  const sig = signNonce(nonce, secret);
  return `${nonce}.${sig}`;
}

export function verifyCsrfToken(token: string, secret: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [nonce, providedSig] = parts;
  if (!nonce || !providedSig) return false;

  const expectedSig = signNonce(nonce, secret);
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function setCsrfCookie(
  res: Response,
  token: string,
  options: { secure: boolean; domain?: string; sameSite?: 'lax' | 'none' | 'strict' }
): void {
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false, // readable by SPA to echo in X-CSRF-Token header (double-submit pattern)
    secure: options.secure,
    sameSite: options.sameSite ?? 'lax',
    path: '/',
    ...(options.domain && options.domain !== 'localhost' ? { domain: options.domain } : {})
  });
}

/**
 * Enforces signed double-submit CSRF validation on state-changing routes (SEC-02).
 */
export function createCsrfProtection(secret: string) {
  return function requireCsrf(req: Request, _res: Response, next: NextFunction): void {
    const cookieToken =
      typeof req.cookies?.[CSRF_COOKIE_NAME] === 'string' ? req.cookies[CSRF_COOKIE_NAME] : '';
    const headerToken = req.header(CSRF_HEADER_NAME) ?? '';

    if (!cookieToken || !headerToken) {
      next(new AppError('FORBIDDEN', 'Missing CSRF token'));
      return;
    }

    const a = Buffer.from(cookieToken, 'utf8');
    const b = Buffer.from(headerToken, 'utf8');
    if (
      a.length !== b.length ||
      !crypto.timingSafeEqual(a, b) ||
      !verifyCsrfToken(cookieToken, secret)
    ) {
      next(new AppError('FORBIDDEN', 'Invalid CSRF token'));
      return;
    }

    next();
  };
}
