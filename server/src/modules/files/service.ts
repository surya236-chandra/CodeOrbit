import {
  type FileRecord,
  type FileRevisionRecord,
  type SearchMatch,
  isInvalidFolderMove,
  isSafeRegexPattern,
  pathSafe
} from '@codeorbit/shared';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import { releaseUserStorage, reserveUserStorage } from '../../core/quota/storageQuota.js';
import { validateTextContent } from '../../core/utils/fileContent.js';
import type { FileDoc, FileRevisionDoc } from './model.js';
import type { FilesRepository } from './repository.js';

const MAX_FOLDER_RENAME_CHILDREN = 200; // EC-066
const MAX_SEARCH_MATCHES = 200;

export interface ProjectOwnershipBridge {
  assertWritableProject(userId: string, projectId: string): Promise<void>;
  assertReadableProject(userId: string, projectId: string): Promise<void>;
  adjustProjectStorageBytes(projectId: string, deltaBytes: number): Promise<void>;
}

function toFileRecord(doc: FileDoc): FileRecord {
  return {
    id: doc._id.toString(),
    projectId: doc.projectId.toString(),
    path: doc.path,
    content: doc.content,
    version: doc.version,
    size: doc.size,
    updatedAt: doc.updatedAt.toISOString()
  };
}

function toRevisionRecord(doc: FileRevisionDoc): FileRevisionRecord {
  return {
    id: doc._id.toString(),
    fileId: doc.fileId.toString(),
    version: doc.version,
    size: doc.size,
    content: doc.content,
    createdAt: doc.createdAt.toISOString()
  };
}

function appendRestoredSuffix(filePath: string, attempt: number): string {
  const slashIdx = filePath.lastIndexOf('/');
  const dir = slashIdx === -1 ? '' : filePath.slice(0, slashIdx + 1);
  const name = slashIdx === -1 ? filePath : filePath.slice(slashIdx + 1);
  const dotIdx = name.lastIndexOf('.');
  const suffix = attempt === 1 ? ' (restored)' : ` (restored ${attempt})`;
  if (dotIdx > 0) {
    return `${dir}${name.slice(0, dotIdx)}${suffix}${name.slice(dotIdx)}`;
  }
  return `${dir}${name}${suffix}`;
}

export class FilesService {
  constructor(
    private readonly repo: FilesRepository,
    private readonly limits: AppLimits,
    private projectBridge: ProjectOwnershipBridge | null = null
  ) {}

  setProjectBridge(bridge: ProjectOwnershipBridge): void {
    this.projectBridge = bridge;
  }

  private getBridge(): ProjectOwnershipBridge {
    if (!this.projectBridge) {
      throw new AppError('INTERNAL_ERROR', 'Project ownership bridge not initialized');
    }
    return this.projectBridge;
  }

  private maxUserStorageBytes(): number {
    return this.limits.storageMbPerUser * 1024 * 1024;
  }

  async listFiles(userId: string, projectId: string): Promise<FileRecord[]> {
    await this.getBridge().assertReadableProject(userId, projectId);
    const docs = await this.repo.listByProject(projectId);
    return docs.map(toFileRecord);
  }

  async getFile(userId: string, projectId: string, fileId: string): Promise<FileRecord> {
    await this.getBridge().assertReadableProject(userId, projectId);
    const doc = await this.repo.findActiveById(projectId, fileId);
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    return toFileRecord(doc);
  }

