import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import type { ActiveExtensionSnippet, ActiveExtensionTheme } from '../extensionRuntime';

let configured = false;
let workerFallbackTriggered = false;
let themesRegistered = false;

/**
 * Registers CodeOrbit's 4 synchronized developer color themes on Monaco Editor
 * (kept inside the lazy Monaco module so Landing/Dashboard bundles stay small).
 */
export function registerCodeOrbitMonacoThemes(): void {
  if (themesRegistered) return;
  themesRegistered = true;

  monaco.editor.defineTheme('codeorbit-aurora', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '5a6577', fontStyle: 'italic' },
      { token: 'keyword', foreground: '00f0ff' },
      { token: 'string', foreground: 'c8ff00' },
      { token: 'number', foreground: 'ffb800' },
      { token: 'type', foreground: '67e8f9' },
      { token: 'function', foreground: 'f4f6f8' }
    ],
    colors: {
      'editor.background': '#07090b',
      'editor.foreground': '#f4f6f8',
      'editor.lineHighlightBackground': '#11151b',
      'editorLineNumber.foreground': '#475261',
      'editorLineNumber.activeForeground': '#c8ff00',
      'editor.selectionBackground': '#c8ff0030',
      'editorCursor.foreground': '#c8ff00'
    }
  });

  monaco.editor.defineTheme('codeorbit-tokyo', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '565f89', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'bb9af7' },
      { token: 'string', foreground: '9ece6a' },
      { token: 'number', foreground: 'ff9e64' },
      { token: 'type', foreground: '7dcfff' },
      { token: 'function', foreground: '7aa2f7' }
    ],
    colors: {
      'editor.background': '#1a1b26',
      'editor.foreground': '#c0caf5',
      'editor.lineHighlightBackground': '#24283b',
      'editorLineNumber.foreground': '#565f89',
      'editorLineNumber.activeForeground': '#7aa2f7',
      'editor.selectionBackground': '#7aa2f733',
      'editorCursor.foreground': '#bb9af7'
    }
  });

  monaco.editor.defineTheme('codeorbit-mocha', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6c7086', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'cba6f7' },
      { token: 'string', foreground: 'a6e3a1' },
      { token: 'number', foreground: 'fab387' },
      { token: 'type', foreground: '94e2d5' },
      { token: 'function', foreground: '89b4fa' }
    ],
    colors: {
      'editor.background': '#1e1e2e',
      'editor.foreground': '#cdd6f4',
      'editor.lineHighlightBackground': '#28283d',
      'editorLineNumber.foreground': '#585b70',
      'editorLineNumber.activeForeground': '#b4befe',
      'editor.selectionBackground': '#b4befe33',
      'editorCursor.foreground': '#f5e0dc'
    }
  });

  monaco.editor.defineTheme('codeorbit-emerald', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '4b6b63', fontStyle: 'italic' },
      { token: 'keyword', foreground: '34d399' },
      { token: 'string', foreground: 'fbbf24' },
      { token: 'number', foreground: '22d3ee' },
      { token: 'type', foreground: '5eead4' },
      { token: 'function', foreground: '6ee7b7' }
    ],
    colors: {
      'editor.background': '#091512',
      'editor.foreground': '#ecfdf5',
      'editor.lineHighlightBackground': '#112520',
      'editorLineNumber.foreground': '#3e5e56',
      'editorLineNumber.activeForeground': '#10b981',
      'editor.selectionBackground': '#10b98133',
      'editorCursor.foreground': '#22d3ee'
    }
  });
}

/**
 * Explicit Monaco web-worker configuration for Vite (Gap G21) with main-thread fallback
 * reporting if CSP/worker initialization fails (EC-082).
 */
