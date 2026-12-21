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
        <div>
          <h1 className="text-2xl font-bold text-white">Developer Docs Hub</h1>
          <p className="mt-1 text-sm text-slate-400">
            Curated official reference links with original summaries — always opens authoritative
            upstream documentation.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Curated Catalog */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  aria-label="Search documentation"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search JavaScript, Python, MongoDB, Git, OWASP..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white"
                />
              </div>
              <select
                aria-label="Filter by topic"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
              >
                <option value="">All languages & topics</option>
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
                      className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <a
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-semibold text-sky-400 hover:underline"
                          >
                            <span>{doc.title}</span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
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
                            className="text-slate-400 hover:text-sky-400"
                          >
                            {doc.bookmarked ? (
                              <BookmarkCheck className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <Bookmark className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        <p className="mt-1.5 text-xs text-slate-300">{doc.summary}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
                          {doc.language}
                        </span>
                        <span className="text-slate-500">{doc.category}</span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Saved Bookmarks */}
          <aside className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-base font-semibold text-white">Your Bookmarks</h2>
            {bookmarksQuery.isLoading ? (
              <DelayedSkeleton lines={4} />
            ) : bookmarks.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                Click the bookmark icon on any documentation card to pin quick references here.
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-xs">
                {bookmarks.map((bm) => (
                  <li
                    key={bm.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2"
                  >
                    <a
                      href={bm.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-sky-400 hover:underline"
                    >
                      {bm.title}
                    </a>
                    <button
                      type="button"
                      aria-label={`Remove ${bm.title}`}
                      onClick={() => removeBookmarkMutation.mutate(bm.id)}
                      className="text-slate-500 hover:text-red-400"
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