  async createFile(
    userId: string,
    projectId: string,
    input: { path: string; content: string }
  ): Promise<{ file: FileRecord; hadBom: boolean }> {
    const bridge = this.getBridge();
    await bridge.assertWritableProject(userId, projectId);

    const safe = pathSafe(input.path);
    if (!safe.ok) {
      throw new AppError('INVALID_PATH', safe.reason);
    }

    const validated = validateTextContent(input.content, this.limits.maxFileKb);

    const existing = await this.repo.findActiveByPathLower(projectId, safe.folded);
    if (existing) {
      throw new AppError('FILE_EXISTS', `A file already exists at "${safe.normalized}"`);
    }

    await reserveUserStorage(userId, validated.sizeBytes, this.maxUserStorageBytes());
    try {
      const created = await this.repo.createFile({
        projectId,
        path: safe.normalized,
        pathLower: safe.folded,
        content: validated.content,
        size: validated.sizeBytes
      });
      await bridge.adjustProjectStorageBytes(projectId, validated.sizeBytes);
      await this.repo.createRevisionAndPrune({
        fileId: created._id.toString(),
        projectId,
        content: created.content,
        version: created.version,
        size: created.size
      });
      return { file: toFileRecord(created), hadBom: validated.hadBom };
    } catch (err) {
      await releaseUserStorage(userId, validated.sizeBytes);
      const mongoCode = (err as { code?: number } | undefined)?.code;
      if (mongoCode === 11000) {
        throw new AppError('FILE_EXISTS', `A file already exists at "${safe.normalized}"`);
      }
      throw err;
    }
  }

  /**
   * Optimistic concurrency file update (EC-003):
   * Requires matching `baseVersion`, else returns 409 VERSION_CONFLICT containing authoritative server copy.
   */
  async updateFile(
    userId: string,
    projectId: string,
    fileId: string,
    input: { content: string; baseVersion: number }
  ): Promise<{ file: FileRecord; hadBom: boolean }> {
    const bridge = this.getBridge();
    await bridge.assertWritableProject(userId, projectId);

    const current = await this.repo.findActiveById(projectId, fileId);
    if (!current) {
      throw new AppError('NOT_FOUND');
    }

    const validated = validateTextContent(input.content, this.limits.maxFileKb);
    const deltaBytes = validated.sizeBytes - current.size;

    if (deltaBytes > 0) {
      await reserveUserStorage(userId, deltaBytes, this.maxUserStorageBytes());
    }

    const updated = await this.repo.updateContentWithVersion({
      projectId,
      fileId,
      baseVersion: input.baseVersion,
      content: validated.content,
      size: validated.sizeBytes
    });

    if (!updated) {
      if (deltaBytes > 0) {
        await releaseUserStorage(userId, deltaBytes);
      }
      const latest = await this.repo.findActiveById(projectId, fileId);
      if (!latest) {
        throw new AppError('NOT_FOUND');
      }
      throw new AppError('VERSION_CONFLICT', 'File has been modified on the server', {
        details: { serverFile: toFileRecord(latest) }
      });
    }

    if (deltaBytes < 0) {
      await releaseUserStorage(userId, Math.abs(deltaBytes));
    }
    await bridge.adjustProjectStorageBytes(projectId, deltaBytes);

    await this.repo.createRevisionAndPrune({
      fileId: updated._id.toString(),
      projectId,
      content: updated.content,
      version: updated.version,
      size: updated.size
    });

    return { file: toFileRecord(updated), hadBom: validated.hadBom };
  }

  async renameFile(
    userId: string,
    projectId: string,
    fileId: string,
    newPathRaw: string
  ): Promise<FileRecord> {
    await this.getBridge().assertWritableProject(userId, projectId);

    const safe = pathSafe(newPathRaw);
    if (!safe.ok) {
      throw new AppError('INVALID_PATH', safe.reason);
    }

    const current = await this.repo.findActiveById(projectId, fileId);
    if (!current) {
      throw new AppError('NOT_FOUND');
    }

    if (current.pathLower !== safe.folded) {
      const collision = await this.repo.findActiveByPathLower(projectId, safe.folded);
      if (collision) {
        throw new AppError('FILE_EXISTS', `A file already exists at "${safe.normalized}"`);
      }
    }

    const updated = await this.repo.renameFile(projectId, fileId, safe.normalized, safe.folded);
    if (!updated) {
      throw new AppError('NOT_FOUND');
    }
    return toFileRecord(updated);
  }

