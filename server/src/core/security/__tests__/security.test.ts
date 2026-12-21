import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { generateCsrfToken, verifyCsrfToken } from '../csrf.js';
import { hashPassword, verifyPasswordTimingSafe } from '../password.js';
import { type JwtKeyRing, signAccessToken, verifyAccessToken } from '../tokens.js';

describe('Core Auth Security Primitives (Phase 1)', () => {
  it('EC-057 password hashing rejects >128 chars or NUL bytes and verifies valid hashes', async () => {
    await expect(hashPassword('x'.repeat(129))).rejects.toThrow(/safety policy/);
    await expect(hashPassword('valid\0pass')).rejects.toThrow(/safety policy/);

    const hash = await hashPassword('StrongPass!2026');
    expect(await verifyPasswordTimingSafe('StrongPass!2026', hash)).toBe(true);
    expect(await verifyPasswordTimingSafe('WrongPass!2026', hash)).toBe(false);
    expect(await verifyPasswordTimingSafe('StrongPass!2026', null)).toBe(false);
  });

  it('EC-063 JWT verification accepts previous key via kid header during rotation window', () => {
    const oldRing: JwtKeyRing = {
      currentKid: 'k1',
      keys: { k1: 'old-secret-key-at-least-32-characters-long' }
    };
    const rotatedRing: JwtKeyRing = {
      currentKid: 'k2',
      keys: {
        k1: 'old-secret-key-at-least-32-characters-long',
        k2: 'new-secret-key-at-least-32-characters-long'
      }
    };

    const oldToken = signAccessToken({ sub: 'u1', role: 'user', sid: 's1' }, oldRing, 15);
    expect(verifyAccessToken(oldToken, rotatedRing)).toEqual({
      sub: 'u1',
      role: 'user',
      sid: 's1'
    });

    const retiredRing: JwtKeyRing = {
      currentKid: 'k2',
      keys: { k2: 'new-secret-key-at-least-32-characters-long' }
    };
    expect(() => verifyAccessToken(oldToken, retiredRing)).toThrow(/Unknown signing key/);
  });

  it('EC-064 JWT verification tolerates up to 30s server clock skew and rejects 45s future nbf', () => {
    const ring: JwtKeyRing = {
      currentKid: 'v1',
      keys: { v1: 'skew-secret-key-at-least-32-characters-long' }
    };
    const nowSec = Math.floor(Date.now() / 1000);

    const token25sFuture = jwt.sign(
      { sub: 'u1', role: 'user', sid: 's1', nbf: nowSec + 25, exp: nowSec + 900 },
      ring.keys.v1!,
      { algorithm: 'HS256', keyid: 'v1' }
    );
    expect(verifyAccessToken(token25sFuture, ring).sub).toBe('u1');

    const token45sFuture = jwt.sign(
      { sub: 'u1', role: 'user', sid: 's1', nbf: nowSec + 45, exp: nowSec + 900 },
      ring.keys.v1!,
      { algorithm: 'HS256', keyid: 'v1' }
    );
    expect(() => verifyAccessToken(token45sFuture, ring)).toThrow(/Invalid or expired/);
  });

  it('SEC-02 signed CSRF tokens verify cleanly and reject tampered signatures', () => {
    const secret = 'csrf-signing-secret-at-least-32-characters';
    const token = generateCsrfToken(secret);
    expect(verifyCsrfToken(token, secret)).toBe(true);
    expect(verifyCsrfToken(`${token}tamper`, secret)).toBe(false);
    expect(verifyCsrfToken(token, 'different-secret-at-least-32-characters')).toBe(false);
  });
});
