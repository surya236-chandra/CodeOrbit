import crypto from 'node:crypto';
import type { Role } from '@codeorbit/shared';
import jwt, { type JwtHeader } from 'jsonwebtoken';
import { AppError } from '../errors/AppError.js';

export const DEFAULT_CLOCK_TOLERANCE_SEC = 30; // EC-064

export interface AccessTokenPayload {
  sub: string;
  role: Role;
  sid: string;
}

export interface JwtKeyRing {
  currentKid: string;
  keys: Record<string, string>;
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function signAccessToken(
  payload: AccessTokenPayload,
  keyRing: JwtKeyRing,
  ttlMinutes: number
): string {
  const secret = keyRing.keys[keyRing.currentKid];
  if (!secret) {
    throw new AppError('INTERNAL_ERROR', 'Active JWT signing key is missing');
  }
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: ttlMinutes * 60,
    keyid: keyRing.currentKid
  });
}

/**
 * Verifies an access JWT supporting `kid` key rotation (EC-063) and 30s clock skew (EC-064).
 */
export function verifyAccessToken(
  token: string,
  keyRing: JwtKeyRing,
  clockToleranceSec = DEFAULT_CLOCK_TOLERANCE_SEC
): AccessTokenPayload {
  try {
    const decodedComplete = jwt.decode(token, { complete: true });
    if (!decodedComplete || typeof decodedComplete === 'string') {
      throw new AppError('UNAUTHENTICATED', 'Invalid access token');
    }
    const header = decodedComplete.header as JwtHeader;
    const kid = header.kid ?? keyRing.currentKid;
    const secret = keyRing.keys[kid];
    if (!secret) {
      throw new AppError('UNAUTHENTICATED', 'Unknown signing key');
    }

    const verified = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      clockTolerance: clockToleranceSec
    });

    if (
      typeof verified !== 'object' ||
      verified === null ||
      typeof verified.sub !== 'string' ||
      typeof (verified as Record<string, unknown>).role !== 'string' ||
      typeof (verified as Record<string, unknown>).sid !== 'string'
    ) {
      throw new AppError('UNAUTHENTICATED', 'Malformed token claims');
    }

    return {
      sub: verified.sub,
      role: (verified as Record<string, unknown>).role as Role,
      sid: (verified as Record<string, unknown>).sid as string
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError('UNAUTHENTICATED', 'Invalid or expired access token');
  }
}
