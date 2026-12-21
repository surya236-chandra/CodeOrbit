import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import type { FilesService } from './service.js';

export class FilesController {
  constructor(private readonly filesService: FilesService) {}

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const files = await this.filesService.listFiles(
        req.auth.userId,
        String(req.params.projectId)
      );
      sendSuccess(res, { files }, 200);
    } catch (err) {
      next(err);
    }
  };

  getOne = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const file = await this.filesService.getFile(
        req.auth.userId,
        String(req.params.projectId),
        String(req.params.fileId)
      );
      sendSuccess(res, { file }, 200);
    } catch (err) {
      next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const result = await this.filesService.createFile(
        req.auth.userId,
        String(req.params.projectId),
        req.body
      );
      sendSuccess(res, result, 201);
    } catch (err) {
      next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const result = await this.filesService.updateFile(
        req.auth.userId,
        String(req.params.projectId),
        String(req.params.fileId),
        req.body
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  rename = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const file = await this.filesService.renameFile(
        req.auth.userId,
        String(req.params.projectId),
        String(req.params.fileId),
        req.body.newPath
      );
      sendSuccess(res, { file }, 200);
    } catch (err) {
      next(err);
    }
  };

  renameFolder = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const result = await this.filesService.renameFolder(
        req.auth.userId,
        String(req.params.projectId),
        req.body
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const result = await this.filesService.deleteFile(
        req.auth.userId,
        String(req.params.projectId),
        String(req.params.fileId)
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  revisions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const revisions = await this.filesService.listRevisions(
        req.auth.userId,
        String(req.params.projectId),
        String(req.params.fileId)
      );
      sendSuccess(res, { revisions }, 200);
    } catch (err) {
      next(err);
    }
  };

  restore = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const file = await this.filesService.restoreFile(
        req.auth.userId,
        String(req.params.projectId),
        String(req.params.fileId),
        req.body?.revisionId
      );
      sendSuccess(res, { file }, 200);
    } catch (err) {
      next(err);
    }
  };

  search = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const q = String(req.query.q ?? '');
      const isRegex = Boolean(req.query.isRegex);
      const matches = await this.filesService.searchFiles(
        req.auth.userId,
        String(req.params.projectId),
        q,
        isRegex
      );
      sendSuccess(res, { matches }, 200);
    } catch (err) {
      next(err);
    }
  };
}
