import { type ExtensionCatalogDto, resolveSafeThemePalette } from '@codeorbit/shared';
import { useCallback, useEffect, useState } from 'react';
import { safeStorageGet, safeStorageSet } from './offlineBuffer';

export const EXT_THEME_STORAGE_KEY = 'codeorbit:ext-theme-slug';
const EXT_THEME_CHANGE_EVENT = 'codeorbit:ext-theme-change';

/**
 * Browser / OS / core IDE shortcuts that declarative extensions MUST NEVER hijack.
 */
const RESERVED_SHORTCUTS = new Set([
  'ctrl+s',
  'ctrl+c',
  'ctrl+v',
  'ctrl+x',
  'ctrl+z',
  'ctrl+y',
  'ctrl+a',
  'ctrl+w',
  'ctrl+r',
  'ctrl+t',
  'ctrl+n',
  'ctrl+k',
  'ctrl+p',
  'ctrl+b',
  'ctrl+`',
  'ctrl+shift+i',
  'ctrl+shift+r',
  'f5',
  'f12'
]);

export interface ActiveExtensionSnippet {
  id: string;
  extensionSlug: string;
  extensionName: string;
  prefix: string;
  language: string;
  body: string;
  description: string;
}

export interface ActiveExtensionTheme {
  extensionSlug: string;
  extensionName: string;
  monacoThemeId: string;
  name: string;
  background: string;
  foreground: string;
  accent: string;
  selection: string;
  usedFallback: boolean;
}

export interface ActiveExtensionCommand {
  id: string;
  extensionSlug: string;
  extensionName: string;
  title: string;
  insertText?: string;
}

export interface ActiveExtensionKeybinding {
  key: string;
  normalizedKey: string;
  commandId: string;
  extensionSlug: string;
  extensionName: string;
}

export interface ActiveExtensionSettings {
  tabSize?: number;
  fontSize?: number;
  wordWrap?: 'on' | 'off';
  minimap?: boolean;
}

export interface RuntimeExtensionConflict {
  kind: 'snippet' | 'command' | 'keybinding' | 'setting';
  identifier: string;
  winnerSlug: string;
  loserSlug: string;
}

export interface BlockedExtensionKeybinding {
  extensionSlug: string;
  key: string;
  reason: string;
}

export interface ResolvedExtensionRuntime {
  activeExtensions: ExtensionCatalogDto[];
  pendingReconsent: ExtensionCatalogDto[];
  disabledExtensions: ExtensionCatalogDto[];
  snippets: ActiveExtensionSnippet[];
  themes: ActiveExtensionTheme[];
  commands: ActiveExtensionCommand[];
  keybindings: ActiveExtensionKeybinding[];
  settings: ActiveExtensionSettings;
  conflicts: RuntimeExtensionConflict[];
  blockedKeybindings: BlockedExtensionKeybinding[];
}

export function normalizeShortcutCombo(raw: string): string {
  const parts = raw
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  let ctrl = false;
  let alt = false;
  let shift = false;
  const keys: string[] = [];

  for (const part of parts) {
    if (
      part === 'ctrl' ||
      part === 'control' ||
      part === 'cmd' ||
      part === 'meta' ||
      part === 'mod'
    ) {
      ctrl = true;
    } else if (part === 'alt' || part === 'option') {
      alt = true;
    } else if (part === 'shift') {
      shift = true;
    } else {
      keys.push(part);
    }
  }

  const ordered: string[] = [];
  if (ctrl) ordered.push('ctrl');
  if (alt) ordered.push('alt');
  if (shift) ordered.push('shift');
  if (keys[0]) ordered.push(keys[0]);
  return ordered.join('+');
}

export function isReservedShortcut(rawCombo: string): boolean {
  const normalized = normalizeShortcutCombo(rawCombo);
  return RESERVED_SHORTCUTS.has(normalized);
}

export function matchesKeybindingEvent(
  normalizedCombo: string,
  event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }
): boolean {
  const parts = normalizedCombo.split('+').filter(Boolean);
  if (parts.length === 0) return false;
  const wantCtrl = parts.includes('ctrl');
  const wantAlt = parts.includes('alt');
  const wantShift = parts.includes('shift');
  const targetKey = parts.find((p) => p !== 'ctrl' && p !== 'alt' && p !== 'shift');
  if (!targetKey) return false;

  const hasCtrl = Boolean(event.ctrlKey || event.metaKey);
  if (hasCtrl !== wantCtrl) return false;
  if (Boolean(event.altKey) !== wantAlt) return false;
  if (Boolean(event.shiftKey) !== wantShift) return false;

  return event.key.toLowerCase() === targetKey;
}

export function normalizeSnippetLanguage(lang: string): string {
  const lower = lang.trim().toLowerCase();
  if (lower === 'js' || lower === 'jsx') return 'javascript';
  if (lower === 'ts' || lower === 'tsx') return 'typescript';
  if (lower === 'py') return 'python';
  if (lower === 'c++' || lower === 'cc' || lower === 'cxx') return 'cpp';
  if (lower === 'all') return '*';
  return lower;
}

