import { describe, expect, it } from 'vitest';
import {
  MAX_PASSWORD_LENGTH,
  hasMixedScriptHomoglyph,
  isDisposableEmailDomain,
  normalizeEmail,
  passwordSchema,
  registerBodySchema
} from '../../index.js';

describe('Email Normalization, Homoglyphs & Password Policy (Phase 1)', () => {
  it('EC-054 email normalizer trims, lowercases, canonicalizes plus-tags, and rejects mixed-script homoglyphs', () => {
    expect(normalizeEmail('  Surya+CodeOrbit@Example.COM  ')).toEqual({
      email: 'surya+codeorbit@example.com',
      emailCanonical: 'surya@example.com'
    });

    // Latin 'a' mixed with Cyrillic 'а' (\u0430)
    const spoofed = 'sury\u0430@example.com';
    expect(hasMixedScriptHomoglyph(spoofed)).toBe(true);
    expect(
      registerBodySchema.safeParse({
        name: 'Surya',
        email: spoofed,
        password: 'ValidPassword123!'
      }).success
    ).toBe(false);
  });

  it('EC-055 disposable email domains are rejected during registration', () => {
    expect(isDisposableEmailDomain('throwaway@mailinator.com')).toBe(true);
    expect(isDisposableEmailDomain('surya@gmail.com')).toBe(false);

    const parsed = registerBodySchema.safeParse({
      name: 'Surya',
      email: 'test@mailinator.com',
      password: 'ValidPassword123!'
    });
    expect(parsed.success).toBe(false);
  });

  it('EC-057 password > 128 chars or containing NUL byte is rejected before hashing', () => {
    const tooLong = 'a'.repeat(MAX_PASSWORD_LENGTH + 1);
    const withNull = 'ValidPass123!\0extra';

    expect(passwordSchema.safeParse(tooLong).success).toBe(false);
    expect(passwordSchema.safeParse(withNull).success).toBe(false);
    expect(passwordSchema.safeParse('a'.repeat(MAX_PASSWORD_LENGTH)).success).toBe(true);
  });
});
