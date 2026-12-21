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
    name: 'Orbit Aurora',
    tagline: 'Deep midnight slate with subtle cyan, violet & emerald accents',
    monacoTheme: 'codeorbit-aurora',
    swatches: ['#090d1a', '#38bdf8', '#a78bfa', '#34d399']
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    tagline: 'Indigo dark canvas with electric blue, magenta & mint highlights',
    monacoTheme: 'codeorbit-tokyo',
    swatches: ['#13141f', '#7aa2f7', '#bb9af7', '#73daca']
  },
  {
    id: 'catppuccin-mocha',
    name: 'Catppuccin Mocha',
    tagline: 'Warm charcoal surfaces with soft lavender, mauve & teal tones',
    monacoTheme: 'codeorbit-mocha',
    swatches: ['#181825', '#b4befe', '#cba6f7', '#94e2d5']
  },
  {
    id: 'emerald-terminal',
    name: 'Emerald Terminal',
    tagline: 'Obsidian dark workspace with crisp emerald, cyan & warm amber',
    monacoTheme: 'codeorbit-emerald',
    swatches: ['#07100e', '#10b981', '#22d3ee', '#f59e0b']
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
