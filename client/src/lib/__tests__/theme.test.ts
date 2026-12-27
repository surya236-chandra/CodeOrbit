import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_LANGUAGES, TEMPLATE_IDS } from '@codeorbit/shared';
import { describe, expect, it } from 'vitest';
import { getLanguageColorStyle, getTemplateColorStyle } from '../../shared-ui/LanguageBadge';
import {
  DEFAULT_THEME_ID,
  THEME_DEFINITIONS,
  THEME_IDS,
  THEME_STORAGE_KEY,
  applyThemeToDocument,
  getMonacoThemeId,
  getStoredTheme,
  isValidThemeId,
  setStoredTheme
} from '../theme';

describe('Phase 10.1 Developer Theme Engine & Language Badges', () => {
  it('TC-P10-01 resolves default orbit-aurora theme safely when storage is empty', () => {
    expect(DEFAULT_THEME_ID).toBe('orbit-aurora');
    expect(getStoredTheme()).toBe('orbit-aurora');
    expect(THEME_DEFINITIONS.length).toBe(4);
  });

  it('TC-P10-02 rejects unknown or XSS-like theme values and falls back to orbit-aurora', () => {
    expect(isValidThemeId('<script>alert(1)</script>')).toBe(false);
    expect(isValidThemeId('unknown-theme')).toBe(false);
    expect(isValidThemeId(null)).toBe(false);
    expect(applyThemeToDocument('<img src=x>' as never)).toBe('orbit-aurora');
    expect(THEME_STORAGE_KEY).toBe('codeorbit:theme');
  });

  it('TC-P10-03 maps all 4 themes 1:1 to custom Monaco themes and applies them cleanly', () => {
    const monacoIds = new Set<string>();
    for (const id of THEME_IDS) {
      expect(isValidThemeId(id)).toBe(true);
      const applied = setStoredTheme(id);
      expect(applied).toBe(id);
      const monacoId = getMonacoThemeId(id);
      expect(monacoId.startsWith('codeorbit-')).toBe(true);
      monacoIds.add(monacoId);
    }
    expect(monacoIds.size).toBe(4);
    setStoredTheme(DEFAULT_THEME_ID);
  });

  it('TC-P10-04 covers every canonical project language and all 17 templates with semantic styles', () => {
    for (const lang of PROJECT_LANGUAGES) {
      const style = getLanguageColorStyle(lang);
      expect(style.label.length).toBeGreaterThan(0);
      expect(style.badgeClass).toContain('bg-');
      expect(style.dotClass).toContain('bg-');
    }

    for (const tpl of TEMPLATE_IDS) {
      const style = getTemplateColorStyle(tpl);
      expect(style.label.length).toBeGreaterThan(0);
      expect(style.accentBarClass).toContain('from-');
    }
  });

  it('TC-P11-01 enforces global sharp 0px edges and acid-volt Cyber Brutalist default tokens', () => {
    const tokensPath = path.resolve(__dirname, '../../styles/tokens.css');
    const tokensCss = fs.readFileSync(tokensPath, 'utf8');
    expect(tokensCss).toContain('--co-radius: 0px;');
    expect(tokensCss).toContain('border-radius: 0px !important;');
    expect(tokensCss).toContain('--co-accent: #c8ff00;');
  });

  it('TC-P11-02 guarantees zero rounded-* Tailwind utility classes across client TSX views', () => {
    const srcRoot = path.resolve(__dirname, '../..');
    const collectTsx = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectTsx(full));
        else if (entry.name.endsWith('.tsx')) out.push(full);
      }
      return out;
    };
    const roundedUtilityRe = /\brounded(?:-(?:xs|sm|md|lg|xl|2xl|3xl|full|t|b|l|r|tl|tr|bl|br))?\b/;
    const violations: string[] = [];
    for (const file of collectTsx(srcRoot)) {
      const text = fs.readFileSync(file, 'utf8');
      if (roundedUtilityRe.test(text)) {
        violations.push(path.relative(srcRoot, file));
      }
    }
    expect(violations).toEqual([]);
  });

  it('TC-P12-01 enforces responsive viewport guards, mobile nav drawer, and mobile IDE/DSA switchers', () => {
    const srcRoot = path.resolve(__dirname, '../..');
    const tokensCss = fs.readFileSync(path.join(srcRoot, 'styles/tokens.css'), 'utf8');
    const layoutsTsx = fs.readFileSync(path.join(srcRoot, 'shared-ui/Layouts.tsx'), 'utf8');
    const workspaceTsx = fs.readFileSync(
      path.join(srcRoot, 'features/workspace/WorkspacePage.tsx'),
      'utf8'
    );
    const problemTsx = fs.readFileSync(
      path.join(srcRoot, 'features/practice/ProblemWorkspacePage.tsx'),
      'utf8'
    );

    expect(tokensCss).toContain('overflow-x: clip;');
    expect(tokensCss).toContain('100dvh');
    expect(layoutsTsx).toContain('Mobile navigation');
    expect(layoutsTsx).toContain('h-[100dvh]');
    expect(workspaceTsx).toContain('Mobile workspace navigation');
    expect(problemTsx).toContain('Workspace view switcher');
  });
});
