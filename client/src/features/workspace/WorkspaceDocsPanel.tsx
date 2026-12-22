import type { FileRecord } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Bookmark, BookmarkCheck, ExternalLink, Search, Sparkles } from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getContextualWorkspaceDocs } from '../../lib/officialDocs';
import { ApiClientError } from '../../services/apiClient';
import { addBookmark, fetchBookmarks } from '../../services/devtoolsApi';
import { useToast } from '../../shared-ui/ToastProvider';

export interface WorkspaceDocsPanelProps {
  projectLanguage: string;
  template: string;
  activeFilePath: string | null;
  files: FileRecord[];
}

export function WorkspaceDocsPanel({
  projectLanguage,
  template,
  activeFilePath,
  files
}: WorkspaceDocsPanelProps): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [query, setQuery] = useState('');

  const bookmarksQuery = useQuery({
    queryKey: ['docs-bookmarks'],
    queryFn: fetchBookmarks,
    staleTime: 60_000
  });

  const bookmarkedUrls = useMemo(
    () => new Set((bookmarksQuery.data?.bookmarks ?? []).map((b) => b.url)),
    [bookmarksQuery.data?.bookmarks]
  );

  const bookmarkMutation = useMutation({
    mutationFn: addBookmark,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['docs-bookmarks'] });
      pushToast('Saved official doc to your Docs Hub bookmarks.', 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not save bookmark.', 'error');
    }
  });

  const { recommended, all } = useMemo(
    () =>
      getContextualWorkspaceDocs({
        projectLanguage,
        template,
        activeFilePath,
        files
      }),
    [activeFilePath, files, projectLanguage, template]
  );

  const recommendedIds = useMemo(() => new Set(recommended.map((d) => d.id)), [recommended]);

  const filteredAll = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = q ? all : all.filter((d) => !recommendedIds.has(d.id));
    if (!q) return base;
    return base.filter(
      (d) =>
        d.title.toLowerCase().includes(q) ||
        d.source.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q)
    );
  }, [all, query, recommendedIds]);

  const renderDocCard = (doc: (typeof all)[number]) => {
    const isBookmarked = bookmarkedUrls.has(doc.url);
    return (
      <div
        key={doc.id}
        className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2.5 transition hover:border-[var(--co-accent)]"
      >
        <div className="flex items-start justify-between gap-1.5">
          <a
            href={doc.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-slate-100 hover:text-[var(--co-accent)] hover:underline"
          >
            <span>{doc.title}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
          <button
            type="button"
            aria-label={`Bookmark ${doc.title}`}
            title={isBookmarked ? 'Saved in Docs Hub' : 'Save to Docs Hub bookmarks'}
            onClick={() =>
              bookmarkMutation.mutate({
                docKey: `ws-${doc.id}`,
                title: doc.title,
                url: doc.url
              })
            }
            className={`shrink-0 p-1 ${
              isBookmarked
                ? 'text-[var(--co-accent)]'
                : 'text-slate-500 hover:bg-[var(--co-bg-elevated)] hover:text-white'
            }`}
          >
            {isBookmarked ? (
              <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
        <div className="mt-1 flex items-center gap-1.5">
          <span
            className={`border px-1.5 py-0.5 font-mono text-[10px] font-medium ${doc.accentClass}`}
          >
            {doc.source}
          </span>
          <span className="text-[10px] text-slate-500">{doc.category}</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{doc.summary}</p>
      </div>
    );
  };

  return (
    <aside
      aria-label="Official documentation sidebar"
      className="flex h-full flex-col border-r border-[var(--co-border)] bg-[var(--co-bg-surface)] text-xs"
    >
      <div className="flex items-center justify-between border-b border-[var(--co-border)] px-3 py-2 font-mono">
        <div className="flex items-center gap-1.5 font-bold uppercase text-white">
          <BookOpen className="h-3.5 w-3.5 text-[var(--co-accent)]" aria-hidden="true" />
          <span>Official Docs</span>
        </div>
        <Link to="/docs" className="text-[11px] text-[var(--co-accent)] hover:underline">
          Full Hub ↗
        </Link>
      </div>

      <div className="border-b border-[var(--co-border)] p-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
            aria-hidden="true"
          />
          <input
            aria-label="Search official docs"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="FILTER REACT, MDN, PYTHON..."
            className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] py-1.5 pl-8 pr-2.5 font-mono text-xs text-white placeholder:text-slate-600 focus:border-[var(--co-accent)] focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-2.5">
        {!query.trim() ? (
          <div>
            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-emerald-300 uppercase">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              <span>For {activeFilePath ? activeFilePath.split('/').pop() : 'This Project'}</span>
            </div>
            <div className="space-y-2">{recommended.map(renderDocCard)}</div>
          </div>
        ) : null}

        <div>
          <div className="mb-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            {query.trim() ? `Matches (${filteredAll.length})` : 'More Official References'}
          </div>
          {filteredAll.length === 0 ? (
            <p className="border border-dashed border-[var(--co-border-strong)] p-3 text-center font-mono text-[11px] text-slate-500">
              No docs matched &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="space-y-2">{filteredAll.map(renderDocCard)}</div>
          )}
        </div>
      </div>
    </aside>
  );
}
