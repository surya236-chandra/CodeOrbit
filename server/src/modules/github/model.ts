import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

export interface GitConnectionAttrs {
  userId: Types.ObjectId;
  accountId: string;
  username: string;
  email: string;
  encryptedToken: string;
  keyVersion: string;
  scopes: string[];
  status: 'connected' | 'needs_reauth';
  createdAt: Date;
  updatedAt: Date;
}

export type GitConnectionDoc = HydratedDocument<GitConnectionAttrs>;

const gitConnectionSchema = new Schema<GitConnectionAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, unique: true },
    accountId: { type: String, required: true, unique: true }, // EC-060: 1 GitHub account -> 1 CodeOrbit user
    username: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    encryptedToken: { type: String, required: true, select: false },
    keyVersion: { type: String, required: true },
    scopes: { type: [String], default: [] },
    status: { type: String, enum: ['connected', 'needs_reauth'], default: 'connected' }
  },
  { timestamps: true, collection: 'gitconnections' }
);

export const GitConnectionModel =
  (mongoose.models.GitConnection as mongoose.Model<GitConnectionAttrs> | undefined) ??
  mongoose.model<GitConnectionAttrs>('GitConnection', gitConnectionSchema);

export interface WebhookDeliveryAttrs {
  deliveryId: string;
  event: string;
  expiresAt: Date;
  createdAt: Date;
}

const webhookDeliverySchema = new Schema<WebhookDeliveryAttrs>(
  {
    deliveryId: { type: String, required: true, unique: true },
    event: { type: String, required: true },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
      required: true
    }
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'githubwebhookdeliveries' }
);

webhookDeliverySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const WebhookDeliveryModel =
  (mongoose.models.GitHubWebhookDelivery as mongoose.Model<WebhookDeliveryAttrs> | undefined) ??
  mongoose.model<WebhookDeliveryAttrs>('GitHubWebhookDelivery', webhookDeliverySchema);
