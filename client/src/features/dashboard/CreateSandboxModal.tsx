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
import { Select } from '../../shared-ui/Select';

type FilterTab = 'popular' | TemplateCategory;

const RECENT_STORAGE_KEY = 'codeorbit:recent-templates';

const BADGE_STYLES: Record<string, string> = {
  REACT: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/50',
  TSX: 'bg-sky-500/15 text-sky-300 border-sky-500/50',
  NEXT: 'bg-slate-200/10 text-white border-slate-400/50',
  VUE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/50',
  SVELTE: 'bg-orange-500/15 text-orange-300 border-orange-500/50',
  HTML: 'bg-amber-500/15 text-amber-300 border-amber-500/50',
  WEB: 'bg-amber-500/15 text-amber-300 border-amber-500/50',
  NODE: 'bg-lime-500/15 text-lime-300 border-lime-500/50',
  'TS API': 'bg-blue-500/15 text-blue-300 border-blue-500/50',
  FASTAPI: 'bg-teal-500/15 text-teal-300 border-teal-500/50',
  FLASK: 'bg-slate-500/20 text-slate-200 border-slate-500/50',
  FULLSTACK: 'bg-violet-500/15 text-violet-300 border-violet-500/50',
  JS: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/50',
  ESM: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/50',
  PY: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/50',
  JAVA: 'bg-rose-500/15 text-rose-300 border-rose-500/50',
  'C++': 'bg-purple-500/15 text-purple-300 border-purple-500/50'
};

const FILTER_TABS: ReadonlyArray<{ id: FilterTab; label: string; icon: ReactElement }> = [
  {
    id: 'popular',
    label: 'Popular',
    icon: <Sparkles className="h-4 w-4" aria-hidden="true" />
  },
  { id: 'frontend', label: 'Frontend', icon: <Globe className="h-4 w-4" aria-hidden="true" /> },
  { id: 'backend', label: 'Backend', icon: <Server className="h-4 w-4" aria-hidden="true" /> },
  {
    id: 'fullstack',
    label: 'Fullstack',
    icon: <Layers className="h-4 w-4" aria-hidden="true" />
  },
  {
    id: 'languages',
    label: 'Languages',
    icon: <Code2 className="h-4 w-4" aria-hidden="true" />
  },
  { id: 'web', label: 'Browser', icon: <Box className="h-4 w-4" aria-hidden="true" /> }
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
    const badgeTone =
      BADGE_STYLES[tpl.badge] ??
      'bg-[var(--co-bg-elevated)] text-slate-200 border-[var(--co-border-strong)]';

    return (
      <button
        key={tpl.id}
        type="button"
        onClick={() => setSelectedId(tpl.id)}
        onDoubleClick={() => submitTemplate(tpl)}
        className={`group flex flex-col justify-between border p-3.5 text-left transition ${
          active
            ? 'border-[var(--co-accent)] bg-[var(--co-accent)]/10 ring-1 ring-[var(--co-accent)]'
            : 'border-[var(--co-border)] bg-[var(--co-bg-canvas)] hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)]'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center border px-2.5 py-0.5 font-mono text-xs font-bold tracking-wide uppercase ${badgeTone}`}
            >
              {tpl.badge}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-300">
              {tpl.runtime === 'sandbox' ? (
                <>
                  <Cpu className="h-3.5 w-3.5 text-[var(--co-accent)]" aria-hidden="true" />
                  <span>{tpl.defaultPort ? `:${tpl.defaultPort}` : 'VM'}</span>
                </>
              ) : (
                <>
                  <Globe className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>WEB</span>
                </>
              )}
            </span>
          </div>
          <p className="mt-3 font-mono text-sm font-bold uppercase text-white">{tpl.name}</p>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-300">
            {tpl.description}
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-[var(--co-border)] pt-2 font-mono text-xs text-slate-500">
          <span>OFFICIAL</span>
          <span>{tpl.fileCount} FILES</span>
        </div>
      </button>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Sandbox"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        className="co-corner-frame flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] shadow-2xl sm:max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-4 py-3 sm:items-center sm:px-6 sm:py-4">
          <div className="min-w-0">
            <p className="co-section-tag">// PROVISION_MICROVM</p>
            <h2 className="co-font-display mt-1 text-xl font-bold uppercase text-white sm:text-2xl">
              Create Sandbox
            </h2>
            <p className="font-mono text-xs text-slate-300 sm:text-sm">
              Pick a framework, backend API, or language runtime — boots live in Firecracker VM
            </p>
          </div>
          <button
            type="button"
            aria-label="Close create modal"
            onClick={onClose}
            className="shrink-0 border border-[var(--co-border-strong)] p-2 text-slate-300 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Category Tabs + Search */}
        <div className="flex flex-col gap-2.5 border-b border-[var(--co-border)] px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-3.5">
          <div className="co-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:pb-0">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setSearch('');
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 border px-3 py-2 font-mono text-xs font-semibold uppercase tracking-wider transition sm:px-3.5 ${
                  activeTab === tab.id && !search
                    ? 'border-[var(--co-accent)] bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                    : 'border-[var(--co-border)] bg-[var(--co-bg-canvas)] text-slate-200 hover:border-[var(--co-border-strong)] hover:text-white'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:min-w-[230px] sm:max-w-xs sm:flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              aria-label="Search templates"
              placeholder="SEARCH TEMPLATES... (/)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] py-2 pl-9 pr-3 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[var(--co-accent)] focus:outline-none"
            />
          </div>
        </div>

        {/* Scrollable Gallery Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {!search && recentTemplates.length > 0 ? (
            <div>
              <h3 className="mb-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--co-accent)]">
                // RECENTLY_USED
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {recentTemplates.map(renderCard)}
              </div>
            </div>
          ) : null}

          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                {search
                  ? `SEARCH_RESULTS (${visibleTemplates.length})`
                  : (
                      FILTER_TABS.find((t) => t.id === activeTab)?.label ?? 'Templates'
                    ).toUpperCase()}
              </h3>
              <span className="font-mono text-[10px] text-slate-500">
                DOUBLE-CLICK ANY CARD TO LAUNCH
              </span>
            </div>

            {visibleTemplates.length === 0 ? (
              <p className="border border-dashed border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] p-6 text-center font-mono text-xs text-slate-400">
                No templates matched &ldquo;{search}&rdquo;. Try searching &ldquo;react&rdquo;,
                &ldquo;next&rdquo;, &ldquo;vue&rdquo;, &ldquo;express&rdquo;, &ldquo;fastapi&rdquo;,
                or &ldquo;python&rdquo;.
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
          className="flex flex-col gap-2.5 border-t border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-3.5"
        >
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
            <input
              aria-label="Workspace name"
              placeholder={
                selectedTemplate ? `NAME (DEFAULT: ${selectedTemplate.id})` : 'WORKSPACE NAME'
              }
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full min-w-0 flex-1 border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-3.5 py-2 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[var(--co-accent)] focus:outline-none sm:min-w-[200px]"
            />
            <Select
              ariaLabel="Visibility"
              value={visibility}
              onChange={(v) => setVisibility(v as 'private' | 'public')}
              className="w-full bg-[var(--co-bg-surface)] text-sm uppercase sm:w-36"
              menuMinWidth={140}
              options={[
                { value: 'private', label: 'Private' },
                { value: 'public', label: 'Public' }
              ]}
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="flex-1 sm:flex-none"
              disabled={!selectedTemplate || isSubmitting}
            >
              {isSubmitting
                ? 'PROVISIONING...'
                : selectedTemplate
                  ? `CREATE ${selectedTemplate.name} ↗`
                  : 'CREATE SANDBOX'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
