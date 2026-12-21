import mongoose, { type Document, Schema } from 'mongoose';

export interface AuditLogDoc extends Document {
  actorId: mongoose.Types.ObjectId | null;
  action: string;
  resourceId: string | null;
  ip: string;
  timestamp: Date;
  meta: Record<string, unknown>;
}

const auditLogSchema = new Schema<AuditLogDoc>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    action: { type: String, required: true, index: true },
    resourceId: { type: String, default: null },
    ip: { type: String, required: true, default: 'unknown' },
    timestamp: { type: Date, required: true, default: () => new Date(), index: true },
    meta: { type: Schema.Types.Mixed, default: {} }
  },
  {
    collection: 'auditlogs',
    versionKey: false
  }
);

export const AuditLogModel =
  (mongoose.models.AuditLog as mongoose.Model<AuditLogDoc> | undefined) ??
  mongoose.model<AuditLogDoc>('AuditLog', auditLogSchema);

const SECRET_META_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'refreshToken',
  'accessToken',
  'secret',
  'apiKey',
  'authorization',
  'cookie',
  'encryptedToken'
]);

function scrubMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SECRET_META_KEYS.has(k)) continue;
    clean[k] = v;
  }
  return clean;
}

export interface AuditEventInput {
  actorId?: string | null;
  action: string;
  resourceId?: string | null;
  ip?: string;
  meta?: Record<string, unknown>;
}

export async function recordAuditLog(event: AuditEventInput): Promise<void> {
  await AuditLogModel.create({
    actorId: event.actorId ? new mongoose.Types.ObjectId(event.actorId) : null,
    action: event.action,
    resourceId: event.resourceId ?? null,
    ip: event.ip ?? 'unknown',
    timestamp: new Date(),
    meta: scrubMeta(event.meta ?? {})
  });
}

export async function listAuditLogs(input: {
  page: number;
  limit: number;
  action?: string;
}): Promise<{ logs: AuditLogDoc[]; total: number }> {
  const filter: Record<string, unknown> = {};
  if (input.action && input.action.trim().length > 0) {
    filter.action = input.action.trim();
  }
  const skip = (input.page - 1) * input.limit;
  const [logs, total] = await Promise.all([
    AuditLogModel.find(filter).sort({ timestamp: -1 }).skip(skip).limit(input.limit).exec(),
    AuditLogModel.countDocuments(filter).exec()
  ]);
  return { logs, total };
}

/**
 * Anonymizes audit logs tied to a purged user without deleting the append-only audit trail (EC-025).
 */
export async function anonymizeUserAuditLogs(userId: string): Promise<number> {
  if (!mongoose.isValidObjectId(userId)) return 0;
  const oid = new mongoose.Types.ObjectId(userId);
  const res = await AuditLogModel.updateMany(
    { $or: [{ actorId: oid }, { resourceId: userId }] },
    {
      $set: {
        actorId: null,
        'meta.anonymizedUser': true
      }
    }
  ).exec();
  return res.modifiedCount ?? 0;
}
