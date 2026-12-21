import {
  type AnalyticsSummaryDto,
  type CreateGoalBody,
  type DailyStatDto,
  type GoalDto,
  type GoalPeriod,
  type GoalType,
  type RecordHeartbeatBody,
  type UpdateGoalBody,
  computeCalendarStreak,
  normalizeIanaTimeZone,
  shiftIsoCalendarDate,
  splitDurationAcrossLocalMidnight,
  toLocalIsoDate
} from '@codeorbit/shared';
import { Types } from 'mongoose';
import { AppError } from '../../core/errors/AppError.js';
import { ActivityModel, DailyStatModel, type GoalDoc, GoalModel } from './model.js';

const MAX_HEARTBEAT_CREDIT_SEC = 60; // EC-141: cap single heartbeat credit
const MAX_BACKDATE_MS = 24 * 60 * 60 * 1000; // EC-143: bounded offline backfill (24h)
const MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;

const STARTER_SUGGESTIONS: ReadonlyArray<{
  goalType: GoalType;
  target: number;
  period: GoalPeriod;
  label: string;
}> = [
  { goalType: 'daily_minutes', target: 30, period: 'daily', label: 'Code 30 minutes per day' },
  { goalType: 'daily_problems', target: 1, period: 'daily', label: 'Solve 1 DSA challenge daily' },
  { goalType: 'weekly_minutes', target: 300, period: 'weekly', label: 'Code 5 hours per week' }
];

function inferPeriod(goalType: GoalType, explicit?: GoalPeriod): GoalPeriod {
  if (explicit) return explicit;
  return goalType.startsWith('weekly_') ? 'weekly' : 'daily';
}

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

export class GoalsService {
  private computeGoalProgress(
    goal: GoalDoc,
    todayStat: DailyStatDto | undefined,
    weeklyCodingSeconds: number,
    weeklyProblemsSolved: number
  ): { currentProgress: number; completed: boolean } {
    let currentProgress = 0;
    if (goal.goalType === 'daily_minutes') {
      currentProgress = Math.floor((todayStat?.codingSeconds ?? 0) / 60);
    } else if (goal.goalType === 'weekly_minutes') {
      currentProgress = Math.floor(weeklyCodingSeconds / 60);
    } else if (goal.goalType === 'daily_problems') {
      currentProgress = todayStat?.problemsSolved ?? 0;
    } else if (goal.goalType === 'weekly_problems') {
      currentProgress = weeklyProblemsSolved;
    }
    return {
      currentProgress,
      completed: currentProgress >= goal.target
    };
  }

  async listGoals(userId: string, rawTimezone = 'UTC'): Promise<GoalDto[]> {
    const analytics = await this.getAnalytics(userId, rawTimezone);
    return analytics.goals;
  }

  async createGoal(userId: string, body: CreateGoalBody): Promise<GoalDto> {
    const safeTz = normalizeIanaTimeZone(body.timezone);
    const todayLocal = toLocalIsoDate(new Date(), safeTz);
    const period = inferPeriod(body.goalType, body.period);

    const created = await GoalModel.create({
      userId: new Types.ObjectId(userId),
      goalType: body.goalType,
      target: body.target,
      period,
      timezone: safeTz,
      version: 1,
      effectiveFromDate: todayLocal,
      archivedAt: null
    });

    return {
      id: created._id.toString(),
      goalType: created.goalType,
      target: created.target,
      period: created.period,
      timezone: created.timezone,
      version: created.version,
      effectiveFromDate: created.effectiveFromDate,
      archivedAt: null,
      currentProgress: 0,
      completed: false
    };
  }

