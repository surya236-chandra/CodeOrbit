import { TERMINAL_SESSION_STATUSES, type TerminalSessionStatus } from '@codeorbit/shared';
import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

export interface WorkspaceSessionAttrs {
  sessionId: string;
  userId: Types.ObjectId;
  projectId: Types.ObjectId;
  containerId: string;
  status: TerminalSessionStatus;
  shellCount: number;
  lastActiveAt: Date;
  disconnectedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type WorkspaceSessionDoc = HydratedDocument<WorkspaceSessionAttrs>;

const workspaceSessionSchema = new Schema<WorkspaceSessionAttrs>(
  {
    sessionId: { type: String, required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, required: true, index: true },
    containerId: { type: String, required: true },
    status: {
      type: String,
      enum: TERMINAL_SESSION_STATUSES,
      default: 'active',
      required: true,
      index: true
    },
    shellCount: { type: Number, required: true, default: 1, min: 1, max: 3 },
    lastActiveAt: { type: Date, required: true, default: () => new Date() },
    disconnectedAt: { type: Date, default: null },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true, collection: 'workspacesessions' }
);

workspaceSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
workspaceSessionSchema.index({ userId: 1, status: 1 });

export const WorkspaceSessionModel =
  (mongoose.models.WorkspaceSession as mongoose.Model<WorkspaceSessionAttrs> | undefined) ??
  mongoose.model<WorkspaceSessionAttrs>('WorkspaceSession', workspaceSessionSchema);
