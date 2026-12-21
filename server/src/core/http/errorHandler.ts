import type { NextFunction, Request, Response } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import { AppError } from '../errors/AppError.js';
import { getRequestId } from './response.js';

interface BodyParserError extends Error {
  status?: number;
  type?: string;
}

interface MongoServerError extends Error {
  code?: number;
}

export function createErrorHandler(logger: Logger) {
  return function errorHandler(
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
  ): void {
    const requestId = getRequestId(res);

    if (err instanceof AppError) {
      if (err.retryAfterSec !== undefined) {
        res.setHeader('Retry-After', String(err.retryAfterSec));
      }
      res.status(err.httpStatus).json({
        success: false,
        data: null,
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {})
        },
        requestId
      });
      return;
    }

    if (err instanceof ZodError) {
      const details = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      }));
      res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Request validation failed',
          details
        },
        requestId
      });
      return;
    }

    const bodyErr = err as BodyParserError | undefined;
    if (bodyErr && bodyErr.type === 'entity.too.large') {
      res.status(413).json({
        success: false,
        data: null,
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Request payload exceeds size limit'
        },
        requestId
      });
      return;
    }

    if (bodyErr && bodyErr.type === 'entity.parse.failed') {
      res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Malformed JSON payload'
        },
        requestId
      });
      return;
    }

    // EC-148: Map MongoDB duplicate-key race cleanly to 409
    const mongoErr = err as MongoServerError | undefined;
    if (mongoErr && mongoErr.code === 11000) {
      res.status(409).json({
        success: false,
        data: null,
        error: {
          code: 'FILE_EXISTS',
          message: 'Duplicate resource conflict'
        },
        requestId
      });
      return;
    }

    logger.error({ err, requestId }, 'Unhandled server error');
    res.status(500).json({
      success: false,
      data: null,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred'
      },
      requestId
    });
  };
}
