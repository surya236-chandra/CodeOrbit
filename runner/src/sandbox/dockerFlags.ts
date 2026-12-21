import type { LanguageLimitsDto } from '@codeorbit/shared';

export interface HardenedDockerRunOptions {
  jobId: string;
  image: string;
  hostWorkspaceDir: string;
  shellCommand: string;
  limits: LanguageLimitsDto;
}

export function getContainerName(jobId: string): string {
  const safeId = jobId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return `codeorbit-job-${safeId}`;
}

/**
 * Builds the mandatory hardened Docker container flag array (docs/02-security-rules.md §6):
 * - Non-root UID/GID (10001:10001)
 * - Zero network egress (--network none)
 * - Read-only root FS (--read-only) + bounded tmpfs
 * - PID limit (--pids-limit) blocking fork bombs (EC-013)
 * - Memory & disabled swap (--memory == --memory-swap) blocking memory bombs (EC-011)
 * - Dropped Linux capabilities (--cap-drop=ALL) + no-new-privileges + seccomp
 * - Unique managed labels for orphan container reaping (EC-158)
 */
export function buildHardenedDockerArgs(options: HardenedDockerRunOptions): string[] {
  const containerName = getContainerName(options.jobId);
  const memoryFlag = `${options.limits.memoryMb}m`;

  return [
    'run',
    '--rm',
    '-i',
    '--name',
    containerName,
    '--label',
    'codeorbit.managed=true',
    '--label',
    `codeorbit.jobId=${options.jobId}`,
    '--user',
    '10001:10001',
    '--network',
    'none',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,size=64m',
    '--pids-limit',
    String(options.limits.pidsLimit),
    '--memory',
    memoryFlag,
    '--memory-swap',
    memoryFlag,
    '--cpus',
    String(options.limits.cpus),
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--security-opt=seccomp=default',
    '-v',
    `${options.hostWorkspaceDir}:/workspace:ro`,
    '-w',
    '/workspace',
    options.image,
    'sh',
    '-c',
    options.shellCommand
  ];
}
