import type { Role } from '@codeorbit/shared';
import mongoose, { type Document, Schema } from 'mongoose';

export type UserStatus = 'active' | 'suspended' | 'deleted';

export interface UserDoc extends Document {
  name: string;
  email: string;
  emailCanonical: string;
  passwordHash: string;
  role: Role;
  timezone: string;
  emailVerified: boolean;
  status: UserStatus;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<UserDoc>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailCanonical: { type: String, required: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['user', 'admin'], default: 'user', required: true },
    timezone: { type: String, default: 'UTC', required: true },
    emailVerified: { type: Boolean, default: false, required: true },
    status: {
      type: String,
      enum: ['active', 'suspended', 'deleted'],
      default: 'active',
      required: true
    },
    deletedAt: { type: Date, default: null }
  },
  {
    collection: 'users',
    timestamps: true
  }
);

export const UserModel =
  (mongoose.models.User as mongoose.Model<UserDoc> | undefined) ??
  mongoose.model<UserDoc>('User', userSchema);

export interface SessionDoc extends Document {
  userId: mongoose.Types.ObjectId;
  tokenHash: string;
  family: string;
  userAgent: string;
  ip: string;
  expiresAt: Date;
  revokedAt: Date | null;
  rotatedAt: Date | null;
  replacedBySessionId: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const sessionSchema = new Schema<SessionDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    userAgent: { type: String, required: true, default: 'unknown' },
    ip: { type: String, required: true, default: 'unknown' },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    rotatedAt: { type: Date, default: null },
    replacedBySessionId: { type: Schema.Types.ObjectId, ref: 'Session', default: null }
  },
  {
    collection: 'sessions',
    timestamps: true
  }
);

// MongoDB TTL index removes expired sessions automatically (PROJECT_PLAN §10)
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel =
  (mongoose.models.Session as mongoose.Model<SessionDoc> | undefined) ??
  mongoose.model<SessionDoc>('Session', sessionSchema);

export type EmailTokenType = 'verify' | 'reset';

export interface EmailTokenDoc extends Document {
  userId: mongoose.Types.ObjectId;
  type: EmailTokenType;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const emailTokenSchema = new Schema<EmailTokenDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['verify', 'reset'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null }
  },
  {
    collection: 'emailtokens',
    timestamps: { createdAt: true, updatedAt: false }
  }
);

emailTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EmailTokenModel =
  (mongoose.models.EmailToken as mongoose.Model<EmailTokenDoc> | undefined) ??
  mongoose.model<EmailTokenDoc>('EmailToken', emailTokenSchema);

export interface SettingsDoc extends Document {
  userId: mongoose.Types.ObjectId;
  theme: 'dark' | 'light';
  editorPreferences: {
    fontSize: number;
    tabSize: number;
    wordWrap: 'on' | 'off';
    minimap: boolean;
  };
  aiConsent: boolean;
}

const settingsSchema = new Schema<SettingsDoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    theme: { type: String, enum: ['dark', 'light'], default: 'dark', required: true },
    editorPreferences: {
      fontSize: { type: Number, default: 14 },
      tabSize: { type: Number, default: 2 },
      wordWrap: { type: String, enum: ['on', 'off'], default: 'off' },
      minimap: { type: Boolean, default: true }
    },
    aiConsent: { type: Boolean, default: false, required: true }
  },
  {
    collection: 'settings',
    timestamps: true
  }
);

export const SettingsModel =
  (mongoose.models.Settings as mongoose.Model<SettingsDoc> | undefined) ??
  mongoose.model<SettingsDoc>('Settings', settingsSchema);
