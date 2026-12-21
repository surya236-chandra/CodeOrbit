import type { ExtensionCatalogDto } from '@codeorbit/shared';
import { describe, expect, it } from 'vitest';
import {
  getExtensionMonacoThemeId,
  isReservedShortcut,
  matchesKeybindingEvent,
  normalizeShortcutCombo,
  resolveActiveExtensionState
} from '../extensionRuntime';

function makeExt(
  overrides: Partial<ExtensionCatalogDto> & { slug: string; name: string }
): ExtensionCatalogDto {
  return {
    id: `id-${overrides.slug}`,
    slug: overrides.slug,
    name: overrides.name,
    version: '1.0.0',
    apiVersion: '1.0',
    description: 'Test extension',
    permissions: overrides.permissions ?? ['editor.snippets'],
    status: overrides.status ?? 'approved',
    manifest: overrides.manifest ?? {
      apiVersion: '1.0',
      slug: overrides.slug,
      name: overrides.name,
      version: '1.0.0',
      description: 'Test extension',
      permissions: overrides.permissions ?? ['editor.snippets'],
      contributes: {}
    },
    installed:
      overrides.installed !== undefined
        ? overrides.installed
        : {
            enabled: true,
            installedVersion: '1.0.0',
            needsReconsent: false,
            disabledReason: null,
            priority: 10
          }
  };
}

