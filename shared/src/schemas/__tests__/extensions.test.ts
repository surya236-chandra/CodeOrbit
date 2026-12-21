import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAFE_THEME_PALETTE,
  detectExtensionConflicts,
  resolveSafeThemePalette,
  validateExtensionManifest
} from '../terminalExtensions.js';

const validBase = {
  apiVersion: '1.0',
  slug: 'my-snippets',
  name: 'My Snippets',
  version: '1.0.0',
  description: 'Helpful declarative snippets for JavaScript.',
  permissions: ['editor.snippets'],
  contributes: {
    snippets: [
      {
        prefix: 'clog',
        language: 'javascript',
        body: 'console.log($1);',
        description: 'Log output'
      }
    ]
  }
};

describe('Phase 7.2 Declarative Extension Manifest Validation & Conflict Guard', () => {
  it('TC-AH-P7-01 rejects any manifest containing executable entries (main/script/eval/wasm/worker)', () => {
    for (const forbidden of ['main', 'script', 'eval', 'wasm', 'worker']) {
      const res = validateExtensionManifest({
        ...validBase,
        [forbidden]: 'evil.js'
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toContain('Executable fields are forbidden');
      }
    }
  });

  it('rejects unsupported apiVersion (EC-140), unknown permissions (EC-038), undeclared contributions, and oversized/deep manifests (EC-137)', () => {
    const badApi = validateExtensionManifest({ ...validBase, apiVersion: '2.0' });
    expect(badApi.ok).toBe(false);
    if (!badApi.ok) expect(badApi.reason).toContain('Supported versions: 1.0');

    const badPerm = validateExtensionManifest({
      ...validBase,
      permissions: ['editor.snippets', 'fs.root']
    });
    expect(badPerm.ok).toBe(false);

    // Contributes snippets without declaring editor.snippets
    const missingPerm = validateExtensionManifest({
      ...validBase,
      permissions: []
    });
    expect(missingPerm.ok).toBe(false);

    // Deeply nested manifest (> 6 levels, EC-137)
    const deep = validateExtensionManifest({
      ...validBase,
      extra: { a: { b: { c: { d: { e: { f: 1 } } } } } }
    });
    expect(deep.ok).toBe(false);

    // Oversized manifest (> 32 KB, EC-137)
    const huge = validateExtensionManifest({
      ...validBase,
      contributes: {
        snippets: Array.from({ length: 20 }, (_, idx) => ({
          prefix: `p${idx}`,
          language: 'javascript',
          body: 'x'.repeat(2500)
        }))
      }
    });
    expect(huge.ok).toBe(false);
  });

  it('EC-088 validates theme hex colors and falls back safely, EC-136 detects conflicts, and EC-135 keeps script text inert', () => {
    const fallback = resolveSafeThemePalette({
      name: 'Broken',
      background: 'javascript:alert(1)',
      foreground: '#fff',
      accent: '#000',
      selection: '#111'
    });
    expect(fallback.usedFallback).toBe(true);
    expect(fallback.palette).toEqual(DEFAULT_SAFE_THEME_PALETTE);

    const xssSnippet = validateExtensionManifest({
      ...validBase,
      name: '<script>alert(1)</script> Helper',
      contributes: {
        snippets: [
          {
            prefix: 'clog',
            language: 'javascript',
            body: '<script>alert(1)</script>'
          }
        ]
      }
    });
    expect(xssSnippet.ok).toBe(true);

    const valid1 = validateExtensionManifest(validBase);
    expect(valid1.ok).toBe(true);
    if (valid1.ok && xssSnippet.ok) {
      const conflicts = detectExtensionConflicts([{ slug: 'ext-one', manifest: valid1.manifest }], {
        ...xssSnippet.manifest,
        slug: 'ext-two'
      });
      expect(conflicts.length).toBe(1);
      expect(conflicts[0]?.kind).toBe('snippet');
      expect(conflicts[0]?.identifier).toBe('javascript:clog');
    }
  });
});
