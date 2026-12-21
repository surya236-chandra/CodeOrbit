import type { LanguageLimitsDto, MvpLanguageId } from '@codeorbit/shared';
import mongoose, { type Document, Schema } from 'mongoose';

export interface LanguageDoc extends Document {
  id: MvpLanguageId;
  displayName: string;
  image: string;
  runtimeVersion: string;
  limits: LanguageLimitsDto;
  enabled: boolean;
  verifiedAt: Date | null;
}

const languageSchema = new Schema<LanguageDoc>(
  {
    id: {
      type: String,
      enum: ['javascript', 'python', 'java', 'cpp'],
      required: true,
      unique: true
    },
    displayName: { type: String, required: true },
    image: { type: String, required: true },
    runtimeVersion: { type: String, required: true },
    limits: {
      timeoutSec: { type: Number, required: true, default: 10 },
      memoryMb: { type: Number, required: true, default: 256 },
      outputKb: { type: Number, required: true, default: 64 },
      pidsLimit: { type: Number, required: true, default: 64 },
      cpus: { type: Number, required: true, default: 1 }
    },
    enabled: { type: Boolean, required: true, default: true },
    verifiedAt: { type: Date, default: null }
  },
  {
    collection: 'languages',
    timestamps: true
  }
);

export const LanguageModel =
  (mongoose.models.Language as mongoose.Model<LanguageDoc> | undefined) ??
  mongoose.model<LanguageDoc>('Language', languageSchema);
