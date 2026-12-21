import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';

let configured = false;
let workerFallbackTriggered = false;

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