export function getExtensionMonacoThemeId(slug: string): string {
  const safe = slug.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
  return `ext-theme-${safe}`;
}

/**
 * Deterministically resolves all active declarative extensions for the current user:
 * - Enforces installed.enabled && !installed.needsReconsent && status not removed/rejected (EC-138, EC-139)
 * - Enforces defense-in-depth permission checks per contribution (EC-038, EC-039)
 * - Sorts by (priority ASC, slug ASC) and records conflicts deterministically (EC-136)
 * - Sanitizes theme palettes (EC-088), clamps safe workspace settings, and blocks reserved OS shortcuts
 */
export function resolveActiveExtensionState(
  catalog: readonly ExtensionCatalogDto[]
): ResolvedExtensionRuntime {
  const installed = catalog.filter((ext) => Boolean(ext.installed));
  const pendingReconsent: ExtensionCatalogDto[] = [];
  const disabledExtensions: ExtensionCatalogDto[] = [];
  const eligible: ExtensionCatalogDto[] = [];

  for (const ext of installed) {
    const meta = ext.installed!;
    if (ext.status === 'removed' || ext.status === 'rejected') {
      disabledExtensions.push(ext);
      continue;
    }
    if (meta.needsReconsent) {
      pendingReconsent.push(ext);
      continue;
    }
    if (!meta.enabled) {
      disabledExtensions.push(ext);
      continue;
    }
    eligible.push(ext);
  }

  // Lower priority number wins (matches backend ExtensionsService#listInstalled sort)
  eligible.sort((a, b) => {
    const pDiff = (a.installed?.priority ?? 10) - (b.installed?.priority ?? 10);
    if (pDiff !== 0) return pDiff;
    return a.slug.localeCompare(b.slug);
  });

  const snippets: ActiveExtensionSnippet[] = [];
  const themes: ActiveExtensionTheme[] = [];
  const commands: ActiveExtensionCommand[] = [];
  const keybindings: ActiveExtensionKeybinding[] = [];
  const settings: ActiveExtensionSettings = {};
  const conflicts: RuntimeExtensionConflict[] = [];
  const blockedKeybindings: BlockedExtensionKeybinding[] = [];

  const snippetOwners = new Map<string, string>();
  const commandOwners = new Map<string, string>();
  const keyOwners = new Map<string, string>();
  const settingOwners = new Map<string, string>();

  for (const ext of eligible) {
    const perms = new Set(ext.permissions);
    const contributes = ext.manifest.contributes ?? {};

    // 1. Snippets (requires editor.snippets)
    if (perms.has('editor.snippets') && Array.isArray(contributes.snippets)) {
      for (const snip of contributes.snippets) {
        const lang = normalizeSnippetLanguage(snip.language);
        const key = `${lang}:${snip.prefix.toLowerCase()}`;
        const existingOwner = snippetOwners.get(key);
        if (existingOwner) {
          conflicts.push({
            kind: 'snippet',
            identifier: key,
            winnerSlug: existingOwner,
            loserSlug: ext.slug
          });
          continue;
        }
        snippetOwners.set(key, ext.slug);
        snippets.push({
          id: `${ext.slug}:${lang}:${snip.prefix}`,
          extensionSlug: ext.slug,
          extensionName: ext.name,
          prefix: snip.prefix,
          language: lang,
          body: snip.body,
          description: snip.description ?? `${ext.name} snippet`
        });
      }
    }

    // 2. Theme (requires editor.theme + EC-088 palette validation)
    if (perms.has('editor.theme') && contributes.theme) {
      const safe = resolveSafeThemePalette(contributes.theme as unknown as Record<string, unknown>);
      themes.push({
        extensionSlug: ext.slug,
        extensionName: ext.name,
        monacoThemeId: getExtensionMonacoThemeId(ext.slug),
        name: contributes.theme.name,
        background: safe.palette.background,
        foreground: safe.palette.foreground,
        accent: safe.palette.accent,
        selection: safe.palette.selection,
        usedFallback: safe.usedFallback
      });
    }

    // 3. Commands (requires editor.commands)
    if (perms.has('editor.commands') && Array.isArray(contributes.commands)) {
      for (const cmd of contributes.commands) {
        const existingOwner = commandOwners.get(cmd.id);
        if (existingOwner) {
          conflicts.push({
            kind: 'command',
            identifier: cmd.id,
            winnerSlug: existingOwner,
            loserSlug: ext.slug
          });
          continue;
        }
        commandOwners.set(cmd.id, ext.slug);
        commands.push({
          id: cmd.id,
          extensionSlug: ext.slug,
          extensionName: ext.name,
          title: cmd.title,
          ...(cmd.insertText !== undefined ? { insertText: cmd.insertText } : {})
        });
      }
    }

    // 4. Keybindings (requires editor.keybindings + reserved OS/browser shortcut block)
    if (perms.has('editor.keybindings') && Array.isArray(contributes.keybindings)) {
      for (const kb of contributes.keybindings) {
        const normalizedKey = normalizeShortcutCombo(kb.key);
        if (!normalizedKey || isReservedShortcut(normalizedKey)) {
          blockedKeybindings.push({
            extensionSlug: ext.slug,
            key: kb.key,
            reason: 'Reserved browser or core IDE shortcut cannot be overridden'
          });
          continue;
        }
        const existingOwner = keyOwners.get(normalizedKey);
        if (existingOwner) {
          conflicts.push({
            kind: 'keybinding',
            identifier: kb.key,
            winnerSlug: existingOwner,
            loserSlug: ext.slug
          });
          continue;
        }
        keyOwners.set(normalizedKey, ext.slug);
        keybindings.push({
          key: kb.key,
          normalizedKey,
          commandId: kb.commandId,
          extensionSlug: ext.slug,
          extensionName: ext.name
        });
      }
    }

    // 5. Safe clamped workspace settings (requires workspace.settings)
    if (perms.has('workspace.settings') && contributes.settings) {
      for (const [settingKey, rawVal] of Object.entries(contributes.settings)) {
        if (settingOwners.has(settingKey)) {
          conflicts.push({
            kind: 'setting',
            identifier: settingKey,
            winnerSlug: settingOwners.get(settingKey)!,
            loserSlug: ext.slug
          });
          continue;
        }
        if (
          settingKey === 'editor.tabSize' &&
          typeof rawVal === 'number' &&
          Number.isFinite(rawVal)
        ) {
          settingOwners.set(settingKey, ext.slug);
          settings.tabSize = Math.min(8, Math.max(2, Math.round(rawVal)));
        } else if (
          settingKey === 'editor.fontSize' &&
          typeof rawVal === 'number' &&
          Number.isFinite(rawVal)
        ) {
          settingOwners.set(settingKey, ext.slug);
          settings.fontSize = Math.min(22, Math.max(11, Math.round(rawVal)));
        } else if (settingKey === 'editor.wordWrap' && (rawVal === 'on' || rawVal === 'off')) {
          settingOwners.set(settingKey, ext.slug);
          settings.wordWrap = rawVal;
        } else if (settingKey === 'editor.minimap' && typeof rawVal === 'boolean') {
          settingOwners.set(settingKey, ext.slug);
          settings.minimap = rawVal;
        }
      }
    }
  }

  return {
    activeExtensions: eligible,
    pendingReconsent,
    disabledExtensions,
    snippets,
    themes,
    commands,
    keybindings,
    settings,
    conflicts,
    blockedKeybindings
  };
}

