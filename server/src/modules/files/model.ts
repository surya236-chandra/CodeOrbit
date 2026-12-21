import mongoose, { type Document, Schema } from 'mongoose';

export interface FileDoc extends Document {
  projectId: mongoose.Types.ObjectId;
  path: string;
  pathLower: string;
  content: string;
  version: number;
  size: number;
  isBinary: boolean;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const fileSchema = new Schema<FileDoc>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    path: { type: String, required: true },
    pathLower: { type: String, required: true },
    content: { type: String, default: '' },
    version: { type: Number, required: true, default: 1, min: 1 },
    size: { type: Number, required: true, default: 0, min: 0 },
    isBinary: { type: Boolean, required: true, default: false },
    deletedAt: { type: Date, default: null }
  },
  {
    collection: 'files',
    timestamps: true
  }
);

// Unique case-insensitive active file path per project (EC-004)
fileSchema.index(
  { projectId: 1, pathLower: 1 },
  { unique: true, partialFilterExpression: { deletedAt: null } }
);

export const FileModel =
  (mongoose.models.File as mongoose.Model<FileDoc> | undefined) ??
  mongoose.model<FileDoc>('File', fileSchema);

export interface FileRevisionDoc extends Document {
  fileId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  content: string;
  version: number;
  size: number;
  createdAt: Date;
}

const fileRevisionSchema = new Schema<FileRevisionDoc>(
  {
    fileId: { type: Schema.Types.ObjectId, ref: 'File', required: true, index: true },
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    content: { type: String, default: '' },
    version: { type: Number, required: true, min: 1 },
    size: { type: Number, required: true, default: 0, min: 0 }
  },
  {
    collection: 'filerevisions',
    timestamps: { createdAt: true, updatedAt: false }
  }
);

fileRevisionSchema.index({ fileId: 1, version: -1 });

export const FileRevisionModel =
  (mongoose.models.FileRevision as mongoose.Model<FileRevisionDoc> | undefined) ??
  mongoose.model<FileRevisionDoc>('FileRevision', fileRevisionSchema);