  /**
   * Batched folder rename (EC-066 & EC-067):
   * Rejects moving into own descendant (400 INVALID_MOVE) and caps max descendant count.
   */
  async renameFolder(
    userId: string,
    projectId: string,
    input: { oldPrefix: string; newPrefix: string }
  ): Promise<{ renamedCount: number }> {
    await this.getBridge().assertWritableProject(userId, projectId);

    const oldSafe = pathSafe(input.oldPrefix);
    const newSafe = pathSafe(input.newPrefix);
    if (!oldSafe.ok || !newSafe.ok) {
      throw new AppError('INVALID_PATH', 'Invalid source or destination folder path');
    }

    if (isInvalidFolderMove(oldSafe.normalized, newSafe.normalized)) {
      throw new AppError('INVALID_MOVE', 'Cannot move a folder into itself or its own descendant');
    }

    const children = await this.repo.findByFolderPrefix(projectId, oldSafe.folded);
    if (children.length === 0) {
      throw new AppError('NOT_FOUND', 'Folder not found or empty');
    }
    if (children.length > MAX_FOLDER_RENAME_CHILDREN) {
      throw new AppError(
        'VALIDATION_FAILED',
        `Folder rename exceeds limit of ${MAX_FOLDER_RENAME_CHILDREN} files`
      );
    }

    const existingFiles = await this.repo.listByProject(projectId);
    const movingIds = new Set(children.map((c) => c._id.toString()));
    const occupiedPaths = new Set(
      existingFiles.filter((f) => !movingIds.has(f._id.toString())).map((f) => f.pathLower)
    );

    const updates: Array<{ id: FileDoc['_id']; path: string; pathLower: string }> = [];
    for (const child of children) {
      const remainder = child.path.slice(oldSafe.normalized.length + 1);
      const nextPathRaw = `${newSafe.normalized}/${remainder}`;
      const nextSafe = pathSafe(nextPathRaw);
      if (!nextSafe.ok) {
        throw new AppError('INVALID_PATH', nextSafe.reason);
      }
      if (occupiedPaths.has(nextSafe.folded)) {
        throw new AppError('FILE_EXISTS', `Target path already exists: "${nextSafe.normalized}"`);
      }
      occupiedPaths.add(nextSafe.folded);
      updates.push({ id: child._id, path: nextSafe.normalized, pathLower: nextSafe.folded });
    }

    await this.repo.bulkRenamePaths(updates);
    return { renamedCount: updates.length };
  }

  async deleteFile(userId: string, projectId: string, fileId: string): Promise<{ deleted: true }> {
    const bridge = this.getBridge();
    await bridge.assertWritableProject(userId, projectId);

    const deleted = await this.repo.softDeleteFile(projectId, fileId);
    if (!deleted) {
      throw new AppError('NOT_FOUND');
    }

    await releaseUserStorage(userId, deleted.size);
    await bridge.adjustProjectStorageBytes(projectId, -deleted.size);
    return { deleted: true };
  }

  async listRevisions(
    userId: string,
    projectId: string,
    fileId: string
  ): Promise<FileRevisionRecord[]> {
    await this.getBridge().assertReadableProject(userId, projectId);
    const file = await this.repo.findAnyById(projectId, fileId);
    if (!file) {
      throw new AppError('NOT_FOUND');
    }
    const revs = await this.repo.listRevisions(projectId, fileId);
    return revs.map(toRevisionRecord);
  }

