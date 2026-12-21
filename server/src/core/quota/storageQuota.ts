import mongoose, { type Document, Schema } from 'mongoose';
import { AppError } from '../errors/AppError.js';

export interface StorageQuotaDoc extends Document {
  userId: mongoose.Types.ObjectId;
  usedBytes: number;
}

const storageQuotaSchema = new Schema<StorageQuotaDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    usedBytes: { type: Number, required: true, default: 0, min: 0 }
  },
  {
    collection: 'storagequotas',
    timestamps: true
  }
);

export const StorageQuotaModel =
  (mongoose.models.StorageQuota as mongoose.Model<StorageQuotaDoc> | undefined) ??
  mongoose.model<StorageQuotaDoc>('StorageQuota', storageQuotaSchema);

/**
 * Ensures a quota document exists for the user, then atomically reserves `deltaBytes`
 * ONLY if `usedBytes + deltaBytes <= maxBytes` (EC-007 race-free under parallel uploads).
 */
export async function reserveUserStorage(
  userId: string,
  deltaBytes: number,
  maxBytes: number
): Promise<number> {
  if (deltaBytes <= 0) {
    return getUserStorageBytes(userId);
  }
  if (deltaBytes > maxBytes) {
    throw new AppError('QUOTA_EXCEEDED', 'Operation exceeds total user storage quota');
  }

  const uid = new mongoose.Types.ObjectId(userId);
  try {
    await StorageQuotaModel.updateOne(
      { userId: uid },
      { $setOnInsert: { userId: uid, usedBytes: 0 } },
      { upsert: true }
    ).exec();
  } catch (err) {
    // Ignore benign E11000 upsert race between parallel first-time uploads (EC-148)
    const code = (err as { code?: number } | undefined)?.code;
    if (code !== 11000) throw err;
  }

  const updated = await StorageQuotaModel.findOneAndUpdate(
    {
      userId: uid,
      usedBytes: { $lte: maxBytes - deltaBytes }
    },
    { $inc: { usedBytes: deltaBytes } },
    { returnDocument: 'after' }
  ).exec();

  if (!updated) {
    throw new AppError('QUOTA_EXCEEDED', 'User storage quota exceeded');
  }
  return updated.usedBytes;
}

export async function releaseUserStorage(userId: string, deltaBytes: number): Promise<void> {
  if (deltaBytes <= 0) return;
  const uid = new mongoose.Types.ObjectId(userId);
  await StorageQuotaModel.updateOne(
    { userId: uid },
    [{ $set: { usedBytes: { $max: [0, { $subtract: ['$usedBytes', deltaBytes] }] } } }],
    { updatePipeline: true }
  ).exec();
}

export async function getUserStorageBytes(userId: string): Promise<number> {
  const doc = await StorageQuotaModel.findOne({ userId: new mongoose.Types.ObjectId(userId) })
    .select('usedBytes')
    .lean()
    .exec();
  return doc?.usedBytes ?? 0;
}

export async function purgeUserStorageQuota(userId: string): Promise<void> {
  if (!mongoose.isValidObjectId(userId)) return;
  await StorageQuotaModel.deleteOne({ userId: new mongoose.Types.ObjectId(userId) }).exec();
}
