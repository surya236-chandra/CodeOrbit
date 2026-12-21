import { TEMPLATE_CATEGORIES, TEMPLATE_IDS, pathSafe } from '@codeorbit/shared';
import { describe, expect, it } from 'vitest';
import { PROJECT_TEMPLATES, listTemplateSummaries } from '../templates.js';

describe('Phase 9.1 Starter Template Catalog Integrity (TC-AH-P9-01)', () => {
  it('defines every canonical TEMPLATE_ID with valid metadata, safe paths, and valid package.json files', () => {
    expect(PROJECT_TEMPLATES.length).toBe(TEMPLATE_IDS.length);
    const idSet = new Set(PROJECT_TEMPLATES.map((t) => t.id));
    for (const id of TEMPLATE_IDS) {
      expect(idSet.has(id)).toBe(true);
    }

    const categories = new Set<string>(TEMPLATE_CATEGORIES);
    for (const tpl of PROJECT_TEMPLATES) {
      expect(categories.has(tpl.category)).toBe(true);
      expect(tpl.files.length).toBeGreaterThan(0);
      expect(tpl.badge.length).toBeGreaterThan(0);

      for (const file of tpl.files) {
        const safe = pathSafe(file.path);
        expect(safe.ok).toBe(true);
        expect(file.content.includes('\0')).toBe(false);

        if (file.path === 'package.json') {
          const parsed = JSON.parse(file.content) as { name?: unknown };
          expect(typeof parsed.name).toBe('string');
        }
      }
    }

    const summaries = listTemplateSummaries();
    expect(summaries.length).toBe(TEMPLATE_IDS.length);
    expect(summaries.some((s) => s.popular && s.category === 'frontend')).toBe(true);
    expect(summaries.some((s) => s.category === 'backend')).toBe(true);
    expect(summaries.some((s) => s.category === 'fullstack')).toBe(true);
  });
});
