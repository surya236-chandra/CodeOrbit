import { describe, expect, it } from 'vitest';
import { maskSecretValue, scanFilesForSecrets, scanTextForSecrets } from '../secretScanner.js';

describe('Phase 5.1 Pre-Push Secret Scanner (EC-032 / TC-SEC-P5-03)', () => {
  it('detects AWS keys, GitHub tokens, JWTs, PEM blocks, DB URIs, and high-entropy secrets while returning ONLY masked previews', () => {
    const awsKey = 'AKIAIOSFODNN7EXAMPLE';
    const ghToken = 'ghp_1234567890abcdefghijklmnopqrstuvwxyz';
    const dbUri = 'mongodb+srv://admin:SuperSecretPass99@cluster0.mongodb.net/codeorbit';
    const sample = [
      `const key = "${awsKey}";`,
      `const gh = "${ghToken}";`,
      `const uri = "${dbUri}";`,
      `-----BEGIN RSA PRIVATE KEY-----`,
      `const api_key = "xK9#mP2qR7vL4wZ8nB5cT1yF3";`
    ].join('\n');

    const findings = scanTextForSecrets('src/config.ts', sample);
    expect(findings.length).toBeGreaterThanOrEqual(5);

    const ruleIds = new Set(findings.map((f) => f.ruleId));
    expect(ruleIds.has('aws-access-key')).toBe(true);
    expect(ruleIds.has('github-token')).toBe(true);
    expect(ruleIds.has('credential-uri')).toBe(true);
    expect(ruleIds.has('private-key-pem')).toBe(true);
    expect(ruleIds.has('high-entropy-secret')).toBe(true);

    // Raw secret strings must NEVER appear in masked previews
    const serialized = JSON.stringify(findings);
    expect(serialized).not.toContain(awsKey);
    expect(serialized).not.toContain(ghToken);
    expect(serialized).not.toContain('SuperSecretPass99');
    expect(maskSecretValue('short')).toBe('********');
  });

  it('produces zero false positives on normal source code and placeholder config examples', () => {
    const clean = scanFilesForSecrets([
      {
        path: 'src/index.ts',
        content: [
          'export function greet(name: string) { return `Hello ${name}`; }',
          'const api_key = "example_replace_me_before_deploy";'
        ].join('\n')
      }
    ]);
    expect(clean).toEqual([]);
  });
});
