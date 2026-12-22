import type { ProjectLanguage, TemplateId } from '@codeorbit/shared';
import type { ReactElement } from 'react';

export interface LanguageColorStyle {
  label: string;
  badgeClass: string;
  accentBarClass: string;
  dotClass: string;
}

const LANGUAGE_STYLE_MAP: Record<string, LanguageColorStyle> = {
  javascript: {
    label: 'JavaScript',
    badgeClass: 'border-amber-400/35 bg-amber-500/15 text-amber-200',
    accentBarClass: 'from-amber-400/80 to-yellow-500/60',
    dotClass: 'bg-amber-400'
  },
  typescript: {
    label: 'TypeScript',
    badgeClass: 'border-sky-400/35 bg-sky-500/15 text-sky-200',
    accentBarClass: 'from-sky-400/80 to-blue-500/60',
    dotClass: 'bg-sky-400'
  },
  python: {
    label: 'Python',
    badgeClass: 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200',
    accentBarClass: 'from-indigo-400/80 to-cyan-400/60',
    dotClass: 'bg-indigo-400'
  },
  java: {
    label: 'Java',
    badgeClass: 'border-rose-400/35 bg-rose-500/15 text-rose-200',
    accentBarClass: 'from-rose-400/80 to-orange-400/60',
    dotClass: 'bg-rose-400'
  },
  cpp: {
    label: 'C++',
    badgeClass: 'border-purple-400/35 bg-purple-500/15 text-purple-200',
    accentBarClass: 'from-purple-400/80 to-fuchsia-500/60',
    dotClass: 'bg-purple-400'
  },
  c: {
    label: 'C',
    badgeClass: 'border-purple-400/35 bg-purple-500/15 text-purple-200',
    accentBarClass: 'from-purple-400/80 to-indigo-400/60',
    dotClass: 'bg-purple-400'
  },
  html: {
    label: 'HTML / Web',
    badgeClass: 'border-orange-400/35 bg-orange-500/15 text-orange-200',
    accentBarClass: 'from-orange-400/80 to-amber-400/60',
    dotClass: 'bg-orange-400'
  },
  css: {
    label: 'CSS',
    badgeClass: 'border-pink-400/35 bg-pink-500/15 text-pink-200',
    accentBarClass: 'from-pink-400/80 to-rose-400/60',
    dotClass: 'bg-pink-400'
  },
  scss: {
    label: 'SCSS',
    badgeClass: 'border-pink-400/35 bg-pink-500/15 text-pink-200',
    accentBarClass: 'from-pink-400/80 to-fuchsia-400/60',
    dotClass: 'bg-pink-400'
  },
  json: {
    label: 'JSON',
    badgeClass: 'border-yellow-400/35 bg-yellow-500/15 text-yellow-200',
    accentBarClass: 'from-yellow-400/80 to-amber-500/60',
    dotClass: 'bg-yellow-400'
  },
  markdown: {
    label: 'Markdown',
    badgeClass: 'border-slate-400/35 bg-slate-500/15 text-slate-200',
    accentBarClass: 'from-slate-400/70 to-slate-500/50',
    dotClass: 'bg-slate-400'
  },
  yaml: {
    label: 'YAML',
    badgeClass: 'border-teal-400/35 bg-teal-500/15 text-teal-200',
    accentBarClass: 'from-teal-400/80 to-cyan-400/60',
    dotClass: 'bg-teal-400'
  },
  shell: {
    label: 'Shell',
    badgeClass: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200',
    accentBarClass: 'from-emerald-400/80 to-teal-400/60',
    dotClass: 'bg-emerald-400'
  },
  sql: {
    label: 'SQL',
    badgeClass: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200',
    accentBarClass: 'from-cyan-400/80 to-blue-400/60',
    dotClass: 'bg-cyan-400'
  }
};

