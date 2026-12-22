import { useCallback, useEffect, useState } from 'react';
import { safeStorageGet, safeStorageSet } from './offlineBuffer';

export const THEME_IDS = [
  'orbit-aurora',
  'tokyo-night',
  'catppuccin-mocha',
  'emerald-terminal'
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME_ID: ThemeId = 'orbit-aurora';
export const THEME_STORAGE_KEY = 'codeorbit:theme';
const THEME_CHANGE_EVENT = 'codeorbit:theme-change';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  tagline: string;
  monacoTheme: string;
  swatches: readonly [string, string, string, string];
}

export const THEME_DEFINITIONS: readonly ThemeDefinition[] = [
  {
    id: 'orbit-aurora',
    name: 'Cyber Volt',
    tagline: 'Pitch obsidian grid with acid-volt lime, cyber cyan & razor-sharp edges',
    monacoTheme: 'codeorbit-aurora',
    swatches: ['#050607', '#c8ff00', '#00f0ff', '#ff3b5c']
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Brutal',
    tagline: 'Deep indigo matte canvas with electric blue, violet & sharp gridlines',
    monacoTheme: 'codeorbit-tokyo',
    swatches: ['#090a10', '#7aa2f7', '#bb9af7', '#73daca']
  },
  {
    id: 'catppuccin-mocha',
    name: 'Mocha Grid',
    tagline: 'Obsidian charcoal surfaces with crisp lavender, teal & peach highlights',
    monacoTheme: 'codeorbit-mocha',
    swatches: ['#0e0e16', '#cba6f7', '#94e2d5', '#fab387']
  },
  {
    id: 'emerald-terminal',
    name: 'Matrix Terminal',
    tagline: 'Pitch green-black terminal with phosphor neon emerald, cyan & amber',
    monacoTheme: 'codeorbit-emerald',
    swatches: ['#040908', '#00ff88', '#22d3ee', '#ffb800']
  }
];

const THEME_MAP = new Map<ThemeId, ThemeDefinition>(
  THEME_DEFINITIONS.map((item) => [item.id, item])
);

export function isValidThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function getThemeDefinition(themeId: ThemeId): ThemeDefinition {
  return THEME_MAP.get(themeId) ?? THEME_DEFINITIONS[0]!;
}

export function getMonacoThemeId(themeId: ThemeId): string {
  return getThemeDefinition(themeId).monacoTheme;
}

export function getStoredTheme(): ThemeId {
  const raw = safeStorageGet(THEME_STORAGE_KEY);
  return isValidThemeId(raw) ? raw : DEFAULT_THEME_ID;
}

export function applyThemeToDocument(themeId: ThemeId): ThemeId {
  const safeId: ThemeId = isValidThemeId(themeId) ? themeId : DEFAULT_THEME_ID;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = safeId;
  }
  return safeId;
}

export function setStoredTheme(themeId: ThemeId): ThemeId {
  const safeId = applyThemeToDocument(themeId);
  safeStorageSet(THEME_STORAGE_KEY, safeId);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<ThemeId>(THEME_CHANGE_EVENT, { detail: safeId }));
  }
  return safeId;
}

export function initAppTheme(): ThemeId {
  return applyThemeToDocument(getStoredTheme());
}

export function useTheme(): {
  themeId: ThemeId;
  theme: ThemeDefinition;
  monacoTheme: string;
  setTheme: (next: ThemeId) => void;
  themes: readonly ThemeDefinition[];
} {
  const [themeId, setThemeId] = useState<ThemeId>(() => getStoredTheme());

  useEffect(() => {
    applyThemeToDocument(themeId);
  }, [themeId]);

  useEffect(() => {
    const onCustomChange = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (isValidThemeId(detail)) {
        setThemeId(detail);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        setThemeId(isValidThemeId(event.newValue) ? event.newValue : DEFAULT_THEME_ID);
      }
    };
    window.addEventListener(THEME_CHANGE_EVENT, onCustomChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onCustomChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setTheme = useCallback((next: ThemeId) => {
    const applied = setStoredTheme(next);
    setThemeId(applied);
  }, []);

  const theme = getThemeDefinition(themeId);
  return {
    themeId,
    theme,
    monacoTheme: theme.monacoTheme,
    setTheme,
    themes: THEME_DEFINITIONS
  };
}