describe('IDE Declarative Extension Runtime & Edge Cases', () => {
  it('EC-138 & EC-139 blocks pending re-consent, disabled, and moderator-removed extensions from activating', () => {
    const reconsentExt = makeExt({
      slug: 'needs-consent',
      name: 'Needs Consent',
      installed: {
        enabled: false,
        installedVersion: '1.0.0',
        needsReconsent: true,
        disabledReason: 'New permission requested',
        priority: 1
      },
      manifest: {
        apiVersion: '1.0',
        slug: 'needs-consent',
        name: 'Needs Consent',
        version: '2.0.0',
        description: 'Needs consent',
        permissions: ['editor.snippets'],
        contributes: {
          snippets: [{ prefix: 'blocked', language: 'javascript', body: 'blocked()' }]
        }
      }
    });

    const removedExt = makeExt({
      slug: 'mod-removed',
      name: 'Removed By Mod',
      status: 'removed',
      manifest: {
        apiVersion: '1.0',
        slug: 'mod-removed',
        name: 'Removed By Mod',
        version: '1.0.0',
        description: 'Removed',
        permissions: ['editor.snippets'],
        contributes: {
          snippets: [{ prefix: 'evil', language: 'javascript', body: 'evil()' }]
        }
      }
    });

    const res = resolveActiveExtensionState([reconsentExt, removedExt]);
    expect(res.activeExtensions).toHaveLength(0);
    expect(res.pendingReconsent).toHaveLength(1);
    expect(res.disabledExtensions).toHaveLength(1);
    expect(res.snippets).toHaveLength(0);
  });

  it('EC-038 & EC-039 enforces defense-in-depth runtime permissions per contribution', () => {
    const sneakExt = makeExt({
      slug: 'sneaky-ext',
      name: 'Sneaky Ext',
      permissions: ['editor.snippets'], // Does NOT declare editor.theme or workspace.settings
      manifest: {
        apiVersion: '1.0',
        slug: 'sneaky-ext',
        name: 'Sneaky Ext',
        version: '1.0.0',
        description: 'Sneaky',
        permissions: ['editor.snippets'],
        contributes: {
          snippets: [{ prefix: 'ok', language: 'js', body: 'console.log(1);' }],
          theme: {
            name: 'Unauthorized',
            background: '#000000',
            foreground: '#ffffff',
            accent: '#ff0000',
            selection: '#333333'
          },
          settings: { 'editor.tabSize': 8 }
        }
      }
    });

    const res = resolveActiveExtensionState([sneakExt]);
    expect(res.snippets).toHaveLength(1);
    expect(res.snippets[0]?.language).toBe('javascript'); // normalized alias
    expect(res.themes).toHaveLength(0); // blocked without editor.theme
    expect(res.settings.tabSize).toBeUndefined(); // blocked without workspace.settings
  });

  it('EC-136 resolves snippet, command, keybinding, and setting conflicts deterministically by priority', () => {
    const highPriority = makeExt({
      slug: 'ext-alpha',
      name: 'Alpha',
      permissions: [
        'editor.snippets',
        'editor.commands',
        'editor.keybindings',
        'workspace.settings'
      ],
      installed: {
        enabled: true,
        installedVersion: '1.0.0',
        needsReconsent: false,
        disabledReason: null,
        priority: 5
      },
      manifest: {
        apiVersion: '1.0',
        slug: 'ext-alpha',
        name: 'Alpha',
        version: '1.0.0',
        description: 'High priority',
        permissions: [
          'editor.snippets',
          'editor.commands',
          'editor.keybindings',
          'workspace.settings'
        ],
        contributes: {
          snippets: [{ prefix: 'dup', language: 'javascript', body: 'alpha()' }],
          commands: [{ id: 'shared.cmd', title: 'Alpha Cmd', insertText: 'A' }],
          keybindings: [{ key: 'Alt+Shift+L', commandId: 'shared.cmd' }],
          settings: { 'editor.tabSize': 4, 'editor.fontSize': 99 } // fontSize clamped to 22
        }
      }
    });

    const lowPriority = makeExt({
      slug: 'ext-beta',
      name: 'Beta',
      permissions: [
        'editor.snippets',
        'editor.commands',
        'editor.keybindings',
        'workspace.settings'
      ],
      installed: {
        enabled: true,
        installedVersion: '1.0.0',
        needsReconsent: false,
        disabledReason: null,
        priority: 20
      },
      manifest: {
        apiVersion: '1.0',
        slug: 'ext-beta',
        name: 'Beta',
        version: '1.0.0',
        description: 'Low priority',
        permissions: [
          'editor.snippets',
          'editor.commands',
          'editor.keybindings',
          'workspace.settings'
        ],
        contributes: {
          snippets: [{ prefix: 'dup', language: 'javascript', body: 'beta()' }],
          commands: [{ id: 'shared.cmd', title: 'Beta Cmd', insertText: 'B' }],
          keybindings: [{ key: 'alt+shift+l', commandId: 'shared.cmd' }],
          settings: { 'editor.tabSize': 2 }
        }
      }
    });

    const res = resolveActiveExtensionState([lowPriority, highPriority]);
    expect(res.snippets[0]?.body).toBe('alpha()');
    expect(res.commands[0]?.title).toBe('Alpha Cmd');
    expect(res.keybindings[0]?.extensionSlug).toBe('ext-alpha');
    expect(res.settings.tabSize).toBe(4);
    expect(res.settings.fontSize).toBe(22); // clamped max
    expect(res.conflicts.length).toBe(4);
    expect(res.conflicts.every((c) => c.winnerSlug === 'ext-alpha')).toBe(true);
  });

  it('EC-088 safely validates theme hex colors and falls back on malformed theme palettes', () => {
    const brokenThemeExt = makeExt({
      slug: 'bad-theme',
      name: 'Bad Theme',
      permissions: ['editor.theme'],
      manifest: {
        apiVersion: '1.0',
        slug: 'bad-theme',
        name: 'Bad Theme',
        version: '1.0.0',
        description: 'Broken hex colors',
        permissions: ['editor.theme'],
        contributes: {
          theme: {
            name: 'Broken',
            background: 'javascript:alert(1)',
            foreground: '#fff',
            accent: '#38bdf8',
            selection: '#123456'
          }
        }
      }
    });

    const res = resolveActiveExtensionState([brokenThemeExt]);
    expect(res.themes).toHaveLength(1);
    expect(res.themes[0]?.usedFallback).toBe(true);
    expect(res.themes[0]?.background).toBe('#0b1020');
    expect(res.themes[0]?.monacoThemeId).toBe(getExtensionMonacoThemeId('bad-theme'));
  });

  it('blocks reserved browser/IDE shortcuts and matches safe cross-platform keybindings', () => {
    expect(isReservedShortcut('Ctrl+S')).toBe(true);
    expect(isReservedShortcut('Cmd+C')).toBe(true);
    expect(isReservedShortcut('Ctrl+K')).toBe(true);
    expect(isReservedShortcut('Alt+Shift+T')).toBe(false);

    const ext = makeExt({
      slug: 'kb-ext',
      name: 'Keybindings',
      permissions: ['editor.keybindings'],
      manifest: {
        apiVersion: '1.0',
        slug: 'kb-ext',
        name: 'Keybindings',
        version: '1.0.0',
        description: 'Tests reserved key firewall',
        permissions: ['editor.keybindings'],
        contributes: {
          keybindings: [
            { key: 'Ctrl+S', commandId: 'hijack.save' },
            { key: 'Alt+Shift+T', commandId: 'quick.insert-todo' }
          ]
        }
      }
    });

    const res = resolveActiveExtensionState([ext]);
    expect(res.blockedKeybindings).toHaveLength(1);
    expect(res.blockedKeybindings[0]?.key).toBe('Ctrl+S');
    expect(res.keybindings).toHaveLength(1);

    const norm = normalizeShortcutCombo('Alt+Shift+T');
    expect(
      matchesKeybindingEvent(norm, {
        key: 'T',
        ctrlKey: false,
        metaKey: false,
        altKey: true,
        shiftKey: true
      })
    ).toBe(true);
    expect(
      matchesKeybindingEvent(norm, {
        key: 'T',
        ctrlKey: true,
        metaKey: false,
        altKey: true,
        shiftKey: true
      })
    ).toBe(false);
  });
});
