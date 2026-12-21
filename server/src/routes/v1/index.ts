import type { FeatureFlags } from '@codeorbit/shared';
import { Router } from 'express';
import type { AppEnv } from '../../config/env.js';
import { buildLimits } from '../../config/limits.js';
import type { Mailer } from '../../core/mail/mailer.js';
import { resolveVercelSandboxConfig } from '../../core/sandbox/vercelSandboxBase.js';
import type { RateLimitStore } from '../../core/security/rateLimit.js';
import type { JwtKeyRing } from '../../core/security/tokens.js';
import type { AuthStatusChecker } from '../../middleware/auth.js';
import {
  type AdminService,
  type ForceDisconnectUserFn,
  registerAdminModule
} from '../../modules/admin/index.js';
import { type AiProviderGateway, registerAiModule } from '../../modules/ai/index.js';
import { registerAuthModule } from '../../modules/auth/index.js';
import { registerDocsHubModule } from '../../modules/docs-hub/index.js';
import {
  type ExecutionEventEmitter,
  type ExecutionGuardStore,
  type ExecutionsService,
  HttpRunnerClient,
  MemoryExecutionGuardStore,
  type RunnerClient,
  VercelSandboxRunnerClient,
  registerExecutionsModule
} from '../../modules/executions/index.js';
import {
  type ExtensionsService,
  registerExtensionsModule
} from '../../modules/extensions/index.js';
import { registerFilesModule } from '../../modules/files/index.js';
import { type GitHubApiClient, registerGitHubModule } from '../../modules/github/index.js';
import { registerGoalsModule } from '../../modules/goals/index.js';
import { registerHealthModule, type ReadinessChecks } from '../../modules/health/index.js';
import { type LanguagesService, registerLanguagesModule } from '../../modules/languages/index.js';
import { type PracticeService, registerPracticeModule } from '../../modules/practice/index.js';
import { registerPreviewModule } from '../../modules/preview/index.js';
import { registerProjectsModule } from '../../modules/projects/index.js';
import {
  type TerminalSandboxProvider,
  type TerminalService,
  VercelTerminalSandboxProvider,
  registerTerminalModule
} from '../../modules/terminal/index.js';
import { type UsersService, registerUsersModule } from '../../modules/users/index.js';

export interface V1RouterDeps {
  env: AppEnv;
  readinessChecks: ReadinessChecks;
  featureFlags: Readonly<FeatureFlags>;
  mailer: Mailer;
  rateLimitStore: RateLimitStore;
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

export interface V1RouterBundle {
  router: Router;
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

export function createV1RouterWithServices(deps: V1RouterDeps): V1RouterBundle {
  const router = Router();
  const limits = buildLimits(deps.env);

  const health = registerHealthModule(deps.readinessChecks, deps.featureFlags);
  router.use(health.router);

  const auth = registerAuthModule({
    env: deps.env,
    mailer: deps.mailer,
    rateLimitStore: deps.rateLimitStore,
    keyRing: deps.keyRing,
    refreshGraceMs: deps.refreshGraceMs,
    loginRateLimitMax: deps.loginRateLimitMax
  });
  router.use('/auth', auth.router);

  const files = registerFilesModule({
    limits,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const projects = registerProjectsModule({
    limits,
    filesService: files.service,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const languages = registerLanguagesModule();

  const sandboxConfig = resolveVercelSandboxConfig(deps.env);
  const runnerClient =
    deps.runnerClient ??
    (sandboxConfig
      ? new VercelSandboxRunnerClient(sandboxConfig)
      : new HttpRunnerClient(deps.env.RUNNER_URL, deps.env.RUNNER_SERVICE_TOKEN));
  const terminalSandboxProvider =
    deps.terminalSandboxProvider !== undefined
      ? deps.terminalSandboxProvider
      : sandboxConfig
        ? new VercelTerminalSandboxProvider(sandboxConfig)
        : null;
  const guardStore = deps.executionGuardStore ?? new MemoryExecutionGuardStore();

  const executions = registerExecutionsModule({
    limits,
    featureExecutionEnabled: deps.featureFlags.FEATURE_EXECUTION,
    languagesService: languages.service,
    projectBridge: projects.service,
    filesBridge: files.service,
    runnerClient,
    guardStore,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET,
    eventEmitter: deps.executionEventEmitter
  });

  const practice = registerPracticeModule({
    limits,
    featureExecutionEnabled: deps.featureFlags.FEATURE_EXECUTION,
    languagesService: languages.service,
    runnerClient,
    guardStore,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const github = registerGitHubModule({
    env: deps.env,
    limits,
    projectBridge: projects.service,
    filesBridge: files.service,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    apiClient: deps.githubApiClient
  });

  const preview = registerPreviewModule({
    projectBridge: projects.service,
    filesBridge: files.service,
    signingSecret: deps.env.CSRF_SECRET,
    clientOrigin: deps.env.CLIENT_ORIGIN,
    previewOrigin: deps.env.PREVIEW_ORIGIN,
    featurePreviewEnabled: deps.featureFlags.FEATURE_PREVIEW,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const docsHub = registerDocsHubModule({
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const goals = registerGoalsModule({
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const ai = registerAiModule({
    env: deps.env,
    limits,
    projectBridge: projects.service,
    filesBridge: files.service,
    guardStore,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    gateway: deps.aiProviderGateway
  });

  const terminal = registerTerminalModule({
    limits,
    featureTerminalEnabled: deps.featureFlags.FEATURE_TERMINAL,
    projectBridge: projects.service,
    filesBridge: files.service,
    sandboxProvider: terminalSandboxProvider,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const extensions = registerExtensionsModule({
    featureExtensionsEnabled: deps.featureFlags.FEATURE_EXTENSIONS,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const admin = registerAdminModule({
    authRepo: auth.repository,
    executionsService: executions.service,
    terminalService: terminal.service,
    languagesService: languages.service,
    extensionsService: extensions.service,
    onForceDisconnectUser: deps.onForceDisconnectUser,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  const users = registerUsersModule({
    authRepo: auth.repository,
    projectsService: projects.service,
    executionsService: executions.service,
    practiceService: practice.service,
    githubService: github.service,
    docsHubService: docsHub.service,
    goalsService: goals.service,
    aiService: ai.service,
    terminalService: terminal.service,
    extensionsService: extensions.service,
    mailer: deps.mailer,
    onForceDisconnectUser: deps.onForceDisconnectUser,
    requireAuth: auth.requireAuth,
    rateLimitStore: deps.rateLimitStore,
    csrfSecret: deps.env.CSRF_SECRET
  });

  router.use(projects.router);
  router.use(files.router);
  router.use(languages.router);
  router.use(executions.router);
  router.use(practice.router);
  router.use(github.router);
  router.use(preview.router);
  router.use(docsHub.router);
  router.use(goals.router);
  router.use(ai.router);
  router.use(terminal.router);
  router.use(extensions.router);
  router.use(admin.router);
  router.use(users.router);

  return {
    router,
    languagesService: languages.service,
    executionsService: executions.service,
    practiceService: practice.service,
    terminalService: terminal.service,
    extensionsService: extensions.service,
    adminService: admin.service,
    usersService: users.service,
    keyRing: auth.keyRing,
    authStatusChecker: auth.authStatusChecker
  };
}

export function createV1Router(deps: V1RouterDeps): Router {
  return createV1RouterWithServices(deps).router;
}
