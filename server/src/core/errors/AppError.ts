import { ERROR_CATALOGUE, type ErrorCode } from '@codeorbit/shared';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly httpStatus: number;
  public readonly details?: unknown;
  public readonly retryAfterSec?: number;

  constructor(
    code: ErrorCode,
    message?: string,
    options?: { httpStatus?: number; details?: unknown; retryAfterSec?: number }
  ) {
    const entry = ERROR_CATALOGUE[code];
    super(message ?? entry.defaultMessage);
    this.name = 'AppError';
    this.code = code;
    this.httpStatus = options?.httpStatus ?? entry.httpStatus;
    this.details = options?.details;
    this.retryAfterSec = options?.retryAfterSec;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}
