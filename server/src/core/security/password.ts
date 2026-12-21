import { MAX_PASSWORD_LENGTH } from '@codeorbit/shared';
import bcrypt from 'bcryptjs';
import { AppError } from '../errors/AppError.js';

const BCRYPT_ROUNDS = 12;

// Precomputed dummy bcrypt hash (cost 12) used when user does not exist so login timing stays uniform.
const DUMMY_BCRYPT_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6d5hS3F1mQ9vY1T7xO1n2h9o0K6y8mG';

export function assertPasswordSafeForHashing(plain: string): void {
  if (plain.length === 0 || plain.length > MAX_PASSWORD_LENGTH || plain.includes('\0')) {
    throw new AppError('VALIDATION_FAILED', 'Password fails length or character safety policy');
  }
}

export async function hashPassword(plain: string): Promise<string> {
  assertPasswordSafeForHashing(plain);
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

/**
 * Timing-safe password check: always runs bcrypt.compare even if storedHash is null/undefined
 * to prevent email enumeration via response latency (EC-053 / SEC-03).
 */
export async function verifyPasswordTimingSafe(
  plain: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  assertPasswordSafeForHashing(plain);
  const targetHash = storedHash && storedHash.length > 0 ? storedHash : DUMMY_BCRYPT_HASH;
  const matched = await bcrypt.compare(plain, targetHash);
  return Boolean(storedHash) && matched;
}
