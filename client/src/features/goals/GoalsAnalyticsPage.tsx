import { GOAL_TYPES, type GoalType } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Calendar, Clock, Flame, Plus, Target, Trash2 } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/apiClient';
import { createGoal, fetchAnalyticsSummary, updateGoal } from '../../services/goalsAiApi';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { AppLayout } from '../../shared-ui/Layouts';
import { Button, ErrorState } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

const GOAL_LABELS: Record<GoalType, string> = {
  daily_minutes: 'Daily coding minutes',
  weekly_minutes: 'Weekly coding minutes',
  daily_problems: 'Daily DSA problems',
  weekly_problems: 'Weekly DSA problems'
};

function heatColor(seconds: number): string {
  if (seconds <= 0) return 'bg-[var(--co-bg-canvas)] border-[var(--co-border)]';
  if (seconds < 900) return 'bg-[var(--co-accent)]/25 border-[var(--co-accent)]/40';
  if (seconds < 2700) return 'bg-[var(--co-accent)]/60 border-[var(--co-accent)]/80';
  return 'bg-[var(--co-accent)] border-[var(--co-accent)]';
}

export default function GoalsAnalyticsPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [goalType, setGoalType] = useState<GoalType>('daily_minutes');
  const [target, setTarget] = useState<number>(30);

  const tz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';

  const analyticsQuery = useQuery({
    queryKey: ['goals-analytics', tz],
    queryFn: () => fetchAnalyticsSummary(tz, 90)
  });

  const createGoalMutation = useMutation({
    mutationFn: (payload: { goalType: GoalType; target: number }) =>
      createGoal({ goalType: payload.goalType, target: payload.target, timezone: tz }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['goals-analytics'] });
      pushToast('Goal created.', 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not create goal.', 'error');
    }
  });

  const archiveGoalMutation = useMutation({
    mutationFn: (goalId: string) => updateGoal(goalId, { archived: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['goals-analytics'] });
      pushToast('Goal archived (history preserved).', 'info');
    }
  });

  const data = analyticsQuery.data;

  return (
    <AppLayout userName={user?.name} onLogout={() => logoutMutation.mutate(false)}>
      <div className="space-y-6">
        <div className="co-corner-frame border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 sm:p-6">
          <span className="co-section-tag">/01 TELEMETRY_ANALYTICS</span>
          <h1 className="co-font-display mt-1 text-2xl font-bold uppercase tracking-tight text-white sm:text-4xl">
            Goals &amp; Coding Analytics
          </h1>
          <p className="mt-1.5 font-mono text-xs text-slate-300 sm:text-sm">
            Timezone-safe ({tz}) streaks, active-tab coding tracker, and versioned goals.
          </p>
        </div>

        {analyticsQuery.isLoading ? (
          <DelayedSkeleton lines={6} />
        ) : analyticsQuery.isError || !data ? (
          <ErrorState
            title="Could not load analytics"
            message={
              analyticsQuery.error instanceof ApiClientError
                ? analyticsQuery.error.message
                : 'Analytics unavailable.'
            }
            onRetry={() => void analyticsQuery.refetch()}
          />
        ) : (
          <>
            {/* Top Real KPI Matrix */}
            <div className="grid gap-px border border-[var(--co-border-strong)] bg-[var(--co-border)] sm:grid-cols-2 lg:grid-cols-4">
              <div className="bg-[var(--co-bg-surface)] p-5">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-slate-300">
                  <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>CURRENT_STREAK</span>
                </div>
                <div className="co-font-display mt-2 text-3xl font-bold text-white">
                  {data.currentStreak} DAYS
                </div>
                <div className="mt-1 font-mono text-xs uppercase text-slate-400">
                  LONGEST: {data.longestStreak} DAYS
                </div>
              </div>
              <div className="bg-[var(--co-bg-surface)] p-5">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-slate-300">
                  <Clock className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                  <span>7D_CODING_TIME</span>
                </div>
                <div className="co-font-display mt-2 text-3xl font-bold text-[var(--co-accent)]">
                  {data.weeklyCodingMinutes} MIN
                </div>
                <div className="mt-1 font-mono text-xs uppercase text-slate-400">
                  {data.weeklyActiveDays} ACTIVE DAY(S)
                </div>
              </div>
              <div className="bg-[var(--co-bg-surface)] p-5">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-slate-300">
                  <Award className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                  <span>WEEKLY_SOLVED</span>
                </div>
                <div className="co-font-display mt-2 text-3xl font-bold text-white">
                  {data.weeklyProblemsSolved}
                </div>
                <div className="mt-1 font-mono text-xs uppercase text-slate-400">
                  TODAY: {data.todayLocalDate}
                </div>
              </div>
              <div className="bg-[var(--co-bg-surface)] p-5">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.12em] text-slate-300">
                  <Calendar className="h-4 w-4 text-violet-400" aria-hidden="true" />
                  <span>TOP_LANGUAGES_7D</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-xs">
                  {data.topLanguages.length === 0 ? (
                    <span className="text-slate-500">NO SESSIONS YET</span>
                  ) : (
                    data.topLanguages.map((l) => (
                      <span
                        key={l.language}
                        className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-0.5 text-slate-200 uppercase"
                      >
                        {l.language} ({l.minutes}m)
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              {/* Goals Panel */}
              <section className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5 lg:col-span-2">
                <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-xs font-bold uppercase tracking-wider text-white">
                  <Target className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                  <span>/02 Active Goals</span>
                </h2>

                {data.goals.length === 0 ? (
                  <div className="mt-4 space-y-3">
                    <p className="font-mono text-xs text-slate-400">
                      No goals set yet. Pick a starter goal below or create a custom target:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {data.starterSuggestions.map((s) => (
                        <Button
                          key={s.label}
                          variant="secondary"
                          className="text-[11px]"
                          onClick={() =>
                            createGoalMutation.mutate({ goalType: s.goalType, target: s.target })
                          }
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{s.label}</span>
                        </Button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 space-y-3">
                    {data.goals.map((g) => {
                      const pct = Math.min(100, Math.round((g.currentProgress / g.target) * 100));
                      return (
                        <div
                          key={g.id}
                          className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-4"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-xs">
                            <span className="font-bold uppercase text-white">
                              {GOAL_LABELS[g.goalType]} (v{g.version})
                            </span>
                            <div className="flex items-center gap-2">
                              <span
                                className={
                                  g.completed
                                    ? 'font-bold text-[var(--co-accent)]'
                                    : 'text-slate-300'
                                }
                              >
                                {g.currentProgress} / {g.target}
                              </span>
                              <button
                                type="button"
                                aria-label="Archive goal"
                                onClick={() => archiveGoalMutation.mutate(g.id)}
                                className="text-slate-500 hover:text-rose-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 h-2 border border-[var(--co-border)] bg-[var(--co-bg-surface)]">
                            <div
                              className={`h-full ${g.completed ? 'bg-[var(--co-accent)]' : 'bg-cyan-400'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Custom Goal Form */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    createGoalMutation.mutate({ goalType, target });
                  }}
                  className="mt-5 flex flex-col gap-2 border-t border-[var(--co-border)] pt-4 font-mono text-xs sm:flex-row sm:flex-wrap sm:items-center"
                >
                  <select
                    aria-label="Goal type"
                    value={goalType}
                    onChange={(e) => setGoalType(e.target.value as GoalType)}
                    className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-2 text-slate-200 sm:w-auto"
                  >
                    {GOAL_TYPES.map((gt) => (
                      <option key={gt} value={gt}>
                        {GOAL_LABELS[gt]}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    aria-label="Goal target"
                    value={target}
                    onChange={(e) => setTarget(Number(e.target.value) || 1)}
                    className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-2 text-white sm:w-24"
                  />
                  <Button
                    variant="primary"
                    type="submit"
                    className="w-full sm:w-auto"
                    disabled={createGoalMutation.isPending}
                  >
                    Add Goal
                  </Button>
                </form>
              </section>

              {/* Heatmap Panel */}
              <section className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5">
                <span className="co-section-tag">/03 MATRIX</span>
                <h2 className="mt-1 font-mono text-sm font-bold uppercase text-white">
                  Activity Heatmap
                </h2>
                <p className="mt-1 font-mono text-[11px] text-slate-400">
                  Recorded daily coding sessions over the past 90 days.
                </p>
                {data.heatmap.length === 0 ? (
                  <p className="mt-4 font-mono text-xs text-slate-500">
                    Open a project in the IDE and start coding — your active time will appear here
                    automatically.
                  </p>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {data.heatmap.map((cell) => (
                      <div
                        key={cell.localDate}
                        title={`${cell.localDate}: ${Math.round(cell.codingSeconds / 60)} min`}
                        className={`h-4 w-4 border ${heatColor(cell.codingSeconds)}`}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
