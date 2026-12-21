import mongoose from 'mongoose';
import { type FileDoc, FileModel, type FileRevisionDoc, FileRevisionModel } from './model.js';

const MAX_REVISIONS_PER_FILE = 20; // EC-077 revision storage cap

export class FilesRepository {
  async listByProject(projectId: string): Promise<FileDoc[]> {
    return FileModel.find({
      projectId: new mongoose.Types.ObjectId(projectId),
      deletedAt: null
    })
      .sort({ pathLower: 1 })
      .exec();
  }

  async findActiveById(projectId: string, fileId: string): Promise<FileDoc | null> {
    if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(fileId)) return null;
    return FileModel.findOne({
      _id: new mongoose.Types.ObjectId(fileId),
      projectId: new mongoose.Types.ObjectId(projectId),
      deletedAt: null
    }).exec();
  }

  async findAnyById(projectId: string, fileId: string): Promise<FileDoc | null> {
    if (!mongoose.isValidObjectId(projectId) || !mongoose.isValidObjectId(fileId)) return null;
    return FileModel.findOne({
      _id: new mongoose.Types.ObjectId(fileId),
      projectId: new mongoose.Types.ObjectId(projectId)
    }).exec();
  }

  async findActiveByPathLower(projectId: string, pathLower: string): Promise<FileDoc | null> {
    return FileModel.findOne({
      projectId: new mongoose.Types.ObjectId(projectId),
      pathLower,
      deletedAt: null
    }).exec();
  }

  async findByFolderPrefix(projectId: string, folderPrefixLower: string): Promise<FileDoc[]> {
    const escaped = folderPrefixLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return FileModel.find({
      projectId: new mongoose.Types.ObjectId(projectId),
      deletedAt: null,
      pathLower: { $regex: `^${escaped}/` }
    }).exec();
  }

  async createFile(input: {
    projectId: string;
    path: string;
    pathLower: string;
    content: string;
    size: number;
  }): Promise<FileDoc> {
    return FileModel.create({
      projectId: new mongoose.Types.ObjectId(input.projectId),
      path: input.path,
      pathLower: input.pathLower,
      content: input.content,
      size: input.size,
      version: 1,
      isBinary: false,
      deletedAt: null
    });
  }

  /**
   * Optimistic concurrency update (EC-003): increments version atomically ONLY when `version === baseVersion`.
   */
  async updateContentWithVersion(input: {
    projectId: string;
    fileId: string;
    baseVersion: number;
    content: string;
    size: number;
  }): Promise<FileDoc | null> {
    return FileModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(input.fileId),
        projectId: new mongoose.Types.ObjectId(input.projectId),
        deletedAt: null,
        version: input.baseVersion
      },
      {
        $set: { content: input.content, size: input.size },
        $inc: { version: 1 }
      },
      { returnDocument: 'after' }
    ).exec();
  }

  async renameFile(
    projectId: string,
    fileId: string,
    newPath: string,
    newPathLower: string
  ): Promise<FileDoc | null> {
    return FileModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(fileId),
        projectId: new mongoose.Types.ObjectId(projectId),
        deletedAt: null
      },
      {
        $set: { path: newPath, pathLower: newPathLower },
        $inc: { version: 1 }
      },
      { returnDocument: 'after' }
    ).exec();
  }

  async bulkRenamePaths(
    updates: Array<{ id: mongoose.Types.ObjectId; path: string; pathLower: string }>
  ): Promise<void> {
    if (updates.length === 0) return;
    await FileModel.bulkWrite(
      updates.map((u) => ({
        updateOne: {
          filter: { _id: u.id, deletedAt: null },
          update: {
            $set: { path: u.path, pathLower: u.pathLower },
            $inc: { version: 1 }
          }
        }
      })),
      { ordered: true }
    );
  }

  async softDeleteFile(projectId: string, fileId: string): Promise<FileDoc | null> {
    return FileModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(fileId),
        projectId: new mongoose.Types.ObjectId(projectId),
        deletedAt: null
      },
      { $set: { deletedAt: new Date() } },
      { returnDocument: 'after' }
    ).exec();
  }

  async softDeleteByProject(projectId: string): Promise<number> {
    const active = await this.listByProject(projectId);
    const totalBytes = active.reduce((acc, f) => acc + f.size, 0);
    await FileModel.updateMany(
      { projectId: new mongoose.Types.ObjectId(projectId), deletedAt: null },
      { $set: { deletedAt: new Date() } }
    ).exec();
    return totalBytes;
  }

  async restoreDeletedFile(input: {
    fileId: string;
    path: string;
    pathLower: string;
    content: string;
    size: number;
  }): Promise<FileDoc | null> {
    return FileModel.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(input.fileId) },
      {
        $set: {
          deletedAt: null,
          path: input.path,
          pathLower: input.pathLower,
          content: input.content,
          size: input.size
        },
        $inc: { version: 1 }
      },
      { returnDocument: 'after' }
    ).exec();
  }

  async createRevisionAndPrune(input: {
    fileId: string;
    projectId: string;
    content: string;
    version: number;
    size: number;
  }): Promise<FileRevisionDoc> {
    const rev = await FileRevisionModel.create({
      fileId: new mongoose.Types.ObjectId(input.fileId),
      projectId: new mongoose.Types.ObjectId(input.projectId),
      content: input.content,
      version: input.version,
      size: input.size
    });

    // EC-077: keep at most MAX_REVISIONS_PER_FILE recent snapshots per file
    const overflow = await FileRevisionModel.find({
      fileId: new mongoose.Types.ObjectId(input.fileId)
    })
      .sort({ version: -1 })
      .skip(MAX_REVISIONS_PER_FILE)
      .select('_id')
      .lean()
      .exec();

    if (overflow.length > 0) {
      await FileRevisionModel.deleteMany({
        _id: { $in: overflow.map((o) => o._id) }
      }).exec();
    }

    return rev;
  }

  async listRevisions(projectId: string, fileId: string): Promise<FileRevisionDoc[]> {
    return FileRevisionModel.find({
      projectId: new mongoose.Types.ObjectId(projectId),
      fileId: new mongoose.Types.ObjectId(fileId)
    })
      .sort({ version: -1 })
      .limit(MAX_REVISIONS_PER_FILE)
      .exec();
  }

  async findRevisionById(
    projectId: string,
    fileId: string,
    revisionId: string
  ): Promise<FileRevisionDoc | null> {
    if (!mongoose.isValidObjectId(revisionId)) return null;
    return FileRevisionModel.findOne({
      _id: new mongoose.Types.ObjectId(revisionId),
      projectId: new mongoose.Types.ObjectId(projectId),
      fileId: new mongoose.Types.ObjectId(fileId)
    }).exec();
  }

  async hardDeleteAllByProjectIds(projectIds: string[]): Promise<number> {
    const oids = projectIds
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    if (oids.length === 0) return 0;
    const [filesRes, revRes] = await Promise.all([
      FileModel.deleteMany({ projectId: { $in: oids } }).exec(),
      FileRevisionModel.deleteMany({ projectId: { $in: oids } }).exec()
    ]);
    return (filesRes.deletedCount ?? 0) + (revRes.deletedCount ?? 0);
  }
}
