import { DSA_DIFFICULTIES, DSA_TOPICS, type DsaDifficulty, type DsaTopic } from '@codeorbit/shared';
import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, Flame, Search, Sparkles } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/apiClient';
import { fetchPracticeDashboard, fetchPracticeProblems } from '../../services/practiceApi';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { AppLayout } from '../../shared-ui/Layouts';
import { EmptyState, ErrorState } from '../../shared-ui/Primitives';

function difficultyBadge(diff: DsaDifficulty): string {
  if (diff === 'easy') return 'bg-emerald-950 text-emerald-300 border-emerald-800';
  if (diff === 'medium') return 'bg-amber-950 text-amber-300 border-amber-800';
  return 'bg-red-950 text-red-300 border-red-800';
}

export default function PracticeDashboardPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const [topicFilter, setTopicFilter] = useState<DsaTopic | ''>('');
  const [difficultyFilter, setDifficultyFilter] = useState<DsaDifficulty | ''>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'solved' | 'unsolved'>('all');
  const [search, setSearch] = useState('');

  const dashboardQuery = useQuery({
    queryKey: ['practice-dashboard'],
    queryFn: () => fetchPracticeDashboard()
  });

  const problemsQuery = useQuery({
    queryKey: ['practice-problems', topicFilter, difficultyFilter, statusFilter, search],
    queryFn: () =>
      fetchPracticeProblems({
        topic: topicFilter || undefined,
        difficulty: difficultyFilter || undefined,
        status: statusFilter,
        search
      })
  });

  const dash = dashboardQuery.data;
  const problems = problemsQuery.data?.problems ?? [];

  return (
    <AppLayout userName={user?.name} onLogout={() => logoutMutation.mutate(false)}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-white">DSA Practice Arena</h1>
            <p className="mt-1 text-sm text-slate-400">
              Original CC-BY-4.0 algorithmic challenges with deterministic sandbox judging.
            </p>
          </div>
          {dash ? (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
                <Award className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span className="font-semibold text-white">
                  {dash.solvedCount} / {dash.totalProblems}
                </span>
                <span className="text-slate-400">solved</span>
              </div>
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
                <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span className="font-semibold text-white">{dash.streakDays}</span>
                <span className="text-slate-400">day streak</span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Daily Four Recommendations + Difficulty / Topic Progress */}
        {dashboardQuery.isLoading ? (
          <DelayedSkeleton lines={5} />
        ) : dashboardQuery.isError ? (
          <ErrorState
            title="Could not load practice summary"
            message={
              dashboardQuery.error instanceof ApiClientError
                ? dashboardQuery.error.message
                : 'Unable to load practice dashboard.'
            }
            onRetry={() => void dashboardQuery.refetch()}
          />
        ) : dash ? (
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Daily Four Card */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-2">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <Sparkles className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <span>Daily Four ({dash.dailyDate})</span>
                </h2>
                <span className="text-xs text-slate-400">Locked for your local day</span>
              </div>

              {dash.dailyFour.length === 0 ? (
                <p className="mt-4 text-sm text-emerald-300">
                  All published challenges solved — great work! Revisit any problem below to
                  optimize complexity.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {dash.dailyFour.map((item) => (
                    <Link
                      key={item.slug}
                      to={`/practice/${item.slug}`}
                      className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/70 p-4 transition hover:border-sky-500/60"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-semibold text-slate-100">{item.title}</span>
                        {item.solved ? (
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-emerald-400"
                            aria-label="Solved"
                          />
                        ) : null}
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{item.reason}</p>
                      <div className="mt-3 flex items-center gap-2 text-[11px]">
                        <span
                          className={`rounded-full border px-2 py-0.5 capitalize ${difficultyBadge(
                            item.difficulty
                          )}`}
                        >
                          {item.difficulty}
                        </span>
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-slate-300">
                          {item.topic}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Progress Breakdown */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-base font-semibold text-white">Progress Breakdown</h2>
              <div className="mt-4 space-y-3 text-xs">
                {DSA_DIFFICULTIES.map((diff) => {
                  const row = dash.difficultyProgress[diff];
                  const pct = row.total > 0 ? Math.round((row.solved / row.total) * 100) : 0;
                  return (
                    <div key={diff}>
                      <div className="flex justify-between capitalize text-slate-300">
                        <span>{diff}</span>
                        <span>
                          {row.solved} / {row.total} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full ${
                            diff === 'easy'
                              ? 'bg-emerald-500'
                              : diff === 'medium'
                                ? 'bg-amber-500'
                                : 'bg-red-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 border-t border-slate-800 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Topics
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
                  {dash.topicProgress.map((t) => (
                    <button
                      key={t.topic}
                      type="button"
                      onClick={() => setTopicFilter((prev) => (prev === t.topic ? '' : t.topic))}
                      className={`rounded-lg border px-2 py-1 ${
                        topicFilter === t.topic
                          ? 'border-sky-500 bg-sky-950 text-sky-200'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {t.topic} ({t.solved}/{t.total})
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        ) : null}

        {/* Filterable Problem Table */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-white">All Challenges</h2>
              <button
                type="button"
                onClick={() => {
                  setTopicFilter((prev) => (prev === 'basics' ? '' : 'basics'));
                  setDifficultyFilter('');
                }}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  topicFilter === 'basics'
                    ? 'border-emerald-500 bg-emerald-950 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-emerald-300 hover:border-emerald-500/60'
                }`}
              >
                Beginner Real-World Track (12)
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  aria-label="Search problems"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search title or slug..."
                  className="rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-slate-100"
                />
              </div>
              <select
                aria-label="Filter by topic"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value as DsaTopic | '')}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
              >
                <option value="">All topics</option>
                {DSA_TOPICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by difficulty"
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value as DsaDifficulty | '')}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
              >
                <option value="">All difficulties</option>
                {DSA_DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'solved' | 'unsolved')}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
              >
                <option value="all">All status</option>
                <option value="unsolved">Unsolved</option>
                <option value="solved">Solved</option>
              </select>
            </div>
          </div>

          <div className="mt-4">
            {problemsQuery.isLoading ? (
              <DelayedSkeleton lines={6} />
            ) : problemsQuery.isError ? (
              <ErrorState
                title="Could not load challenges"
                message={
                  problemsQuery.error instanceof ApiClientError
                    ? problemsQuery.error.message
                    : 'Unable to fetch problem catalog.'
                }
                onRetry={() => void problemsQuery.refetch()}
              />
            ) : problems.length === 0 ? (
              <EmptyState
                title="No matching problems"
                description="Try clearing your topic, difficulty, or search filters."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Title</th>
                      <th className="py-2 pr-3">Topic</th>
                      <th className="py-2 pr-3">Difficulty</th>
                      <th className="py-2 text-right">Attempts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {problems.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-950/60">
                        <td className="py-2.5 pr-3">
                          {p.solved ? (
                            <CheckCircle2
                              className="h-4 w-4 text-emerald-400"
                              aria-label="Solved"
                            />
                          ) : (
                            <span className="inline-block h-3 w-3 rounded-full border border-slate-700" />
                          )}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Link
                            to={`/practice/${p.slug}`}
                            className="font-medium text-sky-400 hover:underline"
                          >
                            {p.title}
                          </Link>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                            {p.topic}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-xs capitalize ${difficultyBadge(
                              p.difficulty
                            )}`}
                          >
                            {p.difficulty}
                          </span>
                        </td>
                        <td className="py-2.5 text-right text-xs text-slate-400">
                          {p.attemptCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
