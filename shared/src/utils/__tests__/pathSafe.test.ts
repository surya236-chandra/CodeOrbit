import { describe, expect, it } from 'vitest';
import {
  MAX_PATH_DEPTH,
  MAX_PATH_LENGTH,
  isInvalidFolderMove,
  isSafeRegexPattern,
  pathSafe
} from '../pathSafe.js';

describe('pathSafe Fuzz Table, Folder Move & ReDoS Guards (Phase 2)', () => {
  it('EC-005 pathSafe rejects traversal, absolute paths, backslashes, NUL/control chars, trailing dots/spaces, and reserved names', () => {
    const nastyInputs = [
      '',
      '../etc/passwd',
      'src/../../secret.txt',
      '/etc/shadow',
      'src/index.js/',
      'src//index.js',
      'src/./index.js',
      'C:/Windows/win.ini',
      'src\\evil.js',
      'file\0.js',
      'file\n.js',
      'src/trailingdot.',
      'src/trailingspace ',
      ' leading.js',
      'src/bad<char>.js',
      'CON',
      'src/NUL.txt',
      'src/com1.js',
      'src/LPT9.log',
      '.git/config',
      'src/.git/HEAD',
      'node_modules/pkg/index.js',
      'a'.repeat(MAX_PATH_LENGTH + 1),
      Array.from({ length: MAX_PATH_DEPTH + 1 }, (_, i) => `d${i}`).join('/')
    ];

    for (const bad of nastyInputs) {
      const res = pathSafe(bad);
      expect(res.ok, `Expected rejection for "${bad}"`).toBe(false);
    }
  });

  it('EC-070 & EC-004 pathSafe normalizes Unicode NFD to NFC and folds case for collision detection', () => {
    // 'café' composed (NFC) vs decomposed (NFD: e + combining acute \u0301)
    const nfc = 'src/caf\u00e9.js';
    const nfd = 'src/cafe\u0301.js';

    const r1 = pathSafe(nfc);
    const r2 = pathSafe(nfd);
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    if (r1.ok && r2.ok) {
      expect(r1.normalized).toBe(r2.normalized);
      expect(r1.folded).toBe(r2.folded);
    }

    const upper = pathSafe('src/Main.java');
    const lower = pathSafe('src/main.java');
    expect(upper.ok && lower.ok && upper.folded === lower.folded).toBe(true);
  });

  it('EC-067 isInvalidFolderMove detects moving a folder into itself or its own descendant', () => {
    expect(isInvalidFolderMove('src', 'src')).toBe(true);
    expect(isInvalidFolderMove('src', 'src/sub')).toBe(true);
    expect(isInvalidFolderMove('Src', 'src/deep/nested')).toBe(true);
    expect(isInvalidFolderMove('src', 'src-backup')).toBe(false);
    expect(isInvalidFolderMove('src/a', 'src/b')).toBe(false);
  });

  it('EC-081 isSafeRegexPattern rejects catastrophic backtracking ReDoS patterns and accepts safe patterns', () => {
    expect(isSafeRegexPattern('(a+)+$')).toBe(false);
    expect(isSafeRegexPattern('(.*)*foo')).toBe(false);
    expect(isSafeRegexPattern('(a|aa)+')).toBe(false);
    expect(isSafeRegexPattern('a++')).toBe(false);
    expect(isSafeRegexPattern('a'.repeat(121))).toBe(false);
    expect(isSafeRegexPattern('[invalid')).toBe(false);

    expect(isSafeRegexPattern('function\\s+solve')).toBe(true);
    expect(isSafeRegexPattern('TODO|FIXME')).toBe(true);
  });
});