  /**
   * Restores either a soft-deleted file (auto-renaming as `name (restored)` on collision — EC-076)
   * or rolls an active file back to a specific historical revision.
   */
  async restoreFile(
    userId: string,
    projectId: string,
    fileId: string,
    revisionId?: string
  ): Promise<FileRecord> {
    const bridge = this.getBridge();
    await bridge.assertWritableProject(userId, projectId);

    const file = await this.repo.findAnyById(projectId, fileId);
    if (!file) {
      throw new AppError('NOT_FOUND');
    }

    let targetContent = file.content;
    let targetSize = file.size;

    if (revisionId) {
      const rev = await this.repo.findRevisionById(projectId, fileId, revisionId);
      if (!rev) {
        throw new AppError('NOT_FOUND', 'Revision not found');
      }
      targetContent = rev.content;
      targetSize = rev.size;
    }

    const wasDeleted = file.deletedAt !== null;
    const deltaBytes = wasDeleted ? targetSize : targetSize - file.size;
    if (deltaBytes > 0) {
      await reserveUserStorage(userId, deltaBytes, this.maxUserStorageBytes());
    }

    let targetPath = file.path;
    let targetLower = file.pathLower;

    if (wasDeleted) {
      let attempt = 1;
      while (await this.repo.findActiveByPathLower(projectId, targetLower)) {
        const candidate = appendRestoredSuffix(file.path, attempt);
        const safe = pathSafe(candidate);
        if (!safe.ok) {
          if (deltaBytes > 0) await releaseUserStorage(userId, deltaBytes);
          throw new AppError('INVALID_PATH', safe.reason);
        }
        targetPath = safe.normalized;
        targetLower = safe.folded;
        attempt += 1;
      }
    }

    const restored = await this.repo.restoreDeletedFile({
      fileId,
      path: targetPath,
      pathLower: targetLower,
      content: targetContent,
      size: targetSize
    });
    if (!restored) {
      if (deltaBytes > 0) await releaseUserStorage(userId, deltaBytes);
      throw new AppError('NOT_FOUND');
    }

    if (deltaBytes < 0) {
      await releaseUserStorage(userId, Math.abs(deltaBytes));
    }
    await bridge.adjustProjectStorageBytes(projectId, deltaBytes);

    await this.repo.createRevisionAndPrune({
      fileId: restored._id.toString(),
      projectId,
      content: restored.content,
      version: restored.version,
      size: restored.size
    });

    return toFileRecord(restored);
  }

