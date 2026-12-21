import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import type { ExecutionsService } from './service.js';

export class ExecutionsController {
  constructor(private readonly executionsService: ExecutionsService) {}

  create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const idempotencyKey = req.header('idempotency-key');
      const result = await this.executionsService.createExecution(
        req.auth.userId,
        req.body,
        idempotencyKey
      );
      sendSuccess(res, result, result.deduplicated ? 200 : 202);
    } catch (err) {
      next(err);
    }
  };

  getOne = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const job = await this.executionsService.getExecution(
        req.auth.userId,
        String(req.params.executionId)
      );
      sendSuccess(res, { job }, 200);
    } catch (err) {
      next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const parsedLimit = Number(req.query.limit ?? 20);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(1, parsedLimit), 50) : 20;
      const projectId =
        typeof req.query.projectId === 'string' && req.query.projectId.length > 0
          ? req.query.projectId
          : undefined;
      const cursor =
        typeof req.query.cursor === 'string' && req.query.cursor.length > 0
          ? req.query.cursor
          : undefined;

      const result = await this.executionsService.listExecutions(req.auth.userId, {
        projectId,
        limit,
        cursor
      });
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  queue = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const status = await this.executionsService.getQueueStatus();
      sendSuccess(res, status, 200);
    } catch (err) {
      next(err);
    }
  };

  cancel = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const job = await this.executionsService.cancelExecution(
        req.auth.userId,
        String(req.params.executionId)
      );
      sendSuccess(res, { job }, 200);
    } catch (err) {
      next(err);
    }
  };
}
