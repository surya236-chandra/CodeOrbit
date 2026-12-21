import type {
  CreateProjectBody,
  ProjectSummary,
  ProjectTemplateSummary,
  UpdateProjectBody
} from '@codeorbit/shared';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import { getUserStorageBytes, purgeUserStorageQuota } from '../../core/quota/storageQuota.js';
import { buildProjectZip, extractZipSafely } from '../../core/utils/zipSafety.js';
import { getTemplateById, listTemplateSummaries } from '../../seeds/templates.js';
import type { FilesService, ProjectOwnershipBridge } from '../files/index.js';
import type { ProjectDoc } from './model.js';
import type { ProjectsRepository } from './repository.js';

function toProjectSummary(doc: ProjectDoc): ProjectSummary {
  return {
    id: doc._id.toString(),
    name: doc.name,
    language: doc.language,
    visibility: doc.visibility,
    template: doc.template,
    templateVersion: doc.templateVersion,
    archivedAt: doc.archivedAt ? doc.archivedAt.toISOString() : null,
    storageBytes: doc.storageBytes,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString()
  };
}

function makeUniqueProjectName(desired: string, existingNames: string[]): string {
  const lowerSet = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!lowerSet.has(desired.toLowerCase())) {
    return desired;
  }
  let idx = 1;
  while (lowerSet.has(`${desired} (${idx})`.toLowerCase())) {
    idx += 1;
  }
  return `${desired} (${idx})`.slice(0, 80);
}

export class ProjectsService implements ProjectOwnershipBridge {
  constructor(
    private readonly repo: ProjectsRepository,
    private readonly filesService: FilesService,
    private readonly limits: AppLimits
  ) {}

  listTemplates(): ProjectTemplateSummary[] {
    return listTemplateSummaries();
  }

  async assertReadableProject(userId: string, projectId: string): Promise<void> {
    const project = await this.repo.findOwnedById(userId, projectId);
    if (!project) {
      throw new AppError('NOT_FOUND');
    }
  }

  async assertWritableProject(userId: string, projectId: string): Promise<void> {
    const project = await this.repo.findOwnedById(userId, projectId);
    if (!project) {
      throw new AppError('NOT_FOUND');
    }
    if (project.archivedAt !== null) {
      throw new AppError('FORBIDDEN', 'Archived projects are read-only; unarchive before editing');
    }
  }

  async adjustProjectStorageBytes(projectId: string, deltaBytes: number): Promise<void> {
    await this.repo.adjustStorageBytes(projectId, deltaBytes);
  }

  async listProjects(
    userId: string,
    includeArchived = false
  ): Promise<{ projects: ProjectSummary[]; storageUsedBytes: number; storageLimitBytes: number }> {
    const [docs, usedBytes] = await Promise.all([
      this.repo.listByOwner(userId, includeArchived),
      getUserStorageBytes(userId)
    ]);
    return {
      projects: docs.map(toProjectSummary),
      storageUsedBytes: usedBytes,
      storageLimitBytes: this.limits.storageMbPerUser * 1024 * 1024
    };
  }

  async getProject(userId: string, projectId: string): Promise<ProjectSummary> {
    const doc = await this.repo.findOwnedById(userId, projectId);
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    return toProjectSummary(doc);
  }

  async createProject(userId: string, input: CreateProjectBody): Promise<ProjectSummary> {
    const count = await this.repo.countActiveByOwner(userId);
    if (count >= this.limits.projectsPerUser) {
      throw new AppError(
        'QUOTA_EXCEEDED',
        `Maximum of ${this.limits.projectsPerUser} projects per user reached`
      );
    }

    const template = getTemplateById(input.template);
    if (!template) {
      throw new AppError('VALIDATION_FAILED', 'Unknown starter template');
    }

    const existingNames = await this.repo.findActiveNamesByOwner(userId);
    const finalName = makeUniqueProjectName(input.name, existingNames);

    const created = await this.repo.createProject({
      ownerId: userId,
      name: finalName,
      language: input.language ?? template.language,
      visibility: input.visibility,
      template: template.id,
      templateVersion: template.templateVersion
    });

    try {
      const seededBytes = await this.filesService.seedFilesInternal(
        userId,
        created._id.toString(),
        template.files
      );
      await this.repo.adjustStorageBytes(created._id.toString(), seededBytes);
      created.storageBytes = seededBytes;
      return toProjectSummary(created);
    } catch (err) {
      await this.repo.softDeleteOwned(userId, created._id.toString());
      throw err;
    }
  }

  async updateProject(
    userId: string,
    projectId: string,
    input: UpdateProjectBody
  ): Promise<ProjectSummary> {
    const patch: { name?: string; visibility?: 'private' | 'public'; archivedAt?: Date | null } =
      {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.visibility !== undefined) patch.visibility = input.visibility;
    if (input.archived !== undefined) patch.archivedAt = input.archived ? new Date() : null;

    const updated = await this.repo.updateOwned(userId, projectId, patch);
    if (!updated) {
      throw new AppError('NOT_FOUND');
    }
    return toProjectSummary(updated);
  }

