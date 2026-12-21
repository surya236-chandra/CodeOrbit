import type { AppEnv } from './env.js';

export interface AppLimits {
  projectsPerUser: number;
  storageMbPerUser: number;
  maxFileKb: number;
  concurrentExecPerUser: number;
  dailyExecutions: number;
  execTimeoutSec: number;
  execMemoryMb: number;
  outputKb: number;
  terminalSessions: number;
  terminalIdleMin: number;
  aiDailyLimit: number;
}

export function buildLimits(env: AppEnv): AppLimits {
  return Object.freeze({
    projectsPerUser: env.LIMIT_PROJECTS_PER_USER,
    storageMbPerUser: env.LIMIT_STORAGE_MB_PER_USER,
    maxFileKb: env.LIMIT_MAX_FILE_KB,
    concurrentExecPerUser: env.LIMIT_CONCURRENT_EXEC_PER_USER,
    dailyExecutions: env.LIMIT_DAILY_EXECUTIONS,
    execTimeoutSec: env.LIMIT_EXEC_TIMEOUT_SEC,
    execMemoryMb: env.LIMIT_EXEC_MEMORY_MB,
    outputKb: env.LIMIT_OUTPUT_KB,
    terminalSessions: env.LIMIT_TERMINAL_SESSIONS,
    terminalIdleMin: env.LIMIT_TERMINAL_IDLE_MIN,
    aiDailyLimit: env.AI_DAILY_LIMIT
  });
}
