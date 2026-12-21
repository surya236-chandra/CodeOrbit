import type { BookmarkDto, CreateBookmarkBody, DocCatalogEntryDto } from '@codeorbit/shared';
import { Types } from 'mongoose';
import { AppError } from '../../core/errors/AppError.js';
import { CURATED_DOCS_CATALOG } from '../../seeds/docsCatalog.js';
import { type BookmarkDoc, BookmarkModel } from './model.js';

function toBookmarkDto(doc: BookmarkDoc): BookmarkDto {
  return {
    id: doc._id.toString(),
    docKey: doc.docKey,
    title: doc.title,
    url: doc.url,
    createdAt: doc.createdAt.toISOString()
  };
}

function inferLanguageFromFileName(fileName: string | undefined): string | undefined {
  if (!fileName) return undefined;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.jsx'))
    return 'javascript';
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.hpp')) return 'cpp';
  if (lower.endsWith('.html')) return 'html';
  if (lower.endsWith('.css')) return 'css';
  if (lower === '.gitignore') return 'git';
  return undefined;
}

export class DocsHubService {
  async listDocs(
    userId: string,
    query: { q?: string; language?: string; fileName?: string }
  ): Promise<{ docs: DocCatalogEntryDto[]; recommendedLanguage: string | null }> {
    const bookmarks = await this.listBookmarks(userId);
    const bookmarkedUrls = new Set(bookmarks.map((b) => b.url));
    const inferredLang = inferLanguageFromFileName(query.fileName);
    const filterLang = (query.language ?? inferredLang)?.toLowerCase().trim();
    const search = query.q?.toLowerCase().trim() ?? '';

    const filtered = CURATED_DOCS_CATALOG.filter((entry) => {
      if (filterLang && entry.language.toLowerCase() !== filterLang) {
        return false;
      }
      if (search) {
        const haystack =
          `${entry.title} ${entry.summary} ${entry.category} ${entry.tags.join(' ')}`.toLowerCase();
        return haystack.includes(search);
      }
      return true;
    }).map((entry) => ({
      ...entry,
      bookmarked: bookmarkedUrls.has(entry.url)
    }));

    return {
      docs: filtered,
      recommendedLanguage: inferredLang ?? null
    };
  }

  async listBookmarks(userId: string): Promise<BookmarkDto[]> {
    if (!Types.ObjectId.isValid(userId)) return [];
    const docs = await BookmarkModel.find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1 })
      .exec();
    return docs.map(toBookmarkDto);
  }

  /**
   * Idempotently adds a bookmark per `(userId, url)` (EC-147).
   */
  async addBookmark(userId: string, body: CreateBookmarkBody): Promise<BookmarkDto> {
    const existing = await BookmarkModel.findOne({
      userId: new Types.ObjectId(userId),
      url: body.url
    }).exec();
    if (existing) {
      return toBookmarkDto(existing);
    }

    try {
      const created = await BookmarkModel.create({
        userId: new Types.ObjectId(userId),
        docKey: body.docKey,
        title: body.title,
        url: body.url
      });
      return toBookmarkDto(created);
    } catch (err) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: unknown }).code === 11000
      ) {
        const raced = await BookmarkModel.findOne({
          userId: new Types.ObjectId(userId),
          url: body.url
        }).exec();
        if (raced) return toBookmarkDto(raced);
      }
      throw err;
    }
  }

  async removeBookmark(userId: string, bookmarkId: string): Promise<{ deleted: true }> {
    if (!Types.ObjectId.isValid(bookmarkId)) {
      throw new AppError('NOT_FOUND');
    }
    const deleted = await BookmarkModel.findOneAndDelete({
      _id: new Types.ObjectId(bookmarkId),
      userId: new Types.ObjectId(userId)
    }).exec();
    if (!deleted) {
      throw new AppError('NOT_FOUND');
    }
    return { deleted: true };
  }

  async countUserBookmarks(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    return BookmarkModel.countDocuments({ userId: new Types.ObjectId(userId) }).exec();
  }

  async purgeUserBookmarks(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const res = await BookmarkModel.deleteMany({ userId: new Types.ObjectId(userId) }).exec();
    return res.deletedCount ?? 0;
  }
}
