import crypto from 'node:crypto';
import { executionLanguageSchema, runnerExecuteRequestSchema } from '@codeorbit/shared';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { SandboxExecutor } from '../sandbox/executor.js';

export interface RunnerApiOptions {
  serviceToken: string;
  executor: SandboxExecutor;
}

function constantTimeTokenEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Narrow internal Runner HTTP API (ADR-004 / TC-SEC-P3-07):
 * Authenticated strictly by RUNNER_SERVICE_TOKEN via X-Runner-Token header — never user JWTs.
 */
export function createRunnerApp(options: RunnerApiOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));

  const requireServiceToken = (req: Request, res: Response, next: NextFunction): void => {
    const provided = req.header('x-runner-token') ?? '';
    if (!provided || !constantTimeTokenEquals(provided, options.serviceToken)) {
      res.status(401).json({
        success: false,
        data: null,
        error: { code: 'UNAUTHENTICATED', message: 'Invalid runner service token' }
      });
      return;
    }
    next();
  };

  app.get('/internal/health', requireServiceToken, async (_req, res) => {
    const disk = await options.executor.checkDiskCapacity();
    if (!disk.ok) {
      res.status(503).json({
        success: false,
        data: null,
        error: { code: 'RUNNER_UNAVAILABLE', message: 'Runner disk space below threshold' }
      });
      return;
    }
    res.status(200).json({ success: true, data: { status: 'ok', freeBytes: disk.freeBytes } });
  });

  app.post('/internal/execute', requireServiceToken, async (req, res) => {
    const parsed = runnerExecuteRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        data: null,
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Invalid execution payload',
          details: parsed.error.issues
        }
      });
      return;
    }

    const disk = await options.executor.checkDiskCapacity();
    if (!disk.ok) {
      res.status(503).json({
        success: false,
        data: null,
        error: { code: 'RUNNER_UNAVAILABLE', message: 'Runner disk space below threshold' }
      });
      return;
    }

    const result = await options.executor.execute(parsed.data);
    res.status(200).json({ success: true, data: result });
  });

  app.post('/internal/cancel/:jobId', requireServiceToken, async (req, res) => {
    const cancelled = await options.executor.cancel(String(req.params.jobId ?? ''));
    res.status(200).json({ success: true, data: { cancelled } });
  });

  app.post('/internal/verify/:language', requireServiceToken, async (req, res) => {
    const parsed = executionLanguageSchema.safeParse(req.params.language);
    if (!parsed.success) {
      res.status(422).json({
        success: false,
        data: null,
        error: { code: 'LANGUAGE_UNAVAILABLE', message: 'Unsupported language id' }
      });
      return;
    }
    const check = await options.executor.verifyLanguage(parsed.data);
    res.status(200).json({ success: true, data: check });
  });

  return app;
}
