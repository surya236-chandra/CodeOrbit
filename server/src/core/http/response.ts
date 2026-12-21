import type { Response } from 'express';

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
  error: null;
  requestId: string;
}

export function getRequestId(res: Response): string {
  return typeof res.locals.requestId === 'string' ? res.locals.requestId : 'req_unknown';
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): void {
  const body: SuccessEnvelope<T> = {
    success: true,
    data,
    error: null,
    requestId: getRequestId(res)
  };
  res.status(statusCode).json(body);
}
