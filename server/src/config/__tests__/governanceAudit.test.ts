import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERROR_CODES } from '@codeorbit/shared';
import { describe, expect, it } from 'vitest';

const currentFile = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(currentFile), '../../../..');

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectSourceFiles(full, out);
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Phase 8 Governance, Documentation Truthfulness & Anti-Hallucination Audit', () => {
  it('TC-AH-P8-01 verifies every relative file link in docs/edge-cases.md resolves to a real file on disk', () => {
    const ledgerPath = path.join(repoRoot, 'docs', 'edge-cases.md');
    expect(fs.existsSync(ledgerPath)).toBe(true);
    const content = fs.readFileSync(ledgerPath, 'utf8');

    const linkRegex = /\]\((\.\.?\/[^)#\s]+)\)/g;
    const links: string[] = [];
    for (const match of content.matchAll(linkRegex)) {
      if (match[1]) links.push(match[1]);
    }
    expect(links.length).toBeGreaterThan(20);

    const broken: string[] = [];
    for (const rel of links) {
      const target = path.resolve(path.dirname(ledgerPath), rel);
      if (!fs.existsSync(target)) {
        broken.push(rel);
      }
    }
    expect(broken).toEqual([]);
  });

  it('TC-AH-P8-02 verifies README.md explicitly documents ADR-008 Docker boundary limits and gVisor/Firecracker upgrade path', () => {
    const readmePath = path.join(repoRoot, 'README.md');
    expect(fs.existsSync(readmePath)).toBe(true);
    const readme = fs.readFileSync(readmePath, 'utf8');

    expect(readme).toMatch(/ADR-008/i);
    expect(readme).toMatch(/host Linux kernel|multi-tenant/i);
    expect(readme).toMatch(/gVisor/i);
    expect(readme).toMatch(/Firecracker/i);
  });

  it('TC-AH-P0-02 verifies zero lint/type suppressions or focused .only test hacks across all 5 workspaces', () => {
    const workspaces = ['shared', 'server', 'client', 'runner', 'terminal-service'];
    const forbiddenTokens = [
      'eslint' + '-disable',
      '@ts' + '-ignore',
      '@ts' + '-expect-error',
      '.on' + 'ly('
    ];

    const violations: string[] = [];
    for (const ws of workspaces) {
      const files = collectSourceFiles(path.join(repoRoot, ws, 'src'));
      for (const file of files) {
        const text = fs.readFileSync(file, 'utf8');
        for (const token of forbiddenTokens) {
          if (text.includes(token)) {
            violations.push(`${path.relative(repoRoot, file)} contains "${token}"`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('verifies docs/openapi.yaml exists as OpenAPI 3.1.0 and lists all 34 canonical error codes', () => {
    const openApiPath = path.join(repoRoot, 'docs', 'openapi.yaml');
    expect(fs.existsSync(openApiPath)).toBe(true);
    const yaml = fs.readFileSync(openApiPath, 'utf8');

    expect(yaml).toContain('openapi: 3.1.0');
    for (const code of ERROR_CODES) {
      expect(yaml).toContain(`- ${code}`);
    }
  });
});
