import { MVP_LANGUAGE_IDS } from '@codeorbit/shared';
import { describe, expect, it } from 'vitest';
import { ORIGINAL_DSA_PROBLEMS } from '../catalog.js';

describe('TC-AH-P4-01 Original DSA Problem Seed Integrity & Licensing', () => {
  it('TC-AH-P4-01 seeds >= 30 unique original licensed problems with visible & hidden tests and all 4 MVP starter languages', () => {
    expect(ORIGINAL_DSA_PROBLEMS.length).toBeGreaterThanOrEqual(30);

    const slugs = new Set<string>();
    const difficulties = { easy: 0, medium: 0, hard: 0 };

    for (const p of ORIGINAL_DSA_PROBLEMS) {
      expect(slugs.has(p.slug)).toBe(false);
      slugs.add(p.slug);

      // Mandatory non-empty license metadata (AH-09)
      expect(p.license.trim().length).toBeGreaterThan(5);
      expect(p.statement.trim().length).toBeGreaterThan(20);
      expect(p.editorial.trim().length).toBeGreaterThan(20);
      expect(p.hints.length).toBe(3);

      // Starter code present for every MVP language
      for (const lang of MVP_LANGUAGE_IDS) {
        expect(p.starterCode[lang].trim().length).toBeGreaterThan(20);
      }

      // At least 1 visible sample + at least 1 hidden test case (never 0 tests)
      const visibleCount = p.testCases.filter((tc) => !tc.hidden).length;
      const hiddenCount = p.testCases.filter((tc) => tc.hidden).length;
      expect(visibleCount).toBeGreaterThanOrEqual(2);
      expect(hiddenCount).toBeGreaterThanOrEqual(2);

      if (p.checker.mode === 'special') {
        expect(p.checker.specialCheckerCode?.trim().length).toBeGreaterThan(20);
      }

      difficulties[p.difficulty] += 1;
    }

    expect(difficulties.easy).toBeGreaterThanOrEqual(10);
    expect(difficulties.medium).toBeGreaterThanOrEqual(12);
    expect(difficulties.hard).toBeGreaterThanOrEqual(5);
  });
});
