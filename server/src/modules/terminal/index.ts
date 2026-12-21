import {
  createTerminalSessionBodySchema,
  execTerminalCommandBodySchema,
  installTerminalPackagesBodySchema,
  openTerminalShellBodySchema,
  pushTerminalFilesBodySchema,
  removeTerminalPackagesBodySchema,
  startDevServerBodySchema,
  terminalSessionIdParamsSchema
} from '@codeorbit/shared';
import {
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
  Router
} from 'express';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import { sendSuccess } from '../../core/http/response.js';
import { createCsrfProtection } from '../../core/security/csrf.js';
import { type RateLimitStore, createRateLimiter } from '../../core/security/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import {
  type TerminalFilesBridge,
  type TerminalProjectBridge,
  TerminalService
} from './service.js';
import {
  type TerminalSandboxProvider,
  VercelTerminalSandboxProvider
} from './vercelTerminalSandbox.js';

export interface RegisterTerminalOptions {
  limits: AppLimits;
  featureTerminalEnabled: boolean;
  projectBridge: TerminalProjectBridge;
  filesBridge?: TerminalFilesBridge | null;
  sandboxProvider?: TerminalSandboxProvider | null;
  requireAuth: RequestHandler;
  rateLimitStore: RateLimitStore;
  csrfSecret: string;
}

export function registerTerminalModule(options: RegisterTerminalOptions): {
  router: Router;
  service: TerminalService;
} {
  const service = new TerminalService(
    options.projectBridge,
    options.limits,
    options.featureTerminalEnabled,
    options.filesBridge ?? null,
    options.sandboxProvider ?? null
  );
  const router = Router();
  const requireCsrf = createCsrfProtection(options.csrfSecret);

  const readLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'term-read',
    limit: 60,
    windowSec: 60
  });
  const writeLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'term-write',
    limit: 30,
    windowSec: 60
  });
  const execLimit = createRateLimiter({
    store: options.rateLimitStore,
    prefix: 'term-exec',
    limit: 40,
    windowSec: 60
  });

  router.get(
    '/terminal/sessions',
    options.requireAuth,
    readLimit,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const sessions = await service.listSessions(req.auth.userId);
        sendSuccess(res, { sessions }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ body: createTerminalSessionBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const session = await service.createSession(req.auth.userId, req.body.projectId);
        sendSuccess(res, { session }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/shells',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema, body: openTerminalShellBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const session = await service.openShell(req.auth.userId, String(req.params.sessionId));
        sendSuccess(res, { session }, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/exec',
    options.requireAuth,
    requireCsrf,
    execLimit,
    validate({ params: terminalSessionIdParamsSchema, body: execTerminalCommandBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.execCommand(
          req.auth.userId,
          String(req.params.sessionId),
          req.body
        );
        sendSuccess(res, { result }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/sync',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const sync = await service.syncWorkspaceFromSandbox(
          req.auth.userId,
          String(req.params.sessionId)
        );
        sendSuccess(res, { sync }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/push-files',
    options.requireAuth,
    requireCsrf,
    execLimit,
    validate({ params: terminalSessionIdParamsSchema, body: pushTerminalFilesBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const push = await service.pushFilesToSandbox(
          req.auth.userId,
          String(req.params.sessionId),
          req.body
        );
        sendSuccess(res, { push }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get(
    '/terminal/sessions/:sessionId/ports',
    options.requireAuth,
    readLimit,
    validate({ params: terminalSessionIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const status = await service.getPortStatus(req.auth.userId, String(req.params.sessionId));
        sendSuccess(res, status, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/start-dev',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema, body: startDevServerBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const dev = await service.startDevServer(
          req.auth.userId,
          String(req.params.sessionId),
          req.body
        );
        sendSuccess(res, { dev }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/packages',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema, body: installTerminalPackagesBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const install = await service.installPackagesInSandbox(
          req.auth.userId,
          String(req.params.sessionId),
          req.body
        );
        sendSuccess(res, { install }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/terminal/sessions/:sessionId/packages',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema, body: removeTerminalPackagesBodySchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const remove = await service.removePackagesInSandbox(
          req.auth.userId,
          String(req.params.sessionId),
          req.body
        );
        sendSuccess(res, { remove }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    '/terminal/sessions/:sessionId/reattach',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const session = await service.reattachSession(
          req.auth.userId,
          String(req.params.sessionId)
        );
        sendSuccess(res, { session }, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    '/terminal/sessions/:sessionId',
    options.requireAuth,
    requireCsrf,
    writeLimit,
    validate({ params: terminalSessionIdParamsSchema }),
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        if (!req.auth) throw new AppError('UNAUTHENTICATED');
        const result = await service.terminateSession(
          req.auth.userId,
          String(req.params.sessionId)
        );
        sendSuccess(res, result, 200);
      } catch (err) {
        next(err);
      }
    }
  );

  return { router, service };
}

export { VercelTerminalSandboxProvider };
export type { TerminalSandboxProvider, TerminalService };