export function setupMonacoEnvironment(): { workerFallback: boolean } {
  if (!configured && typeof self !== 'undefined') {
    configured = true;
    const globalSelf = self as typeof globalThis & {
      MonacoEnvironment?: { getWorker: (_moduleId: string, label: string) => Worker };
    };

    globalSelf.MonacoEnvironment = {
      getWorker(_moduleId: string, label: string): Worker {
        try {
          if (label === 'json') return new jsonWorker();
          if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
          if (label === 'html' || label === 'handlebars' || label === 'razor')
            return new htmlWorker();
          if (label === 'typescript' || label === 'javascript') return new tsWorker();
          return new editorWorker();
        } catch (err) {
          if (!workerFallbackTriggered) {
            workerFallbackTriggered = true;
            console.warn('Monaco worker failed to load; falling back to main thread (EC-082)', err);
          }
          throw err;
        }
      }
    };

    loader.config({ monaco });
    registerCodeOrbitMonacoThemes();
  }
  return { workerFallback: workerFallbackTriggered };
}

export function detectMonacoLanguage(filePath: string): string {
  const lower = filePath.toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  const map: Record<string, string> = {
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    py: 'python',
    java: 'java',
    cpp: 'cpp',
    cc: 'cpp',
    cxx: 'cpp',
    hpp: 'cpp',
    h: 'cpp',
    c: 'c',
    html: 'html',
    htm: 'html',
    css: 'css',
    scss: 'scss',
    json: 'json',
    md: 'markdown',
    xml: 'xml',
    yml: 'yaml',
    yaml: 'yaml',
    sh: 'shell',
    sql: 'sql'
  };
  return map[ext] ?? 'plaintext';
}

export function hasVeryLongLine(content: string, threshold = 10_000): boolean {
  const lines = content.split(/\r?\n/);
  return lines.some((l) => l.length > threshold);
}

const KNOWN_SNIPPET_LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'java',
  'cpp',
  'c',
  'html',
  'css',
  'scss',
  'json',
  'markdown',
  'sql',
  'shell'
] as const;

/**
 * Registers validated declarative extension themes on Monaco Editor (EC-088 safe hex palettes).
 */
export function registerExtensionMonacoThemes(themes: readonly ActiveExtensionTheme[]): void {
  for (const t of themes) {
    monaco.editor.defineTheme(t.monacoThemeId, {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'keyword', foreground: t.accent.replace('#', '') },
        { token: 'type', foreground: t.accent.replace('#', '') }
      ],
      colors: {
        'editor.background': t.background,
        'editor.foreground': t.foreground,
        'editor.selectionBackground': t.selection,
        'editorCursor.foreground': t.accent,
        'editorLineNumber.activeForeground': t.accent
      }
    });
  }
}

/**
 * Registers installed extension snippets as native Monaco autocomplete items and returns
 * a dispose function so uninstalling/updating extensions never leaks duplicate completions.
 */
export function syncMonacoExtensionSnippets(
  snippets: readonly ActiveExtensionSnippet[]
): () => void {
  const byLanguage = new Map<string, ActiveExtensionSnippet[]>();

  for (const snip of snippets) {
    const targets = snip.language === '*' ? [...KNOWN_SNIPPET_LANGUAGES] : [snip.language];
    for (const lang of targets) {
      const list = byLanguage.get(lang) ?? [];
      list.push(snip);
      byLanguage.set(lang, list);
    }
  }

  const disposables: monaco.IDisposable[] = [];
  for (const [lang, items] of byLanguage.entries()) {
    const provider = monaco.languages.registerCompletionItemProvider(lang, {
      provideCompletionItems(model, position) {
        const word = model.getWordUntilPosition(position);
        const range: monaco.IRange = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn
        };
        return {
          suggestions: items.map((item) => ({
            label: item.prefix,
            kind: monaco.languages.CompletionItemKind.Snippet,
            detail: `${item.extensionName} — ${item.description}`,
            documentation: item.body,
            insertText: item.body,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range
          }))
        };
      }
    });
    disposables.push(provider);
  }

  return () => {
    for (const d of disposables) {
      d.dispose();
    }
  };
}

/**
 * Inserts snippet or command text cleanly at the active Monaco cursor / selection.
 */
export function insertTextAtEditorCursor(
  editor: monaco.editor.IStandaloneCodeEditor | null,
  text: string
): boolean {
  if (!editor) return false;
  const selection = editor.getSelection();
  if (!selection) return false;
  editor.executeEdits('codeorbit-extension', [
    {
      range: selection,
      text,
      forceMoveMarkers: true
    }
  ]);
  editor.focus();
  return true;
}
