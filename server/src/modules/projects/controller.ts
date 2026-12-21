import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import type { ProjectsService } from './service.js';

export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  templates = (_req: Request, res: Response): void => {
    sendSuccess(res, { templates: this.projectsService.listTemplates() }, 200);
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const includeArchived = req.query.includeArchived === 'true';
      const result = await this.projectsService.listProjects(req.auth.userId, includeArchived);
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  getOne = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const project = await this.projectsService.getProject(
        req.auth.userId,
        String(req.params.projectId)
      );
      sendSuccess(res, { project }, 200);
    } catch (err) {
      next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const project = await this.projectsService.createProject(req.auth.userId, req.body);
      sendSuccess(res, { project }, 201);
    } catch (err) {
      next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const project = await this.projectsService.updateProject(
        req.auth.userId,
        String(req.params.projectId),
        req.body
      );
      sendSuccess(res, { project }, 200);
    } catch (err) {
      next(err);
    }
  };

  duplicate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const project = await this.projectsService.duplicateProject(
        req.auth.userId,
        String(req.params.projectId)
      );
      sendSuccess(res, { project }, 201);
    } catch (err) {
      next(err);
    }
  };

  archive = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const archived = req.body?.archived !== false;
      const project = await this.projectsService.updateProject(
        req.auth.userId,
        String(req.params.projectId),
        { archived }
      );
      sendSuccess(res, { project }, 200);
    } catch (err) {
      next(err);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const result = await this.projectsService.deleteProject(
        req.auth.userId,
        String(req.params.projectId)
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  exportZip = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const { filename, bytes } = await this.projectsService.exportProjectZip(
        req.auth.userId,
        String(req.params.projectId)
      );
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.status(200).send(Buffer.from(bytes));
    } catch (err) {
      next(err);
    }
  };

  importZip = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const rawBody = req.body;
      let archiveBytes: Uint8Array;
      if (Buffer.isBuffer(rawBody)) {
        archiveBytes = new Uint8Array(rawBody);
      } else if (typeof rawBody?.archiveBase64 === 'string') {
        archiveBytes = new Uint8Array(Buffer.from(rawBody.archiveBase64, 'base64'));
      } else {
        throw new AppError('ARCHIVE_REJECTED', 'Provide a ZIP binary body or archiveBase64 field');
      }

      const result = await this.projectsService.importProjectZip(
        req.auth.userId,
        String(req.params.projectId),
        archiveBytes
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };
}
