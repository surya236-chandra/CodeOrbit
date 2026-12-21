import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../env.js';
import { buildFeatureFlags } from '../features.js';
import { buildLimits } from '../limits.js';
import { createLogger } from '../logger.js';
import { makeValidRawEnv } from './envFixture.js';

describe('Environment Validation, Limits & Redaction (Phase 0)', () => {
  it('EC-051 server refuses to boot when required env vars are missing or malformed', () => {
    expect(() => parseEnv({})).toThrow(/Invalid environment configuration \(EC-051\)/);

    expect(() =>
      parseEnv(makeValidRawEnv({ JWT_ACCESS_SECRET: 'too-short', ENCRYPTION_KEY_CURRENT: 'xyz' }))
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('TC-AH-P5-03 live preview config fails closed when FEATURE_PREVIEW=true and PREVIEW_ORIGIN matches CLIENT_ORIGIN', () => {
    expect(() =>
      parseEnv(
        makeValidRawEnv({
          FEATURE_PREVIEW: 'true',
          PREVIEW_ORIGIN: 'http://localhost:5173'
        })
      )
    ).toThrow(/PREVIEW_ORIGIN must be a distinct origin/);
  });

  it('TC-AH-P0-03 all 6 FEATURE_* flags and 10 LIMIT_* defaults match PROJECT_PLAN §18', () => {
    const env = parseEnv(makeValidRawEnv());
    const limits = buildLimits(env);
    const flags = buildFeatureFlags(env);

    expect(limits).toEqual({
      projectsPerUser: 10,
      storageMbPerUser: 25,
      maxFileKb: 256,
      concurrentExecPerUser: 1,
      dailyExecutions: 100,
      execTimeoutSec: 10,
      execMemoryMb: 256,
      outputKb: 64,
      terminalSessions: 1,
      terminalIdleMin: 5,
      aiDailyLimit: 50
    });

    expect(flags).toEqual({
      FEATURE_EXECUTION: false,
      FEATURE_TERMINAL: false,
      FEATURE_AI: false,
      FEATURE_GITHUB_PUSH: false,
      FEATURE_EXTENSIONS: false,
      FEATURE_PREVIEW: false
    });
  });

  it('EC-156 pino logger redacts passwords, cookies, Authorization headers, and API keys', () => {
    const chunks: string[] = [];
    const sink = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(String(chunk));
        callback();
      }
    });

    const logger = createLogger({ level: 'info', destination: sink });
    logger.info(
      {
        password: 'SuperSecretPassword123!',
        apiKey: 'sk-live-secret-key-999',
        token: 'jwt-refresh-raw-token',
        req: {
          headers: {
            authorization: 'Bearer top-secret-bearer',
            cookie: 'refresh_token=raw-cookie-val'
          }
        }
      },
      'Sensitive audit fixture'
    );

    const output = chunks.join('');
    expect(output).toContain('[Redacted]');
    expect(output).not.toContain('SuperSecretPassword123!');
    expect(output).not.toContain('sk-live-secret-key-999');
    expect(output).not.toContain('jwt-refresh-raw-token');
    expect(output).not.toContain('top-secret-bearer');
    expect(output).not.toContain('raw-cookie-val');
  });
});