  /**
   * Versioned goal edit (EC-042): modifying target or timezone archives the prior version
   * and creates version+1 effective from today forward so historical DailyStats stay untouched.
   */
  async updateGoal(userId: string, goalId: string, body: UpdateGoalBody): Promise<GoalDto> {
    if (!Types.ObjectId.isValid(goalId)) {
      throw new AppError('NOT_FOUND');
    }
    const existing = await GoalModel.findOne({
      _id: new Types.ObjectId(goalId),
      userId: new Types.ObjectId(userId)
    }).exec();
    if (!existing) {
      throw new AppError('NOT_FOUND');
    }

    if (body.archived === true) {
      existing.archivedAt = new Date();
      await existing.save();
      return {
        id: existing._id.toString(),
        goalType: existing.goalType,
        target: existing.target,
        period: existing.period,
        timezone: existing.timezone,
        version: existing.version,
        effectiveFromDate: existing.effectiveFromDate,
        archivedAt: existing.archivedAt.toISOString(),
        currentProgress: 0,
        completed: false
      };
    }

    const nextTarget = body.target ?? existing.target;
    const nextTz = body.timezone ? normalizeIanaTimeZone(body.timezone) : existing.timezone;
    const todayLocal = toLocalIsoDate(new Date(), nextTz);

    existing.archivedAt = new Date();
    await existing.save();

    const nextVersion = await GoalModel.create({
      userId: existing.userId,
      goalType: existing.goalType,
      target: nextTarget,
      period: existing.period,
      timezone: nextTz,
      version: existing.version + 1,
      effectiveFromDate: todayLocal,
      archivedAt: null
    });

    return {
      id: nextVersion._id.toString(),
      goalType: nextVersion.goalType,
      target: nextVersion.target,
      period: nextVersion.period,
      timezone: nextVersion.timezone,
      version: nextVersion.version,
      effectiveFromDate: nextVersion.effectiveFromDate,
      archivedAt: null,
      currentProgress: 0,
      completed: false
    };
  }

