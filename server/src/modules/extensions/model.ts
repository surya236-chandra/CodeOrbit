import {
  type DeclarativeExtensionManifest,
  EXTENSION_PERMISSIONS,
  type ExtensionPermission
} from '@codeorbit/shared';
import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

export interface ExtensionAttrs {
  slug: string;
  authorId: Types.ObjectId | null;
  name: string;
  description: string;
  version: string;
  apiVersion: string;
  permissions: ExtensionPermission[];
  manifest: DeclarativeExtensionManifest;
  status: 'private' | 'pending' | 'approved' | 'rejected' | 'removed';
  createdAt: Date;
  updatedAt: Date;
}

export type ExtensionDoc = HydratedDocument<ExtensionAttrs>;

const extensionSchema = new Schema<ExtensionAttrs>(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    authorId: { type: Schema.Types.ObjectId, default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, required: true, trim: true, maxlength: 300 },
    version: { type: String, required: true },
    apiVersion: { type: String, required: true, default: '1.0' },
    permissions: { type: [String], enum: EXTENSION_PERMISSIONS, default: [] },
    manifest: { type: Schema.Types.Mixed, required: true },
    status: {
      type: String,
      enum: ['private', 'pending', 'approved', 'rejected', 'removed'],
      default: 'approved',
      index: true
    }
  },
  { timestamps: true, collection: 'extensions' }
);

export const ExtensionModel =
  (mongoose.models.Extension as mongoose.Model<ExtensionAttrs> | undefined) ??
  mongoose.model<ExtensionAttrs>('Extension', extensionSchema);

export interface InstalledExtensionAttrs {
  userId: Types.ObjectId;
  extensionId: Types.ObjectId;
  extensionSlug: string;
  installedVersion: string;
  consentedPermissions: ExtensionPermission[];
  enabled: boolean;
  needsReconsent: boolean;
  disabledReason: string | null;
  priority: number;
  createdAt: Date;
  updatedAt: Date;
}

export type InstalledExtensionDoc = HydratedDocument<InstalledExtensionAttrs>;

const installedExtensionSchema = new Schema<InstalledExtensionAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    extensionId: { type: Schema.Types.ObjectId, required: true, index: true },
    extensionSlug: { type: String, required: true, index: true },
    installedVersion: { type: String, required: true },
    consentedPermissions: { type: [String], enum: EXTENSION_PERMISSIONS, default: [] },
    enabled: { type: Boolean, default: true },
    needsReconsent: { type: Boolean, default: false },
    disabledReason: { type: String, default: null },
    priority: { type: Number, default: 10, min: 1, max: 100 }
  },
  { timestamps: true, collection: 'installedextensions' }
);

installedExtensionSchema.index({ userId: 1, extensionId: 1 }, { unique: true });

export const InstalledExtensionModel =
  (mongoose.models.InstalledExtension as mongoose.Model<InstalledExtensionAttrs> | undefined) ??
  mongoose.model<InstalledExtensionAttrs>('InstalledExtension', installedExtensionSchema);
