import { AI_ACTIONS, AI_PROVIDERS, type AiAction, type AiProviderKind } from '@codeorbit/shared';
import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

const CONVERSATION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AiConversationMessageAttrs {
  role: 'user' | 'assistant';
  content: string;
  action?: AiAction;
  status: 'completed' | 'cancelled' | 'error';
  containsTerminalCommand?: boolean;
  createdAt: Date;
}

export interface AiConversationAttrs {
  userId: Types.ObjectId;
  projectId: Types.ObjectId | null;
  provider: AiProviderKind;
  model: string;
  messages: AiConversationMessageAttrs[];
  tokensUsed: number;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export type AiConversationDoc = HydratedDocument<AiConversationAttrs>;

const aiConversationSchema = new Schema<AiConversationAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, default: null, index: true },
    provider: { type: String, enum: AI_PROVIDERS, required: true },
    model: { type: String, required: true, maxlength: 100 },
    messages: {
      type: [
        {
          role: { type: String, enum: ['user', 'assistant'], required: true },
          content: { type: String, default: '' },
          action: { type: String, enum: AI_ACTIONS },
          status: {
            type: String,
            enum: ['completed', 'cancelled', 'error'],
            default: 'completed'
          },
          containsTerminalCommand: { type: Boolean, default: false },
          createdAt: { type: Date, default: () => new Date() }
        }
      ],
      default: []
    },
    tokensUsed: { type: Number, default: 0, min: 0 },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + CONVERSATION_TTL_MS),
      required: true
    }
  },
  { timestamps: true, collection: 'aiconversations' }
);

aiConversationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AiConversationModel =
  (mongoose.models.AiConversation as mongoose.Model<AiConversationAttrs> | undefined) ??
  mongoose.model<AiConversationAttrs>('AiConversation', aiConversationSchema);

export interface AiProviderKeyAttrs {
  userId: Types.ObjectId;
  provider: 'byo';
  baseUrl: string;
  defaultModel: string;
  encryptedApiKey: string;
  keyVersion: string;
  createdAt: Date;
  updatedAt: Date;
}

export type AiProviderKeyDoc = HydratedDocument<AiProviderKeyAttrs>;

const aiProviderKeySchema = new Schema<AiProviderKeyAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    provider: { type: String, enum: ['byo'], default: 'byo', required: true },
    baseUrl: { type: String, required: true },
    defaultModel: { type: String, required: true, default: 'gpt-4o-mini' },
    encryptedApiKey: { type: String, required: true, select: false }, // EC-132: never returned to client
    keyVersion: { type: String, required: true }
  },
  { timestamps: true, collection: 'aiproviderkeys' }
);

aiProviderKeySchema.index({ userId: 1, provider: 1 }, { unique: true });

export const AiProviderKeyModel =
  (mongoose.models.AiProviderKey as mongoose.Model<AiProviderKeyAttrs> | undefined) ??
  mongoose.model<AiProviderKeyAttrs>('AiProviderKey', aiProviderKeySchema);