export function getActiveExtensionThemeSlug(): string | null {
  const raw = safeStorageGet(EXT_THEME_STORAGE_KEY);
  if (!raw || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(raw)) return null;
  return raw;
}

export function setActiveExtensionThemeSlug(slug: string | null): void {
  safeStorageSet(EXT_THEME_STORAGE_KEY, slug ?? '');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<string | null>(EXT_THEME_CHANGE_EVENT, { detail: slug }));
  }
}

export function useActiveExtensionTheme(
  themes: readonly ActiveExtensionTheme[],
  catalogLoaded = false
): {
  activeExtTheme: ActiveExtensionTheme | null;
  selectExtTheme: (slug: string | null) => void;
} {
  const [slug, setSlug] = useState<string | null>(() => getActiveExtensionThemeSlug());

  useEffect(() => {
    const onExtChange = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail;
      setSlug(detail || null);
    };
    const onCoreThemeChange = () => {
      // Switching built-in theme clears any active extension theme override cleanly
      setActiveExtensionThemeSlug(null);
      setSlug(null);
    };
    window.addEventListener(EXT_THEME_CHANGE_EVENT, onExtChange);
    window.addEventListener('codeorbit:theme-change', onCoreThemeChange);
    return () => {
      window.removeEventListener(EXT_THEME_CHANGE_EVENT, onExtChange);
      window.removeEventListener('codeorbit:theme-change', onCoreThemeChange);
    };
  }, []);

  const matched = slug ? (themes.find((t) => t.extensionSlug === slug) ?? null) : null;

  // Auto-clear persisted override once catalog loads if that theme extension was uninstalled/disabled
  useEffect(() => {
    if (catalogLoaded && slug && !matched) {
      setActiveExtensionThemeSlug(null);
      setSlug(null);
    }
  }, [catalogLoaded, matched, slug]);

  const selectExtTheme = useCallback((nextSlug: string | null) => {
    setActiveExtensionThemeSlug(nextSlug);
    setSlug(nextSlug);
  }, []);

  return { activeExtTheme: matched, selectExtTheme };
}
