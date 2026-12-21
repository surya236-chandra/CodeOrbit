import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MVP_LANGUAGE_IDS } from '@codeorbit/shared';
import dotenv from 'dotenv';
import type { Express } from 'express';
import { createAppWithServices } from './app.js';
import { loadEnvOrExit } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectMongo, disconnectMongo, pingMongo } from './core/db/mongo.js';
import { createMailer } from './core/mail/mailer.js';
import { createRedisClient, pingRedis } from './core/redis/client.js';
import { resolveVercelSandboxConfig } from './core/sandbox/vercelSandboxBase.js';
import { RedisRateLimitStore } from './core/security/rateLimit.js';
import {
  HttpRunnerClient,
  RedisExecutionGuardStore,
  VercelSandboxRunnerClient
} from './modules/executions/index.js';
import { VercelTerminalSandboxProvider } from './modules/terminal/index.js';
import { attachExecutionSocket } from './sockets/executionSocket.js';
import { attachTerminalNamespace } from './sockets/terminalSocket.js';

const currentFile = fileURLToPath(import.meta.url);
const rootEnvPath = path.resolve(path.dirname(currentFile), '../..', '.env');
dotenv.config({ path: rootEnvPath });
dotenv.config();

export interface HttpServerTimeouts {
  headersTimeoutMs?: number;
  requestTimeoutMs?: number;
  keepAliveTimeoutMs?: number;
}

/**
 * Creates Node HTTP server with Slowloris-hardened timeouts (EC-154).
 */
export function createHttpServer(app: Express, timeouts: HttpServerTimeouts = {}): http.Server {
  const server = http.createServer(app);
  server.keepAliveTimeout = timeouts.keepAliveTimeoutMs ?? 5000;
  server.headersTimeout = timeouts.headersTimeoutMs ?? 10000;
  server.requestTimeout = timeouts.requestTimeoutMs ?? 30000;
  return server;
}