const TEMPLATE_STYLE_MAP: Record<TemplateId, LanguageColorStyle> = {
  'react-vite': {
    label: 'React',
    badgeClass: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
    accentBarClass: 'from-cyan-400 to-sky-500',
    dotClass: 'bg-cyan-400'
  },
  'react-ts': {
    label: 'React TS',
    badgeClass: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
    accentBarClass: 'from-sky-400 to-blue-500',
    dotClass: 'bg-sky-400'
  },
  'nextjs-starter': {
    label: 'Next.js',
    badgeClass: 'border-violet-400/40 bg-violet-500/15 text-violet-200',
    accentBarClass: 'from-violet-400 to-indigo-500',
    dotClass: 'bg-violet-400'
  },
  'vue-vite': {
    label: 'Vue 3',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
    accentBarClass: 'from-emerald-400 to-teal-500',
    dotClass: 'bg-emerald-400'
  },
  'svelte-vite': {
    label: 'Svelte 5',
    badgeClass: 'border-orange-400/40 bg-orange-500/15 text-orange-200',
    accentBarClass: 'from-orange-400 to-rose-500',
    dotClass: 'bg-orange-400'
  },
  'tailwind-html': {
    label: 'HTML + CSS',
    badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    accentBarClass: 'from-amber-400 to-orange-500',
    dotClass: 'bg-amber-400'
  },
  'express-api': {
    label: 'Express',
    badgeClass: 'border-lime-400/40 bg-lime-500/15 text-lime-200',
    accentBarClass: 'from-lime-400 to-emerald-500',
    dotClass: 'bg-lime-400'
  },
  'node-ts-api': {
    label: 'Node TS',
    badgeClass: 'border-blue-400/40 bg-blue-500/15 text-blue-200',
    accentBarClass: 'from-blue-400 to-cyan-500',
    dotClass: 'bg-blue-400'
  },
  'python-fastapi': {
    label: 'FastAPI',
    badgeClass: 'border-teal-400/40 bg-teal-500/15 text-teal-200',
    accentBarClass: 'from-teal-400 to-emerald-500',
    dotClass: 'bg-teal-400'
  },
  'python-flask': {
    label: 'Flask',
    badgeClass: 'border-indigo-400/40 bg-indigo-500/15 text-indigo-200',
    accentBarClass: 'from-indigo-400 to-sky-500',
    dotClass: 'bg-indigo-400'
  },
  'mern-starter': {
    label: 'Fullstack',
    badgeClass: 'border-violet-400/40 bg-violet-500/15 text-violet-200',
    accentBarClass: 'from-violet-400 via-cyan-400 to-emerald-400',
    dotClass: 'bg-violet-400'
  },
  'blank-js': LANGUAGE_STYLE_MAP.javascript!,
  'node-starter': {
    label: 'Node.js',
    badgeClass: 'border-lime-400/40 bg-lime-500/15 text-lime-200',
    accentBarClass: 'from-lime-400 to-green-500',
    dotClass: 'bg-lime-400'
  },
  'python-starter': LANGUAGE_STYLE_MAP.python!,
  'java-starter': LANGUAGE_STYLE_MAP.java!,
  'cpp-starter': LANGUAGE_STYLE_MAP.cpp!,
  'web-html-css-js': LANGUAGE_STYLE_MAP.html!
};

const FALLBACK_STYLE: LanguageColorStyle = {
  label: 'Code',
  badgeClass: 'border-sky-400/35 bg-sky-500/15 text-sky-200',
  accentBarClass: 'from-sky-400 to-violet-400',
  dotClass: 'bg-sky-400'
};

export function getLanguageColorStyle(language: ProjectLanguage | string): LanguageColorStyle {
  return (
    LANGUAGE_STYLE_MAP[language.toLowerCase()] ?? {
      ...FALLBACK_STYLE,
      label: language
    }
  );
}

export function getTemplateColorStyle(
  templateId: TemplateId | string,
  fallbackLanguage?: string
): LanguageColorStyle {
  if (templateId in TEMPLATE_STYLE_MAP) {
    return TEMPLATE_STYLE_MAP[templateId as TemplateId];
  }
  return fallbackLanguage ? getLanguageColorStyle(fallbackLanguage) : FALLBACK_STYLE;
}

export function LanguageBadge({
  language,
  templateId,
  customLabel
}: {
  language: string;
  templateId?: string;
  customLabel?: string;
}): ReactElement {
  const style = templateId
    ? getTemplateColorStyle(templateId, language)
    : getLanguageColorStyle(language);
  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2.5 py-1 font-mono text-xs font-semibold uppercase tracking-[0.06em] ${style.badgeClass}`}
    >
      <span className={`h-2 w-2 ${style.dotClass}`} aria-hidden="true" />
      <span>{customLabel ?? style.label}</span>
    </span>
  );
}
