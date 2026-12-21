import type { ProjectLanguage, TemplateId } from '@codeorbit/shared';
import mongoose, { type Document, Schema } from 'mongoose';

export interface ProjectDoc extends Document {
  ownerId: mongoose.Types.ObjectId;
  name: string;
  language: ProjectLanguage;
  visibility: 'private' | 'public';
  template: TemplateId;
  templateVersion: number;
  archivedAt: Date | null;
  deletedAt: Date | null;
  storageBytes: number;
  createdAt: Date;
  updatedAt: Date;
}

const projectSchema = new Schema<ProjectDoc>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    language: {
      type: String,
      enum: ['javascript', 'typescript', 'python', 'java', 'cpp', 'html'],
      required: true,
      default: 'javascript'
    },
    visibility: {
      type: String,
      enum: ['private', 'public'],
      required: true,
      default: 'private'
    },
    template: {
      type: String,
      enum: [
        'blank-js',
        'node-starter',
        'python-starter',
        'java-starter',
        'cpp-starter',
        'web-html-css-js'
      ],
      required: true,
      default: 'blank-js'
    },
    templateVersion: { type: Number, required: true, default: 1 },
    archivedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
    storageBytes: { type: Number, required: true, default: 0, min: 0 }
  },
  {
    collection: 'projects',
    timestamps: true
  }
);

projectSchema.index({ ownerId: 1, updatedAt: -1 });

export const ProjectModel =
  (mongoose.models.Project as mongoose.Model<ProjectDoc> | undefined) ??
  mongoose.model<ProjectDoc>('Project', projectSchema);