async function bootstrap(): Promise<void> {
  const env = loadEnvOrExit();
  const logger = createLogger();
  const redis = createRedisClient(env.REDIS_URL);
  const { mailer, transport: emailTransport } = createMailer(env);
  logger.info({ emailTransport }, 'Outbound email transport configured');
  const sandboxConfig = resolveVercelSandboxConfig(env);
  const runnerClient = sandboxConfig
    ? new VercelSandboxRunnerClient(sandboxConfig)
    : new HttpRunnerClient(env.RUNNER_URL, env.RUNNER_SERVICE_TOKEN);
  const terminalSandboxProvider = sandboxConfig
    ? new VercelTerminalSandboxProvider(sandboxConfig)
    : null;
  if (sandboxConfig) {
    logger.info(
      { region: sandboxConfig.region, baseSandbox: sandboxConfig.baseSandboxName },
      'Vercel Firecracker Sandbox backend enabled for execution & interactive terminal'
    );
  }

  try {
    await connectMongo(env.MONGODB_URI);
    await redis.connect();
  } catch (err) {
    logger.warn(
      { err },
      'Startup dependency connection incomplete; /api/v1/readyz and security rate limits will fail closed (503) until dependencies recover'
    );
  }

  const {
    app,
    languagesService,
    executionsService,
    terminalService,
    adminService,
    usersService,
    keyRing,
    authStatusChecker
  } = createAppWithServices({
    env,
    logger,
    mailer,
    rateLimitStore: new RedisRateLimitStore(redis),
    executionGuardStore: new RedisExecutionGuardStore(redis),
    runnerClient,
    terminalSandboxProvider,
    readinessChecks: {
      checkMongo: pingMongo,
      checkRedis: () => pingRedis(redis)
    }
  });

  const server = createHttpServer(app, { requestTimeoutMs: 180000 });
  const executionSocket = attachExecutionSocket({
    httpServer: server,
    clientOrigin: env.CLIENT_ORIGIN,
    keyRing,
    authStatusChecker,
    isJobOwnedByUser: (userId, jobId) => executionsService.isJobOwnedByUser(userId, jobId)
  });
  executionsService.setEventEmitter(executionSocket.emitJobEvent);

  attachTerminalNamespace({
    io: executionSocket.io,
    keyRing,
    authStatusChecker,
    isSessionOwnedByUser: (userId, sessionId) =>
      terminalService.isSessionOwnedByUser(userId, sessionId),
    onDisconnectSession: (userId, sessionId) => terminalService.recordDisconnect(userId, sessionId)
  });

  // Real-time force-disconnect channel via Redis pub/sub + local fallback (EC-024 / TC-SEC-P8-02)
  const FORCE_DISCONNECT_CHANNEL = 'codeorbit:user:disconnect';
  const redisSub = createRedisClient(env.REDIS_URL);
  void redisSub
    .connect()
    .then(() => redisSub.subscribe(FORCE_DISCONNECT_CHANNEL))
    .catch((err) => {
      logger.warn({ err }, 'Redis pub/sub subscriber unavailable; using local socket disconnect');
    });
  redisSub.on('message', (_channel, rawMsg) => {
    try {
      const parsed = JSON.parse(rawMsg) as { userId?: string; reason?: string };
      if (parsed.userId) {
        void executionSocket.disconnectUserSockets(
          parsed.userId,
          parsed.reason ?? 'ACCOUNT_SUSPENDED'
        );
      }
    } catch {
      // Ignore malformed pub/sub payloads
    }
  });

  const forceDisconnectUser = async (userId: string, reason: string): Promise<void> => {
    await executionSocket.disconnectUserSockets(userId, reason);
    try {
      await redis.publish(FORCE_DISCONNECT_CHANNEL, JSON.stringify({ userId, reason }));
    } catch {
      // Local disconnect already executed if Redis is temporarily offline
    }
  };
  adminService.setForceDisconnectHandler(forceDisconnectUser);
  usersService.setForceDisconnectHandler(forceDisconnectUser);

  // Startup language verification probe (AH-04: languages remain unavailable unless runner verifies them)
  if (env.FEATURE_EXECUTION) {
    void (async () => {
      for (const langId of MVP_LANGUAGE_IDS) {
        try {
          const check = await languagesService.verifyRuntime(langId, runnerClient);
          logger.info(
            { language: langId, status: check.language.status, reason: check.reason },
            'Runtime verification probe completed'
          );
        } catch (err) {
          logger.warn({ language: langId, err }, 'Runtime verification probe failed');
        }
      }
    })();
  }

  // Periodic stuck-job & idle-terminal reaper (EC-015, EC-027, EC-028)
  const reaperTimer = setInterval(() => {
    void executionsService.reapStuckJobs(60_000).then((count) => {
      if (count > 0) {
        logger.warn({ reaped: count }, 'Reaped stuck execution jobs');
      }
    });
    void terminalService.reapExpiredSessions().then((count) => {
      if (count > 0) {
        logger.info({ reaped: count }, 'Reaped expired terminal sessions');
      }
    });
    void usersService.purgeExpiredDeletedUsers().then((purged) => {
      if (purged.length > 0) {
        logger.info(
          { purgedUsers: purged.length },
          'Purged accounts past 7-day deletion grace window'
        );
      }
    });
  }, 60_000);
  reaperTimer.unref();

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'CodeOrbit server listening');
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    clearInterval(reaperTimer);
    await executionSocket.close();
    server.close(async () => {
      await Promise.allSettled([
        executionsService.drainActiveJobs(),
        disconnectMongo(),
        redis.quit(),
        redisSub.quit()
      ]);
      logger.info('CodeOrbit server shutdown complete');
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
}

const isMainModule =
  process.argv[1] !== undefined &&
  path.resolve(currentFile).toLowerCase() === path.resolve(process.argv[1]).toLowerCase();

if (isMainModule) {
  void bootstrap();
}
