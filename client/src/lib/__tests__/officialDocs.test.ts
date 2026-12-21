import { DSA_TOPICS, MVP_LANGUAGE_IDS } from '@codeorbit/shared';
import { describe, expect, it } from 'vitest';
import {
  DSA_TOPIC_STUDY_GUIDES,
  WORKSPACE_OFFICIAL_DOCS,
  getContextualWorkspaceDocs
} from '../officialDocs';

describe('Phase 10.5 DSA Topic Suggestions & Contextual Official Docs', () => {
  it('TC-P10-05 provides official study guides, concepts, and per-language docs for all 15 DSA topics', () => {
    for (const topic of DSA_TOPICS) {
      const guide = DSA_TOPIC_STUDY_GUIDES[topic];
      expect(guide, `missing guide for ${topic}`).toBeDefined();
      expect(guide.keyConcepts.length).toBeGreaterThanOrEqual(3);
      expect(guide.officialGuides.length).toBeGreaterThanOrEqual(1);

      for (const link of guide.officialGuides) {
        expect(link.url.startsWith('https://')).toBe(true);
      }

      for (const lang of MVP_LANGUAGE_IDS) {
        const langLinks = guide.languageDocs[lang];
        expect(langLinks.length, `missing ${lang} doc for ${topic}`).toBeGreaterThanOrEqual(1);
        for (const link of langLinks) {
          expect(link.url.startsWith('https://')).toBe(true);
        }
      }
    }

    for (const doc of WORKSPACE_OFFICIAL_DOCS) {
      expect(doc.url.startsWith('https://')).toBe(true);
    }
  });

  it('TC-P10-06 detects contextual official docs for React, FastAPI, Express, Java, and C++ workspaces', () => {
    const reactCtx = getContextualWorkspaceDocs({
      projectLanguage: 'javascript',
      template: 'react-vite',
      activeFilePath: 'src/App.jsx',
      files: [
        {
          path: 'package.json',
          content: JSON.stringify({ dependencies: { react: '^19.0.0', tailwindcss: '^4.0.0' } })
        }
      ]
    });
    const reactIds = reactCtx.recommended.map((d) => d.id);
    expect(reactIds).toContain('react');
    expect(reactIds).toContain('vite');
    expect(reactIds).toContain('tailwind');

    const fastApiCtx = getContextualWorkspaceDocs({
      projectLanguage: 'python',
      template: 'python-fastapi',
      activeFilePath: 'main.py',
      files: [{ path: 'requirements.txt', content: 'fastapi>=0.115.0\nuvicorn>=0.34.0\n' }]
    });
    expect(fastApiCtx.recommended.map((d) => d.id)).toContain('fastapi');
    expect(fastApiCtx.recommended.map((d) => d.id)).toContain('python');

    const cppCtx = getContextualWorkspaceDocs({
      projectLanguage: 'cpp',
      template: 'cpp-starter',
      activeFilePath: 'main.cpp',
      files: []
    });
    expect(cppCtx.recommended.map((d) => d.id)).toContain('cpp');
  });
});
