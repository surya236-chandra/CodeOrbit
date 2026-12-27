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
  if (diff === 'easy') return 'bg-emerald-950/60 text-emerald-300 border-emerald-500/60';
  if (diff === 'medium') return 'bg-amber-950/60 text-amber-300 border-amber-500/60';
  return 'bg-rose-950/60 text-rose-300 border-rose-500/60';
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
        <div className="co-corner-frame flex flex-wrap items-center justify-between gap-4 border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 sm:p-6">
          <div className="min-w-0">
            <span className="co-section-tag">/01 ALGORITHMIC_COMBAT</span>
            <h1 className="co-font-display mt-1 text-2xl font-bold uppercase tracking-tight text-white sm:text-4xl">
              DSA Practice Arena
            </h1>
            <p className="mt-1.5 font-mono text-xs text-slate-300 sm:text-sm">
              Original CC-BY-4.0 algorithmic challenges with deterministic sandbox judging.
            </p>
          </div>
          {dash ? (
            <div className="flex flex-wrap items-center gap-3 font-mono text-sm">
              <div className="flex items-center gap-2 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-4 py-2.5">
                <Award className="h-5 w-5 text-[var(--co-accent)]" aria-hidden="true" />
                <span className="font-bold text-white">
                  {dash.solvedCount} / {dash.totalProblems}
                </span>
                <span className="text-xs uppercase text-slate-400">SOLVED</span>
              </div>
              <div className="flex items-center gap-2 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-4 py-2.5">
                <Flame className="h-5 w-5 text-amber-400" aria-hidden="true" />
                <span className="font-bold text-white">{dash.streakDays}</span>
                <span className="text-xs uppercase text-slate-400">DAY STREAK</span>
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
            <section className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-[var(--co-border)] pb-3">
                <div>
                  <span className="co-section-tag">/02 DAILY_TARGETS</span>
                  <h2 className="mt-1 flex items-center gap-2 font-mono text-base font-bold uppercase text-white">
                    <Sparkles className="h-5 w-5 text-[var(--co-accent)]" aria-hidden="true" />
                    <span>Daily Four ({dash.dailyDate})</span>
                  </h2>
                </div>
                <span className="font-mono text-xs uppercase text-slate-400">LOCKED_LOCAL_DAY</span>
              </div>

              {dash.dailyFour.length === 0 ? (
                <p className="mt-4 font-mono text-xs text-[var(--co-accent)]">
                  All published challenges solved — revisit any problem below to optimize
                  complexity.
                </p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {dash.dailyFour.map((item) => (
                    <Link
                      key={item.slug}
                      to={`/practice/${item.slug}`}
                      className="flex flex-col justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-4 transition hover:border-[var(--co-accent)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-base font-bold text-white">
                          {item.title}
                        </span>
                        {item.solved ? (
                          <CheckCircle2
                            className="h-5 w-5 shrink-0 text-[var(--co-accent)]"
                            aria-label="Solved"
                          />
                        ) : null}
                      </div>
                      <p className="mt-2 text-sm text-slate-300">{item.reason}</p>
                      <div className="mt-3.5 flex items-center gap-2 font-mono text-xs uppercase">
                        <span
                          className={`border px-2.5 py-0.5 ${difficultyBadge(item.difficulty)}`}
                        >
                          {item.difficulty}
                        </span>
                        <span className="border border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] px-2.5 py-0.5 text-slate-200">
                          {item.topic}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            {/* Progress Breakdown */}
            <section className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5">
              <span className="co-section-tag">/03 METRICS</span>
              <h2 className="mt-1 font-mono text-sm font-bold uppercase text-white">
                Progress Breakdown
              </h2>
              <div className="mt-4 space-y-3 font-mono text-xs">
                {DSA_DIFFICULTIES.map((diff) => {
                  const row = dash.difficultyProgress[diff];
                  const pct = row.total > 0 ? Math.round((row.solved / row.total) * 100) : 0;
                  return (
                    <div key={diff}>
                      <div className="flex justify-between uppercase text-slate-300">
                        <span>{diff}</span>
                        <span>
                          {row.solved} / {row.total} ({pct}%)
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 border border-[var(--co-border)] bg-[var(--co-bg-canvas)]">
                        <div
                          className={`h-full ${
                            diff === 'easy'
                              ? 'bg-[var(--co-accent)]'
                              : diff === 'medium'
                                ? 'bg-amber-400'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 border-t border-[var(--co-border)] pt-4">
                <h3 className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  TOPICS
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px] uppercase">
                  {dash.topicProgress.map((t) => (
                    <button
                      key={t.topic}
                      type="button"
                      onClick={() => setTopicFilter((prev) => (prev === t.topic ? '' : t.topic))}
                      className={`border px-2 py-1 transition ${
                        topicFilter === t.topic
                          ? 'border-[var(--co-accent)] bg-[var(--co-accent)] text-[var(--co-accent-contrast)] font-bold'
                          : 'border-[var(--co-border)] bg-[var(--co-bg-canvas)] text-slate-300 hover:border-[var(--co-border-strong)]'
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
        <section className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5">
          <div className="flex flex-col gap-3 border-b border-[var(--co-border)] pb-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <span className="co-section-tag">/04 PROBLEM_INDEX</span>
                <h2 className="mt-0.5 font-mono text-sm font-bold uppercase text-white">
                  All Challenges
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTopicFilter((prev) => (prev === 'basics' ? '' : 'basics'));
                  setDifficultyFilter('');
                }}
                className={`border px-3 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider transition ${
                  topicFilter === 'basics'
                    ? 'border-[var(--co-accent)] bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                    : 'border-[var(--co-accent)]/50 bg-[var(--co-bg-canvas)] text-[var(--co-accent)] hover:bg-[var(--co-accent)]/10'
                }`}
              >
                Beginner Real-World Track (12)
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 font-mono text-xs sm:grid-cols-2 md:flex md:flex-wrap md:items-center">
              <div className="relative sm:col-span-2 md:col-span-1">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  aria-label="Search problems"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="SEARCH..."
                  className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] py-1.5 pl-8 pr-3 text-slate-100 focus:border-[var(--co-accent)] focus:outline-none md:w-44"
                />
              </div>
              <select
                aria-label="Filter by topic"
                value={topicFilter}
                onChange={(e) => setTopicFilter(e.target.value as DsaTopic | '')}
                className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 text-slate-200 uppercase md:w-auto"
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
                className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 text-slate-200 uppercase md:w-auto"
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
                className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 text-slate-200 uppercase sm:col-span-2 md:col-span-1 md:w-auto"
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
                <table className="w-full min-w-[540px] text-left font-mono text-sm">
                  <thead className="border-b border-[var(--co-border-strong)] text-xs uppercase tracking-[0.12em] text-slate-300">
                    <tr>
                      <th className="py-3 pr-3">Status</th>
                      <th className="py-3 pr-3">Title</th>
                      <th className="py-3 pr-3">Topic</th>
                      <th className="py-3 pr-3">Difficulty</th>
                      <th className="py-3 text-right">Attempts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--co-border)]">
                    {problems.map((p) => (
                      <tr key={p.id} className="hover:bg-[var(--co-bg-elevated)]">
                        <td className="py-3.5 pr-3">
                          {p.solved ? (
                            <CheckCircle2
                              className="h-5 w-5 text-[var(--co-accent)]"
                              aria-label="Solved"
                            />
                          ) : (
                            <span className="inline-block h-3.5 w-3.5 border border-[var(--co-border-strong)]" />
                          )}
                        </td>
                        <td className="py-3.5 pr-3">
                          <Link
                            to={`/practice/${p.slug}`}
                            className="font-bold text-white hover:text-[var(--co-accent)] hover:underline"
                          >
                            {p.title}
                          </Link>
                        </td>
                        <td className="py-3.5 pr-3">
                          <span className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1 text-xs uppercase text-slate-200">
                            {p.topic}
                          </span>
                        </td>
                        <td className="py-3.5 pr-3">
                          <span
                            className={`border px-2.5 py-1 text-xs uppercase ${difficultyBadge(
                              p.difficulty
                            )}`}
                          >
                            {p.difficulty}
                          </span>
                        </td>
                        <td className="py-3.5 text-right text-slate-300">{p.attemptCount}</td>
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
