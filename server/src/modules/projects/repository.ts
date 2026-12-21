import type { ProjectLanguage, TemplateId } from '@codeorbit/shared';
import mongoose from 'mongoose';
import { type ProjectDoc, ProjectModel } from './model.js';

export class ProjectsRepository {
  async countActiveByOwner(ownerId: string): Promise<number> {
    return ProjectModel.countDocuments({
      ownerId: new mongoose.Types.ObjectId(ownerId),
      deletedAt: null
    }).exec();
  }

  async listByOwner(ownerId: string, includeArchived = false): Promise<ProjectDoc[]> {
    return ProjectModel.find({
      ownerId: new mongoose.Types.ObjectId(ownerId),
      deletedAt: null,
      ...(includeArchived ? {} : { archivedAt: null })
    })
      .sort({ updatedAt: -1 })
      .exec();
  }

  async findOwnedById(ownerId: string, projectId: string): Promise<ProjectDoc | null> {
    if (!mongoose.isValidObjectId(ownerId) || !mongoose.isValidObjectId(projectId)) return null;
    return ProjectModel.findOne({
      _id: new mongoose.Types.ObjectId(projectId),
      ownerId: new mongoose.Types.ObjectId(ownerId),
      deletedAt: null
    }).exec();
  }

  async findActiveNamesByOwner(ownerId: string): Promise<string[]> {
    const docs = await ProjectModel.find({
      ownerId: new mongoose.Types.ObjectId(ownerId),
      deletedAt: null
    })
      .select('name')
      .lean()
      .exec();
    return docs.map((d) => d.name);
  }

  async createProject(input: {
    ownerId: string;
    name: string;
    language: ProjectLanguage;
    visibility: 'private' | 'public';
    template: TemplateId;
    templateVersion: number;
  }): Promise<ProjectDoc> {
    return ProjectModel.create({
      ownerId: new mongoose.Types.ObjectId(input.ownerId),
      name: input.name,
      language: input.language,
      visibility: input.visibility,
      template: input.template,
      templateVersion: input.templateVersion,
      archivedAt: null,
      deletedAt: null,
      storageBytes: 0
    });
  }

  async updateOwned(
    ownerId: string,
    projectId: string,
    patch: { name?: string; visibility?: 'private' | 'public'; archivedAt?: Date | null }
  ): Promise<ProjectDoc | null> {
    return ProjectModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(projectId),
        ownerId: new mongoose.Types.ObjectId(ownerId),
        deletedAt: null
      },
      { $set: patch },
      { returnDocument: 'after' }
    ).exec();
  }

  async adjustStorageBytes(projectId: string, deltaBytes: number): Promise<void> {
    if (deltaBytes === 0) return;
    await ProjectModel.updateOne(
      { _id: new mongoose.Types.ObjectId(projectId) },
      [{ $set: { storageBytes: { $max: [0, { $add: ['$storageBytes', deltaBytes] }] } } }],
      { updatePipeline: true }
    ).exec();
  }

  async softDeleteOwned(ownerId: string, projectId: string): Promise<ProjectDoc | null> {
    return ProjectModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(projectId),
        ownerId: new mongoose.Types.ObjectId(ownerId),
        deletedAt: null
      },
      { $set: { deletedAt: new Date() } },
      { returnDocument: 'after' }
    ).exec();
  }

  async listAllProjectIdsForOwner(ownerId: string): Promise<string[]> {
    if (!mongoose.isValidObjectId(ownerId)) return [];
    const docs = await ProjectModel.find({ ownerId: new mongoose.Types.ObjectId(ownerId) })
      .select('_id')
      .lean()
      .exec();
    return docs.map((d) => d._id.toString());
  }

  async hardDeleteAllByOwner(ownerId: string): Promise<number> {
    if (!mongoose.isValidObjectId(ownerId)) return 0;
    const res = await ProjectModel.deleteMany({
      ownerId: new mongoose.Types.ObjectId(ownerId)
    }).exec();
    return res.deletedCount ?? 0;
  }
}
