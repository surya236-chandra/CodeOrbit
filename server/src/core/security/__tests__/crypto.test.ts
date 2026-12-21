import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { EnvelopeCrypto, buildCryptoKeyRing } from '../crypto.js';

describe('AES-256-GCM EnvelopeCrypto with Key Versioning & Rotation', () => {
  const keyV1 = crypto.randomBytes(32).toString('hex');
  const keyV2 = crypto.randomBytes(32).toString('hex');

  it('encrypts with unique IVs, decrypts cleanly, rejects tampered ciphertext, and rotates across key versions', () => {
    const boxV1 = new EnvelopeCrypto(buildCryptoKeyRing('v1', keyV1));
    const enc1 = boxV1.encrypt('gho_top_secret_oauth_token');
    const enc2 = boxV1.encrypt('gho_top_secret_oauth_token');

    expect(enc1.keyVersion).toBe('v1');
    expect(enc1.ciphertext).not.toBe(enc2.ciphertext); // random 12-byte IV per encrypt
    expect(boxV1.decrypt(enc1)).toBe('gho_top_secret_oauth_token');

    // Tampered auth tag / ciphertext must fail closed
    const tamperedBytes = Buffer.from(enc1.ciphertext, 'base64');
    tamperedBytes[tamperedBytes.length - 1] ^= 0xff;
    expect(() =>
      boxV1.decrypt({ ciphertext: tamperedBytes.toString('base64'), keyVersion: 'v1' })
    ).toThrow();

    // Key rotation: v2 box decrypts v1 records via ENCRYPTION_KEYS_PREVIOUS and re-encrypts to v2
    const boxV2 = new EnvelopeCrypto(
      buildCryptoKeyRing('v2', keyV2, JSON.stringify({ v1: keyV1 }))
    );
    expect(boxV2.needsRotation(enc1.keyVersion)).toBe(true);
    expect(boxV2.decrypt(enc1)).toBe('gho_top_secret_oauth_token');

    const rotated = boxV2.rotate(enc1);
    expect(rotated.keyVersion).toBe('v2');
    expect(boxV2.needsRotation(rotated.keyVersion)).toBe(false);
    expect(boxV2.decrypt(rotated)).toBe('gho_top_secret_oauth_token');
  });
});
