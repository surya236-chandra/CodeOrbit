import crypto from 'node:crypto';
import { AppError } from '../errors/AppError.js';

export interface CryptoKeyRing {
  currentVersion: string;
  keys: Record<string, Buffer>;
}

export interface EncryptedEnvelope {
  ciphertext: string; // base64(iv[12] || authTag[16] || encryptedBytes)
  keyVersion: string;
}

function parseHexKey(hex: string, label: string): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new AppError(
      'INTERNAL_ERROR',
      `Encryption key "${label}" must be 64 hex chars (32 bytes)`
    );
  }
  return Buffer.from(hex, 'hex');
}

export function buildCryptoKeyRing(
  currentKeyId: string,
  currentKeyHex: string,
  previousKeysJson = '{}'
): CryptoKeyRing {
  const keys: Record<string, Buffer> = {
    [currentKeyId]: parseHexKey(currentKeyHex, currentKeyId)
  };

  let parsedPrev: Record<string, unknown> = {};
  try {
    parsedPrev = JSON.parse(previousKeysJson) as Record<string, unknown>;
  } catch {
    throw new AppError('INTERNAL_ERROR', 'ENCRYPTION_KEYS_PREVIOUS must be valid JSON');
  }

  for (const [ver, rawHex] of Object.entries(parsedPrev)) {
    if (typeof rawHex === 'string' && rawHex.length > 0 && !keys[ver]) {
      keys[ver] = parseHexKey(rawHex, ver);
    }
  }

  return { currentVersion: currentKeyId, keys };
}

/**
 * AES-256-GCM authenticated encryption with key versioning and rotation support
 * (docs/02-security-rules.md §5). Used for GitHub tokens & AI BYO keys.
 */
export class EnvelopeCrypto {
  constructor(private readonly keyRing: CryptoKeyRing) {}

  get currentVersion(): string {
    return this.keyRing.currentVersion;
  }

  encrypt(plaintext: string): EncryptedEnvelope {
    const key = this.keyRing.keys[this.keyRing.currentVersion];
    if (!key) {
      throw new AppError('INTERNAL_ERROR', 'Current encryption key missing');
    }
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    const combined = Buffer.concat([iv, authTag, encrypted]);
    return {
      ciphertext: combined.toString('base64'),
      keyVersion: this.keyRing.currentVersion
    };
  }

  decrypt(envelope: EncryptedEnvelope): string {
    const key = this.keyRing.keys[envelope.keyVersion];
    if (!key) {
      throw new AppError(
        'INTERNAL_ERROR',
        `Unknown encryption keyVersion "${envelope.keyVersion}"`
      );
    }
    try {
      const combined = Buffer.from(envelope.ciphertext, 'base64');
      if (combined.length < 28) {
        throw new Error('Ciphertext too short');
      }
      const iv = combined.subarray(0, 12);
      const authTag = combined.subarray(12, 28);
      const data = combined.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      throw new AppError('INTERNAL_ERROR', 'Failed to decrypt stored credential');
    }
  }

  needsRotation(keyVersion: string): boolean {
    return keyVersion !== this.keyRing.currentVersion;
  }

  rotate(envelope: EncryptedEnvelope): EncryptedEnvelope {
    const plain = this.decrypt(envelope);
    return this.encrypt(plain);
  }
}
