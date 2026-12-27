import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, ExternalLink, Search, Trash2 } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/apiClient';
import {
  addBookmark,
  deleteBookmark,
  fetchBookmarks,
  fetchDocsCatalog
} from '../../services/devtoolsApi';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { LanguageBadge } from '../../shared-ui/LanguageBadge';
import { AppLayout } from '../../shared-ui/Layouts';
import { EmptyState, ErrorState } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

const LANGUAGES = [
  'javascript',
  'typescript',
  'python',
  'java',
  'cpp',
  'html',
  'css',
  'database',
  'git',
  'security',
  'devops'
];

export default function DocsHubPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [search, setSearch] = useState('');
  const [language, setLanguage] = useState('');

  const docsQuery = useQuery({
    queryKey: ['docs-catalog', search, language],
    queryFn: () =>
      fetchDocsCatalog({
        q: search.trim() || undefined,
        language: language || undefined
      })
  });

  const bookmarksQuery = useQuery({
    queryKey: ['docs-bookmarks'],
    queryFn: fetchBookmarks
  });

  const addBookmarkMutation = useMutation({
    mutationFn: addBookmark,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['docs-bookmarks'] });
      void queryClient.invalidateQueries({ queryKey: ['docs-catalog'] });
      pushToast('Bookmarked documentation link.', 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not save bookmark.', 'error');
    }
  });

  const removeBookmarkMutation = useMutation({
    mutationFn: deleteBookmark,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['docs-bookmarks'] });
      void queryClient.invalidateQueries({ queryKey: ['docs-catalog'] });
      pushToast('Removed bookmark.', 'info');
    }
  });

  const docs = docsQuery.data?.docs ?? [];
  const bookmarks = bookmarksQuery.data?.bookmarks ?? [];

  return (
    <AppLayout userName={user?.name} onLogout={() => logoutMutation.mutate(false)}>
      <div className="space-y-6">
        <div className="co-corner-frame border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 sm:p-6">
          <span className="co-section-tag">/01 OFFICIAL_DOCUMENTATION</span>
          <h1 className="co-font-display mt-1 text-2xl font-bold uppercase tracking-tight text-white sm:text-4xl">
            Developer Docs Hub
          </h1>
          <p className="mt-1.5 font-mono text-xs text-slate-300 sm:text-sm">
            Curated official reference links with original summaries — always opens authoritative
            upstream documentation.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Curated Catalog */}
          <section className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5 lg:col-span-2">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  aria-label="Search documentation"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="SEARCH JAVASCRIPT, PYTHON, MONGODB, GIT, OWASP..."
                  className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] py-2.5 pl-9 pr-3 font-mono text-sm text-white focus:border-[var(--co-accent)] focus:outline-none"
                />
              </div>
              <select
                aria-label="Filter by topic"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3.5 py-2.5 font-mono text-sm uppercase text-slate-200 sm:w-auto"
              >
                <option value="">All languages &amp; topics</option>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4">
              {docsQuery.isLoading ? (
                <DelayedSkeleton lines={6} />
              ) : docsQuery.isError ? (
                <ErrorState
                  title="Could not load docs catalog"
                  message="Unable to fetch documentation links."
                  onRetry={() => void docsQuery.refetch()}
                />
              ) : docs.length === 0 ? (
                <EmptyState
                  title="No matching references"
                  description="Try broadening your search keywords or topic filter."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {docs.map((doc) => (
                    <article
                      key={doc.docKey}
                      className="flex flex-col justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-4 transition hover:border-[var(--co-accent)]"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-white hover:text-[var(--co-accent)] hover:underline"
                          >
                            <span>{doc.title}</span>
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            aria-label={`Bookmark ${doc.title}`}
                            onClick={() =>
                              addBookmarkMutation.mutate({
                                docKey: doc.docKey,
                                title: doc.title,
                                url: doc.url
                              })
                            }
                            className="text-slate-400 hover:text-[var(--co-accent)]"
                          >
                            {doc.bookmarked ? (
                              <BookmarkCheck className="h-5 w-5 text-[var(--co-accent)]" />
                            ) : (
                              <Bookmark className="h-5 w-5" />
                            )}
                          </button>
                        </div>
                        <p className="mt-2 text-sm leading-relaxed text-slate-300">{doc.summary}</p>
                      </div>
                      <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[var(--co-border)] pt-3 font-mono text-xs">
                        <LanguageBadge language={doc.language} />
                        <span className="uppercase text-slate-500">{doc.category}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Saved Bookmarks */}
          <aside className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5">
            <span className="co-section-tag">/02 SAVED</span>
            <h2 className="mt-1 font-mono text-sm font-bold uppercase text-white">
              Your Bookmarks
            </h2>
            {bookmarksQuery.isLoading ? (
              <DelayedSkeleton lines={4} />
            ) : bookmarks.length === 0 ? (
              <p className="mt-3 font-mono text-xs text-slate-400">
                Click the bookmark icon on any documentation card to pin quick references here.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 font-mono text-xs">
                {bookmarks.map((bm) => (
                  <li
                    key={bm.id}
                    className="flex items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3 py-2"
                  >
                    <a
                      href={bm.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-[var(--co-accent)] hover:underline"
                    >
                      {bm.title}
                    </a>
                    <button
                      type="button"
                      aria-label={`Remove ${bm.title}`}
                      onClick={() => removeBookmarkMutation.mutate(bm.id)}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}
