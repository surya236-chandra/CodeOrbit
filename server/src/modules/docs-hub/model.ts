import mongoose, { type HydratedDocument, Schema, type Types } from 'mongoose';

export interface BookmarkAttrs {
  userId: Types.ObjectId;
  docKey: string;
  title: string;
  url: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BookmarkDoc = HydratedDocument<BookmarkAttrs>;

const bookmarkSchema = new Schema<BookmarkAttrs>(
  {
    userId: { type: Schema.Types.ObjectId, required: true, index: true },
    docKey: { type: String, required: true, trim: true, maxlength: 100 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    url: { type: String, required: true, trim: true, maxlength: 512 }
  },
  { timestamps: true, collection: 'bookmarks' }
);

// Unique index guarantees idempotent bookmark adds (EC-147)
bookmarkSchema.index({ userId: 1, url: 1 }, { unique: true });

export const BookmarkModel =
  (mongoose.models.Bookmark as mongoose.Model<BookmarkAttrs> | undefined) ??
  mongoose.model<BookmarkAttrs>('Bookmark', bookmarkSchema);
