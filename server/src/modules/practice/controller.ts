import type { DsaDifficulty, DsaTopic } from '@codeorbit/shared';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import type { PracticeService } from './service.js';

export class PracticeController {
  constructor(private readonly practiceService: PracticeService) {}

  dashboard = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const tz = typeof req.query.tz === 'string' && req.query.tz.length > 0 ? req.query.tz : 'UTC';
      const dashboard = await this.practiceService.getDashboard(req.auth.userId, tz);
      sendSuccess(res, dashboard, 200);
    } catch (err) {
      next(err);
    }
  };

  listProblems = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const topic =
        typeof req.query.topic === 'string' && req.query.topic.length > 0
          ? (req.query.topic as DsaTopic)
          : undefined;
      const difficulty =
        typeof req.query.difficulty === 'string' && req.query.difficulty.length > 0
          ? (req.query.difficulty as DsaDifficulty)
          : undefined;
      const status =
        req.query.status === 'solved' || req.query.status === 'unsolved' ? req.query.status : 'all';
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const parsedLimit = Number(req.query.limit ?? 50);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(1, parsedLimit), 100) : 50;

      const result = await this.practiceService.listProblems(req.auth.userId, {
        topic,
        difficulty,
        status,
        search,
        limit
      });
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  getProblem = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const problem = await this.practiceService.getProblemDetail(
        req.auth.userId,
        String(req.params.slug)
      );
      sendSuccess(res, { problem }, 200);
    } catch (err) {
      next(err);
    }
  };

  runSample = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const result = await this.practiceService.runSampleTests(
        req.auth.userId,
        String(req.params.slug),
        req.body
      );
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  submit = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const idempotencyKey = req.header('idempotency-key');
      const result = await this.practiceService.submitSolution(
        req.auth.userId,
        String(req.params.slug),
        req.body,
        idempotencyKey
      );
      sendSuccess(res, result, result.deduplicated ? 200 : 201);
    } catch (err) {
      next(err);
    }
  };

  listSubmissions = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const problemSlug =
        typeof req.query.problemSlug === 'string' && req.query.problemSlug.length > 0
          ? req.query.problemSlug
          : undefined;
      const cursor =
        typeof req.query.cursor === 'string' && req.query.cursor.length > 0
          ? req.query.cursor
          : undefined;
      const parsedLimit = Number(req.query.limit ?? 20);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(1, parsedLimit), 50) : 20;

      const result = await this.practiceService.listSubmissions(req.auth.userId, {
        problemSlug,
        limit,
        cursor
      });
      sendSuccess(res, result, 200);
    } catch (err) {
      next(err);
    }
  };

  getSubmission = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) throw new AppError('UNAUTHENTICATED');
      const submission = await this.practiceService.getSubmission(
        req.auth.userId,
        String(req.params.submissionId)
      );
      sendSuccess(res, { submission }, 200);
    } catch (err) {
      next(err);
    }
  };
}
