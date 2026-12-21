import type {
  ProjectLanguage,
  ProjectTemplateSummary,
  TemplateCategory,
  TemplateId
} from '@codeorbit/shared';
import { Box, Code2, Cpu, Globe, Layers, Search, Server, Sparkles, X } from 'lucide-react';
import { type FormEvent, type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { safeStorageGet, safeStorageSet } from '../../lib/offlineBuffer';
import { Button } from '../../shared-ui/Primitives';

type FilterTab = 'popular' | TemplateCategory;

const RECENT_STORAGE_KEY = 'codeorbit:recent-templates';

const BADGE_STYLES: Record<string, string> = {
  REACT: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  TSX: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  NEXT: 'bg-slate-200/15 text-white border-slate-400/40',
  VUE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  SVELTE: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  HTML: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  WEB: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  NODE: 'bg-lime-500/20 text-lime-300 border-lime-500/40',
  'TS API': 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  FASTAPI: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
  FLASK: 'bg-slate-500/25 text-slate-200 border-slate-500/40',
  FULLSTACK: 'bg-violet-500/20 text-violet-300 border-violet-500/40',
  JS: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  ESM: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/40',
  PY: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
  JAVA: 'bg-red-500/20 text-red-300 border-red-500/40',
  'C++': 'bg-purple-500/20 text-purple-300 border-purple-500/40'
};

const FILTER_TABS: ReadonlyArray<{ id: FilterTab; label: string; icon: ReactElement }> = [
  {
    id: 'popular',
    label: 'Popular',
    icon: <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
  },
  { id: 'frontend', label: 'Frontend', icon: <Globe className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'backend', label: 'Backend', icon: <Server className="h-3.5 w-3.5" aria-hidden="true" /> },
  {
    id: 'fullstack',
    label: 'Fullstack',
    icon: <Layers className="h-3.5 w-3.5" aria-hidden="true" />
  },
  {
    id: 'languages',
    label: 'Languages',
    icon: <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
  },
  { id: 'web', label: 'Browser', icon: <Box className="h-3.5 w-3.5" aria-hidden="true" /> }
];

function loadRecentTemplateIds(): TemplateId[] {
  const raw = safeStorageGet(RECENT_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? (parsed.filter((v) => typeof v === 'string') as TemplateId[])
      : [];
  } catch {
    return [];
  }
}

function saveRecentTemplateId(id: TemplateId): void {
  const prev = loadRecentTemplateIds().filter((x) => x !== id);
  safeStorageSet(RECENT_STORAGE_KEY, JSON.stringify([id, ...prev].slice(0, 4)));
}

export interface CreateSandboxModalProps {
  templates: ProjectTemplateSummary[];
  isSubmitting: boolean;
  onClose: () => void;
  onCreate: (payload: {
    name: string;
    language: ProjectLanguage;
    template: TemplateId;
    visibility: 'private' | 'public';
  }) => void;
}

export function CreateSandboxModal({
  templates,
  isSubmitting,
  onClose,
  onCreate
}: CreateSandboxModalProps): ReactElement {
  const [activeTab, setActiveTab] = useState<FilterTab>('popular');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<TemplateId>(() => templates[0]?.id ?? 'react-vite');
  const [projectName, setProjectName] = useState('');
  const [visibility, setVisibility] = useState<'private' | 'public'>('private');
  const [recentIds] = useState<TemplateId[]>(() => loadRecentTemplateIds());
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const byId = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const selectedTemplate = byId.get(selectedId) ?? templates[0] ?? null;

  const recentTemplates = useMemo(
    () =>
      recentIds
        .map((id) => byId.get(id))
        .filter((t): t is ProjectTemplateSummary => t !== undefined),
    [byId, recentIds]
  );

  const visibleTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return templates.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.language.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    }
    if (activeTab === 'popular') {
      return templates.filter((t) => t.popular);
    }
    return templates.filter((t) => t.category === activeTab);
  }, [activeTab, search, templates]);

  const submitTemplate = (tpl: ProjectTemplateSummary, customName?: string) => {
    saveRecentTemplateId(tpl.id);
    const defaultSlug = tpl.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    onCreate({
      name: (customName ?? projectName).trim() || `${defaultSlug || 'sandbox'}-app`,
      language: tpl.language,
      template: tpl.id,
      visibility
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedTemplate) return;
    submitTemplate(selectedTemplate);
  };

  const renderCard = (tpl: ProjectTemplateSummary) => {
    const active = tpl.id === selectedTemplate?.id;
    const badgeTone = BADGE_STYLES[tpl.badge] ?? 'bg-slate-800 text-slate-200 border-slate-700';

    return (
      <button
        key={tpl.id}
        type="button"
        onClick={() => setSelectedId(tpl.id)}
        onDoubleClick={() => submitTemplate(tpl)}
        className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
          active
            ? 'border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/50'
            : 'border-slate-800 bg-slate-950/80 hover:border-slate-600 hover:bg-slate-900'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide ${badgeTone}`}
            >
              {tpl.badge}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
              {tpl.runtime === 'sandbox' ? (
                <>
                  <Cpu className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                  <span>{tpl.defaultPort ? `:${tpl.defaultPort}` : 'VM'}</span>
                </>
              ) : (
                <>
                  <Globe className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  <span>Browser</span>
                </>
              )}
            </span>
          </div>
          <p className="mt-2.5 text-sm font-semibold text-white">{tpl.name}</p>
          <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-400">
            {tpl.description}
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between text-[10px] text-slate-500">
          <span>CodeOrbit Official</span>
          <span>{tpl.fileCount} files</span>
        </div>
      </button>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Sandbox"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0d111a] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-white">Create Sandbox</h2>
            <p className="text-xs text-slate-400">
              Pick a framework, backend API, or language runtime — runs live in Firecracker VM
            </p>
          </div>
          <button
            type="button"
            aria-label="Close create modal"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Category Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 px-6 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearch('');
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.id && !search
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search
              className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              aria-label="Search templates"
              placeholder="Search templates... (press /)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
          </div>
        </div>

        {/* Scrollable Gallery Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {!search && recentTemplates.length > 0 ? (
            <div>
              <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Recently Used
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {recentTemplates.map(renderCard)}
              </div>
            </div>
          ) : null}

          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {search
                  ? `Search results (${visibleTemplates.length})`
                  : (FILTER_TABS.find((t) => t.id === activeTab)?.label ?? 'Templates')}
              </h3>
              <span className="text-[11px] text-slate-500">
                Tip: double-click any card to launch immediately
              </span>
            </div>

            {visibleTemplates.length === 0 ? (
              <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                No templates matched "{search}". Try searching "react", "next", "vue", "express",
                "fastapi", or "python".
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {visibleTemplates.map(renderCard)}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Launch Bar */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-950/90 px-6 py-3.5"
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
            <input
              aria-label="Workspace name"
              placeholder={
                selectedTemplate ? `Name (default: ${selectedTemplate.id})` : 'Workspace name'
              }
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="min-w-[200px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <select
              aria-label="Visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'private' | 'public')}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="private">Private</option>
              <option value="public">Public</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={!selectedTemplate || isSubmitting}>
              {isSubmitting
                ? 'Creating...'
                : selectedTemplate
                  ? `Create ${selectedTemplate.name}`
                  : 'Create Sandbox'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