  /**
   * Records an active-coding heartbeat with strict abuse protection:
   * - Clamps credited time per heartbeat to 60s (EC-141)
   * - Deduplicates by unique (userId, windowKey) across tabs/retries (EC-043 / EC-141)
   * - Rejects future clock tampering or back-dated offline sync > 24h (EC-143)
   * - Splits intervals crossing local midnight cleanly in user's IANA timezone (EC-142)
   */
  async recordHeartbeat(
    userId: string,
    body: RecordHeartbeatBody
  ): Promise<{
    creditedSeconds: number;
    deduplicated: boolean;
    splits: Array<{ localDate: string; seconds: number }>;
  }> {
    const now = Date.now();
    const endDate = body.clientTimestamp ? new Date(body.clientTimestamp) : new Date(now);
    const deltaMs = now - endDate.getTime();

    if (deltaMs < -MAX_FUTURE_SKEW_MS) {
      throw new AppError('VALIDATION_FAILED', 'Heartbeat timestamp cannot be in the future');
    }
    if (deltaMs > MAX_BACKDATE_MS) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Back-dated offline heartbeat exceeds the 24-hour sync window'
      );
    }

    const creditedSeconds = Math.min(MAX_HEARTBEAT_CREDIT_SEC, Math.max(1, body.durationSec));
    const safeTz = normalizeIanaTimeZone(body.timezone);
    const splits = splitDurationAcrossLocalMidnight(endDate, creditedSeconds, safeTz);
    const primaryLocalDate =
      splits[splits.length - 1]?.localDate ?? toLocalIsoDate(endDate, safeTz);

    try {
      await ActivityModel.create({
        userId: new Types.ObjectId(userId),
        windowKey: body.windowKey,
        type: body.type,
        durationSec: creditedSeconds,
        localDate: primaryLocalDate,
        language: body.language,
        projectId: body.projectId ? new Types.ObjectId(body.projectId) : null
      });
    } catch (err) {
      if (isMongoDuplicateKeyError(err)) {
        return { creditedSeconds: 0, deduplicated: true, splits: [] };
      }
      throw err;
    }

    for (const bucket of splits) {
      await DailyStatModel.updateOne(
        { userId: new Types.ObjectId(userId), localDate: bucket.localDate },
        {
          $inc: { codingSeconds: bucket.seconds },
          $setOnInsert: { problemsSolved: 0, goalsMet: 0 }
        },
        { upsert: true }
      ).exec();
    }

    return { creditedSeconds, deduplicated: false, splits };
  }

  /**
   * Increments solved count in DailyStats for a user's local date (called when DSA accepted).
   */
  async recordProblemSolved(userId: string, rawTimezone = 'UTC'): Promise<void> {
    const safeTz = normalizeIanaTimeZone(rawTimezone);
    const localDate = toLocalIsoDate(new Date(), safeTz);
    await DailyStatModel.updateOne(
      { userId: new Types.ObjectId(userId), localDate },
      {
        $inc: { problemsSolved: 1 },
        $setOnInsert: { codingSeconds: 0, goalsMet: 0 }
      },
      { upsert: true }
    ).exec();
  }

  async getAnalytics(userId: string, rawTimezone = 'UTC', days = 90): Promise<AnalyticsSummaryDto> {
    const safeTz = normalizeIanaTimeZone(rawTimezone);
    const todayLocalDate = toLocalIsoDate(new Date(), safeTz);
    const windowStart = shiftIsoCalendarDate(
      todayLocalDate,
      -(Math.max(7, Math.min(days, 365)) - 1)
    );
    const weekStart = shiftIsoCalendarDate(todayLocalDate, -6);

    const uid = new Types.ObjectId(userId);
    const [statDocs, allActiveStatDocs, goalDocs, recentActivities] = await Promise.all([
      DailyStatModel.find({ userId: uid, localDate: { $gte: windowStart } })
        .sort({ localDate: 1 })
        .lean()
        .exec(),
      DailyStatModel.find(
        {
          userId: uid,
          $or: [{ codingSeconds: { $gt: 0 } }, { problemsSolved: { $gt: 0 } }]
        },
        { localDate: 1 }
      )
        .lean()
        .exec(),
      GoalModel.find({ userId: uid, archivedAt: null }).sort({ createdAt: 1 }).exec(),
      ActivityModel.find(
        { userId: uid, localDate: { $gte: weekStart } },
        { language: 1, durationSec: 1 }
      )
        .lean()
        .exec()
    ]);

    const heatmap: DailyStatDto[] = statDocs.map((d) => ({
      localDate: d.localDate,
      codingSeconds: d.codingSeconds,
      problemsSolved: d.problemsSolved,
      goalsMet: d.goalsMet
    }));

    const statByDate = new Map(heatmap.map((row) => [row.localDate, row]));
    const todayStat = statByDate.get(todayLocalDate);

    let weeklyCodingSeconds = 0;
    let weeklyActiveDays = 0;
    let weeklyProblemsSolved = 0;
    for (const row of heatmap) {
      if (row.localDate >= weekStart && row.localDate <= todayLocalDate) {
        weeklyCodingSeconds += row.codingSeconds;
        weeklyProblemsSolved += row.problemsSolved;
        if (row.codingSeconds > 0 || row.problemsSolved > 0) {
          weeklyActiveDays += 1;
        }
      }
    }

    const langSecMap = new Map<string, number>();
    for (const act of recentActivities) {
      langSecMap.set(act.language, (langSecMap.get(act.language) ?? 0) + act.durationSec);
    }
    const topLanguages = [...langSecMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([language, sec]) => ({ language, minutes: Math.max(1, Math.round(sec / 60)) }));

    const activeDates = allActiveStatDocs.map((d) => d.localDate);
    const { currentStreak, longestStreak } = computeCalendarStreak(activeDates, todayLocalDate);

    const goals: GoalDto[] = goalDocs.map((g) => {
      const prog = this.computeGoalProgress(
        g,
        todayStat,
        weeklyCodingSeconds,
        weeklyProblemsSolved
      );
      return {
        id: g._id.toString(),
        goalType: g.goalType,
        target: g.target,
        period: g.period,
        timezone: g.timezone,
        version: g.version,
        effectiveFromDate: g.effectiveFromDate,
        archivedAt: g.archivedAt ? g.archivedAt.toISOString() : null,
        currentProgress: prog.currentProgress,
        completed: prog.completed
      };
    });

    return {
      timezone: safeTz,
      todayLocalDate,
      currentStreak,
      longestStreak,
      weeklyCodingMinutes: Math.round(weeklyCodingSeconds / 60),
      weeklyActiveDays,
      weeklyProblemsSolved,
      topLanguages,
      heatmap,
      goals,
      starterSuggestions: goals.length === 0 ? [...STARTER_SUGGESTIONS] : []
    };
  }

  async countUserGoals(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    return GoalModel.countDocuments({ userId: new Types.ObjectId(userId) }).exec();
  }

  async purgeUserGoalsAndActivity(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const oid = new Types.ObjectId(userId);
    const [goalsRes, actRes, statRes] = await Promise.all([
      GoalModel.deleteMany({ userId: oid }).exec(),
      ActivityModel.deleteMany({ userId: oid }).exec(),
      DailyStatModel.deleteMany({ userId: oid }).exec()
    ]);
    return (goalsRes.deletedCount ?? 0) + (actRes.deletedCount ?? 0) + (statRes.deletedCount ?? 0);
  }
}