  async duplicateProject(userId: string, sourceProjectId: string): Promise<ProjectSummary> {
    const count = await this.repo.countActiveByOwner(userId);
    if (count >= this.limits.projectsPerUser) {
      throw new AppError(
        'QUOTA_EXCEEDED',
        `Maximum of ${this.limits.projectsPerUser} projects per user reached`
      );
    }

    const source = await this.repo.findOwnedById(userId, sourceProjectId);
    if (!source) {
      throw new AppError('NOT_FOUND');
    }

    const sourceFiles = await this.filesService.getProjectFilesForExportInternal(
      source._id.toString()
    );
    const existingNames = await this.repo.findActiveNamesByOwner(userId);
    const copyName = makeUniqueProjectName(`${source.name} Copy`, existingNames);

    const duplicated = await this.repo.createProject({
      ownerId: userId,
      name: copyName,
      language: source.language,
      visibility: source.visibility,
      template: source.template,
      templateVersion: source.templateVersion
    });

    try {
      const copiedBytes = await this.filesService.seedFilesInternal(
        userId,
        duplicated._id.toString(),
        sourceFiles.map((f) => ({ path: f.path, content: f.content }))
      );
      await this.repo.adjustStorageBytes(duplicated._id.toString(), copiedBytes);
      duplicated.storageBytes = copiedBytes;
      return toProjectSummary(duplicated);
    } catch (err) {
      await this.repo.softDeleteOwned(userId, duplicated._id.toString());
      throw err;
    }
  }

  async deleteProject(userId: string, projectId: string): Promise<{ deleted: true }> {
    const deleted = await this.repo.softDeleteOwned(userId, projectId);
    if (!deleted) {
      throw new AppError('NOT_FOUND');
    }
    await this.filesService.softDeleteProjectFilesInternal(userId, projectId);
    return { deleted: true };
  }

  async exportProjectZip(
    userId: string,
    projectId: string
  ): Promise<{ filename: string; bytes: Uint8Array }> {
    const project = await this.repo.findOwnedById(userId, projectId);
    if (!project) {
      throw new AppError('NOT_FOUND');
    }
    const files = await this.filesService.getProjectFilesForExportInternal(projectId);
    const bytes = buildProjectZip(files.map((f) => ({ path: f.path, content: f.content })));
    const safeSlug = project.name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 50) || 'project';
    return { filename: `${safeSlug}.zip`, bytes };
  }

  /**
   * Imports a ZIP archive into an existing writable project enforcing EC-048 & EC-079.
   */
  async importProjectZip(
    userId: string,
    projectId: string,
    archiveBytes: Uint8Array
  ): Promise<{ importedCount: number; skipped: Array<{ path: string; reason: string }> }> {
    await this.assertWritableProject(userId, projectId);

    const maxTotalBytes = this.limits.storageMbPerUser * 1024 * 1024;
    const extracted = extractZipSafely(archiveBytes, {
      maxTotalBytes,
      maxFileKb: this.limits.maxFileKb
    });

    const skipped = [...extracted.skipped];
    let importedCount = 0;

    for (const entry of extracted.files) {
      try {
        await this.filesService.createFile(userId, projectId, {
          path: entry.path,
          content: entry.content
        });
        importedCount += 1;
      } catch (err) {
        if (err instanceof AppError && err.code === 'QUOTA_EXCEEDED') {
          throw err;
        }
        const reason = err instanceof AppError ? err.message : 'Could not import file';
        skipped.push({ path: entry.path, reason });
      }
    }

    return { importedCount, skipped };
  }

  /**
   * Public cross-module helper used by GitHub import (Phase 5.1) to create a project
   * populated with filtered repository files while enforcing user project & storage quotas.
   */
  async createImportedProjectInternal(
    userId: string,
    input: {
      name: string;
      files: Array<{ path: string; content: string }>;
    }
  ): Promise<ProjectSummary> {
    const count = await this.repo.countActiveByOwner(userId);
    if (count >= this.limits.projectsPerUser) {
      throw new AppError(
        'QUOTA_EXCEEDED',
        `Maximum of ${this.limits.projectsPerUser} projects per user reached`
      );
    }

    const existingNames = await this.repo.findActiveNamesByOwner(userId);
    const finalName = makeUniqueProjectName(input.name, existingNames);

    const created = await this.repo.createProject({
      ownerId: userId,
      name: finalName,
      language: 'javascript',
      visibility: 'private',
      template: 'blank-js',
      templateVersion: 1
    });

    try {
      const filesToSeed =
        input.files.length > 0 ? input.files : [{ path: 'README.md', content: `# ${finalName}\n` }];
      const bytes = await this.filesService.seedFilesInternal(
        userId,
        created._id.toString(),
        filesToSeed
      );
      await this.repo.adjustStorageBytes(created._id.toString(), bytes);
      created.storageBytes = bytes;
      return toProjectSummary(created);
    } catch (err) {
      await this.repo.softDeleteOwned(userId, created._id.toString());
      throw err;
    }
  }

  async exportUserProjectsBundle(userId: string): Promise<
    Array<{
      id: string;
      name: string;
      language: string;
      template: string;
      createdAt: string;
      files: Array<{ path: string; content: string; version: number; size: number }>;
    }>
  > {
    const projects = await this.repo.listByOwner(userId, true);
    const bundle = [];
    for (const proj of projects) {
      const pid = proj._id.toString();
      const files = await this.filesService.getProjectFilesDetailedForExportInternal(pid);
      bundle.push({
        id: pid,
        name: proj.name,
        language: proj.language,
        template: proj.template,
        createdAt: proj.createdAt.toISOString(),
        files
      });
    }
    return bundle;
  }

  async purgeUserProjectsAndFiles(userId: string): Promise<number> {
    const projectIds = await this.repo.listAllProjectIdsForOwner(userId);
    const deletedFiles = await this.filesService.hardDeleteFilesForProjectsInternal(projectIds);
    const deletedProjects = await this.repo.hardDeleteAllByOwner(userId);
    await purgeUserStorageQuota(userId);
    return deletedFiles + deletedProjects;
  }
}
