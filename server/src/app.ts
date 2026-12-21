import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type { Logger } from 'pino';
import type { AppEnv } from './config/env.js';
import { buildFeatureFlags } from './config/features.js';
import { createLogger } from './config/logger.js';
import { createErrorHandler } from './core/http/errorHandler.js';
import { notFoundHandler } from './core/http/notFound.js';
import { requestIdMiddleware } from './core/http/requestId.js';
import { type Mailer, createMailer } from './core/mail/mailer.js';
import { createCorsMiddleware, createHelmetMiddleware } from './core/security/middleware.js';
import { MemoryRateLimitStore, type RateLimitStore } from './core/security/rateLimit.js';
import { noSqlSanitizeMiddleware } from './core/security/sanitize.js';
import type { JwtKeyRing } from './core/security/tokens.js';
import type { AuthStatusChecker } from './middleware/auth.js';
import type { AdminService, ForceDisconnectUserFn } from './modules/admin/index.js';
import type { AiProviderGateway } from './modules/ai/index.js';
import type {
  ExecutionEventEmitter,
  ExecutionGuardStore,
  ExecutionsService,
  RunnerClient
} from './modules/executions/index.js';
import type { ExtensionsService } from './modules/extensions/index.js';
import type { GitHubApiClient } from './modules/github/index.js';
import type { ReadinessChecks } from './modules/health/index.js';
import type { LanguagesService } from './modules/languages/index.js';
import type { PracticeService } from './modules/practice/index.js';
import type { TerminalSandboxProvider, TerminalService } from './modules/terminal/index.js';
import type { UsersService } from './modules/users/index.js';
import { createV1RouterWithServices } from './routes/v1/index.js';

export interface CreateAppOptions {
  env: AppEnv;
  readinessChecks: ReadinessChecks;
  logger?: Logger;
  jsonBodyLimit?: string;
  mailer?: Mailer;
  rateLimitStore?: RateLimitStore;
  keyRing?: JwtKeyRing;
  refreshGraceMs?: number;
  loginRateLimitMax?: number;
  runnerClient?: RunnerClient;
  terminalSandboxProvider?: TerminalSandboxProvider | null;
  executionGuardStore?: ExecutionGuardStore;
  executionEventEmitter?: ExecutionEventEmitter | null;
  githubApiClient?: GitHubApiClient;
  aiProviderGateway?: AiProviderGateway;
  onForceDisconnectUser?: ForceDisconnectUserFn;
}

export interface AppWithServices {
  app: Express;
  languagesService: LanguagesService;
  executionsService: ExecutionsService;
  practiceService: PracticeService;
  terminalService: TerminalService;
  extensionsService: ExtensionsService;
  adminService: AdminService;
  usersService: UsersService;
  keyRing: JwtKeyRing;
  authStatusChecker: AuthStatusChecker;
}

/**
 * Creates Express app + service handles (no `.listen()`), directly testable via Supertest and Socket.IO.
 */
export function createAppWithServices(options: CreateAppOptions): AppWithServices {
  const app = express();
  const logger = options.logger ?? createLogger();
  const featureFlags = buildFeatureFlags(options.env);
  let mailer: Mailer;
  if (options.mailer) {
    mailer = options.mailer;
  } else {
    const resolvedMailer = createMailer(options.env);
    mailer = resolvedMailer.mailer;
    logger.info({ emailTransport: resolvedMailer.transport }, 'Outbound email transport ready');
  }
  const rateLimitStore = options.rateLimitStore ?? new MemoryRateLimitStore();

  app.disable('x-powered-by');
  if (options.env.NODE_ENV === 'production') {
    // Trust first reverse-proxy hop (Railway/Render/Nginx/Cloudflare) for accurate req.ip & Secure cookies
    app.set('trust proxy', 1);
  }

  app.use(requestIdMiddleware);
  app.use(createHelmetMiddleware());
  app.use(createCorsMiddleware([options.env.CLIENT_ORIGIN]));
  app.use(cookieParser());
  app.use(express.json({ limit: options.jsonBodyLimit ?? '384kb' }));
  app.use(noSqlSanitizeMiddleware);

  const v1 = createV1RouterWithServices({
    env: options.env,
    readinessChecks: options.readinessChecks,
    featureFlags,
    mailer,
    rateLimitStore,
    keyRing: options.keyRing,
    refreshGraceMs: options.refreshGraceMs,
    loginRateLimitMax: options.loginRateLimitMax,
    runnerClient: options.runnerClient,
    terminalSandboxProvider: options.terminalSandboxProvider,
    executionGuardStore: options.executionGuardStore,
    executionEventEmitter: options.executionEventEmitter,
    githubApiClient: options.githubApiClient,
    aiProviderGateway: options.aiProviderGateway,
    onForceDisconnectUser: options.onForceDisconnectUser
  });

  app.use('/api/v1', v1.router);

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return {
    app,
    languagesService: v1.languagesService,
    executionsService: v1.executionsService,
    practiceService: v1.practiceService,
    terminalService: v1.terminalService,
    extensionsService: v1.extensionsService,
    adminService: v1.adminService,
    usersService: v1.usersService,
    keyRing: v1.keyRing,
    authStatusChecker: v1.authStatusChecker
  };
}

/**
 * Express app factory (no `.listen()`), directly testable via Supertest.
 */
export function createApp(options: CreateAppOptions): Express {
  return createAppWithServices(options).app;
}