  /**
   * Project-wide search (EC-081): literal match by default; regex mode strictly checked against ReDoS.
   */
  async searchFiles(
    userId: string,
    projectId: string,
    query: string,
    isRegex: boolean
  ): Promise<SearchMatch[]> {
    await this.getBridge().assertReadableProject(userId, projectId);

    let regex: RegExp | null = null;
    if (isRegex) {
      if (!isSafeRegexPattern(query)) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Search regex pattern is invalid or unsafe (ReDoS guard)'
        );
      }
      regex = new RegExp(query, 'i');
    }

    const files = await this.repo.listByProject(projectId);
    const needleLower = query.toLowerCase();
    const matches: SearchMatch[] = [];

    for (const file of files) {
      const lines = file.content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        const lineText = lines[i] ?? '';
        const matched = regex ? regex.test(lineText) : lineText.toLowerCase().includes(needleLower);
        if (matched) {
          matches.push({
            fileId: file._id.toString(),
            path: file.path,
            line: i + 1,
            preview: lineText.slice(0, 200)
          });
          if (matches.length >= MAX_SEARCH_MATCHES) {
            return matches;
          }
        }
      }
    }

    return matches;
  }

  // --- Internal cross-module public helpers exposed via modules/files/index.ts ---

  async seedFilesInternal(
    userId: string,
    projectId: string,
    seedFiles: Array<{ path: string; content: string }>
  ): Promise<number> {
    const validatedList = seedFiles.map((f) => {
      const safe = pathSafe(f.path);
      if (!safe.ok) throw new AppError('INVALID_PATH', safe.reason);
      const val = validateTextContent(f.content, this.limits.maxFileKb);
      return {
        path: safe.normalized,
        pathLower: safe.folded,
        content: val.content,
        size: val.sizeBytes
      };
    });

    const totalBytes = validatedList.reduce((sum, f) => sum + f.size, 0);
    await reserveUserStorage(userId, totalBytes, this.maxUserStorageBytes());

    try {
      for (const item of validatedList) {
        const doc = await this.repo.createFile({
          projectId,
          path: item.path,
          pathLower: item.pathLower,
          content: item.content,
          size: item.size
        });
        await this.repo.createRevisionAndPrune({
          fileId: doc._id.toString(),
          projectId,
          content: doc.content,
          version: doc.version,
          size: doc.size
        });
      }
      return totalBytes;
    } catch (err) {
      await releaseUserStorage(userId, totalBytes);
      throw err;
    }
  }

  async getProjectFilesForExportInternal(
    projectId: string
  ): Promise<Array<{ path: string; content: string; size: number }>> {
    const docs = await this.repo.listByProject(projectId);
    return docs.map((d) => ({ path: d.path, content: d.content, size: d.size }));
  }

  async getProjectFilesDetailedForExportInternal(
    projectId: string
  ): Promise<Array<{ path: string; content: string; version: number; size: number }>> {
    const docs = await this.repo.listByProject(projectId);
    return docs.map((d) => ({
      path: d.path,
      content: d.content,
      version: d.version,
      size: d.size
    }));
  }

  async hardDeleteFilesForProjectsInternal(projectIds: string[]): Promise<number> {
    return this.repo.hardDeleteAllByProjectIds(projectIds);
  }

  async softDeleteProjectFilesInternal(userId: string, projectId: string): Promise<number> {
    const freedBytes = await this.repo.softDeleteByProject(projectId);
    await releaseUserStorage(userId, freedBytes);
    return freedBytes;
  }

  /**
   * Non-destructively syncs text files generated or modified inside an isolated terminal sandbox
   * back into MongoDB while enforcing `pathSafe`, storage quotas, and version revisions.
   */
  async syncExternalFilesInternal(
    userId: string,
    projectId: string,
    incomingFiles: Array<{ path: string; content: string }>
  ): Promise<{
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    totalFiles: number;
  }> {
    const bridge = this.getBridge();
    await bridge.assertWritableProject(userId, projectId);

    const existingDocs = await this.repo.listByProject(projectId);
    const byLower = new Map(existingDocs.map((d) => [d.pathLower, d]));

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    for (const item of incomingFiles) {
      const safe = pathSafe(item.path);
      if (!safe.ok) {
        skippedCount += 1;
        continue;
      }

      let validated: ReturnType<typeof validateTextContent>;
      try {
        validated = validateTextContent(item.content, this.limits.maxFileKb);
      } catch {
        skippedCount += 1;
        continue;
      }

      const existing = byLower.get(safe.folded);
      if (!existing) {
        try {
          await reserveUserStorage(userId, validated.sizeBytes, this.maxUserStorageBytes());
          const created = await this.repo.createFile({
            projectId,
            path: safe.normalized,
            pathLower: safe.folded,
            content: validated.content,
            size: validated.sizeBytes
          });
          await bridge.adjustProjectStorageBytes(projectId, validated.sizeBytes);
          await this.repo.createRevisionAndPrune({
            fileId: created._id.toString(),
            projectId,
            content: created.content,
            version: created.version,
            size: created.size
          });
          byLower.set(safe.folded, created);
          createdCount += 1;
        } catch (err) {
          if (err instanceof AppError && err.code === 'QUOTA_EXCEEDED') {
            throw err;
          }
          skippedCount += 1;
        }
        continue;
      }

      if (existing.content === validated.content) {
        continue;
      }

      const deltaBytes = validated.sizeBytes - existing.size;
      if (deltaBytes > 0) {
        await reserveUserStorage(userId, deltaBytes, this.maxUserStorageBytes());
      }
      const updated = await this.repo.updateContentWithVersion({
        projectId,
        fileId: existing._id.toString(),
        baseVersion: existing.version,
        content: validated.content,
        size: validated.sizeBytes
      });
      if (!updated) {
        if (deltaBytes > 0) {
          await releaseUserStorage(userId, deltaBytes);
        }
        skippedCount += 1;
        continue;
      }
      if (deltaBytes < 0) {
        await releaseUserStorage(userId, Math.abs(deltaBytes));
      }
      await bridge.adjustProjectStorageBytes(projectId, deltaBytes);
      await this.repo.createRevisionAndPrune({
        fileId: updated._id.toString(),
        projectId,
        content: updated.content,
        version: updated.version,
        size: updated.size
      });
      byLower.set(safe.folded, updated);
      updatedCount += 1;
    }

    return {
      createdCount,
      updatedCount,
      skippedCount,
      totalFiles: byLower.size
    };
  }
}
