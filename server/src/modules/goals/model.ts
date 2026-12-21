import { GOAL_PERIODS, GOAL_TYPES, type GoalPeriod, type GoalType } from '@codeorbit/shared';
import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

export interface GoalAttrs {
  userId: Types.ObjectId;
  goalType: GoalType;
  target: number;
  period: GoalPeriod;
  timezone: string;
  version: number;
  effectiveFromDate: string; // YYYY-MM-DD (EC-042: edits apply forward, preserving history)
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type GoalDoc = HydratedDocument<GoalAttrs>;

const goalSchema = new Schema<GoalAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    goalType: { type: String, enum: GOAL_TYPES, required: true },
    target: { type: Number, required: true, min: 1 },
    period: { type: String, enum: GOAL_PERIODS, required: true },
    timezone: { type: String, required: true, default: 'UTC' },
    version: { type: Number, required: true, default: 1, min: 1 },
    effectiveFromDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    archivedAt: { type: Date, default: null }
  },
  { timestamps: true, collection: 'goals' }
);

goalSchema.index({ userId: 1, archivedAt: 1 });

export const GoalModel =
  (mongoose.models.Goal as mongoose.Model<GoalAttrs> | undefined) ??
  mongoose.model<GoalAttrs>('Goal', goalSchema);

export interface ActivityAttrs {
  userId: Types.ObjectId;
  windowKey: string;
  type: 'coding' | 'practice' | 'reading';
  durationSec: number;
  localDate: string;
  language: string;
  projectId: Types.ObjectId | null;
  createdAt: Date;
}

export type ActivityDoc = HydratedDocument<ActivityAttrs>;

const activitySchema = new Schema<ActivityAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    windowKey: { type: String, required: true, maxlength: 120 },
    type: { type: String, enum: ['coding', 'practice', 'reading'], default: 'coding' },
    durationSec: { type: Number, required: true, min: 1, max: 60 },
    localDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    language: { type: String, required: true, default: 'javascript' },
    projectId: { type: Schema.Types.ObjectId, default: null }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'activities' }
);

// Unique windowKey per user deduplicates spoofed / multi-tab heartbeats (EC-043 / EC-141)
activitySchema.index({ userId: 1, windowKey: 1 }, { unique: true });
activitySchema.index({ userId: 1, localDate: 1 });

export const ActivityModel =
  (mongoose.models.Activity as mongoose.Model<ActivityAttrs> | undefined) ??
  mongoose.model<ActivityAttrs>('Activity', activitySchema);

export interface DailyStatAttrs {
  userId: Types.ObjectId;
  localDate: string; // Stored per-day in user's timezone at time of activity (EC-040)
  codingSeconds: number;
  problemsSolved: number;
  goalsMet: number;
  createdAt: Date;
  updatedAt: Date;
}

export type DailyStatDoc = HydratedDocument<DailyStatAttrs>;

const dailyStatSchema = new Schema<DailyStatAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    localDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    codingSeconds: { type: Number, default: 0, min: 0 },
    problemsSolved: { type: Number, default: 0, min: 0 },
    goalsMet: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true, collection: 'dailystats' }
);

dailyStatSchema.index({ userId: 1, localDate: 1 }, { unique: true });

export const DailyStatModel =
  (mongoose.models.DailyStat as mongoose.Model<DailyStatAttrs> | undefined) ??
  mongoose.model<DailyStatAttrs>('DailyStat', dailyStatSchema);
