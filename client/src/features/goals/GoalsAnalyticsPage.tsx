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
  if (seconds <= 0) return 'bg-slate-800';
  if (seconds < 900) return 'bg-emerald-950 border-emerald-800';
  if (seconds < 2700) return 'bg-emerald-800';
  return 'bg-emerald-500';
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold text-white">Goals & Coding Analytics</h1>
            <p className="mt-1 text-sm text-slate-400">
              Timezone-safe ({tz}) streaks, active-tab coding tracker, and versioned goals.
            </p>
          </div>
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
            {/* Top Real KPI Row */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Flame className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>Current Streak</span>
                </div>
                <div className="mt-2 text-2xl font-bold text-white">{data.currentStreak} days</div>
                <div className="mt-1 text-xs text-slate-500">
                  Longest: {data.longestStreak} days
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Clock className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <span>Last 7 Days Coding</span>
                </div>
                <div className="mt-2 text-2xl font-bold text-white">
                  {data.weeklyCodingMinutes} min
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {data.weeklyActiveDays} active day(s)
                </div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Award className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Weekly Problems Solved</span>
                </div>
                <div className="mt-2 text-2xl font-bold text-white">
                  {data.weeklyProblemsSolved}
                </div>
                <div className="mt-1 text-xs text-slate-500">Today: {data.todayLocalDate}</div>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Calendar className="h-4 w-4 text-purple-400" aria-hidden="true" />
                  <span>Top Languages (7d)</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                  {data.topLanguages.length === 0 ? (
                    <span className="text-slate-500">No coding sessions yet</span>
                  ) : (
                    data.topLanguages.map((l) => (
                      <span
                        key={l.language}
                        className="rounded bg-slate-800 px-2 py-0.5 text-slate-200"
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
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-2">
                <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                  <Target className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <span>Your Active Goals</span>
                </h2>

                {data.goals.length === 0 ? (
                  <div className="mt-4 space-y-3">
                    <p className="text-sm text-slate-400">
                      No goals set yet. Pick a starter goal below or create a custom target:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {data.starterSuggestions.map((s) => (
                        <Button
                          key={s.label}
                          variant="secondary"
                          className="text-xs"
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
                          className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                        >
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="font-medium text-white">
                              {GOAL_LABELS[g.goalType]} (v{g.version})
                            </span>
                            <div className="flex items-center gap-2 text-xs">
                              <span
                                className={
                                  g.completed ? 'font-semibold text-emerald-400' : 'text-slate-300'
                                }
                              >
                                {g.currentProgress} / {g.target}
                              </span>
                              <button
                                type="button"
                                aria-label="Archive goal"
                                onClick={() => archiveGoalMutation.mutate(g.id)}
                                className="text-slate-500 hover:text-red-400"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className={`h-full ${g.completed ? 'bg-emerald-500' : 'bg-sky-500'}`}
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
                  className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-4 text-xs"
                >
                  <select
                    aria-label="Goal type"
                    value={goalType}
                    onChange={(e) => setGoalType(e.target.value as GoalType)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-slate-200"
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
                    className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                  />
                  <Button variant="primary" type="submit" disabled={createGoalMutation.isPending}>
                    Add Goal
                  </Button>
                </form>
              </section>

              {/* Heatmap Panel */}
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="text-base font-semibold text-white">Activity Heatmap</h2>
                <p className="mt-1 text-xs text-slate-400">
                  Recorded daily coding sessions over the past 90 days.
                </p>
                {data.heatmap.length === 0 ? (
                  <p className="mt-4 text-xs text-slate-500">
                    Open a project in the IDE and start coding — your active time will appear here
                    automatically.
                  </p>
                ) : (
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {data.heatmap.map((cell) => (
                      <div
                        key={cell.localDate}
                        title={`${cell.localDate}: ${Math.round(cell.codingSeconds / 60)} min`}
                        className={`h-4 w-4 rounded border border-slate-700 ${heatColor(
                          cell.codingSeconds
                        )}`}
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
