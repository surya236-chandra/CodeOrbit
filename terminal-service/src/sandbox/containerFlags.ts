export interface HardenedTerminalContainerOptions {
  sessionId: string;
  hostWorkspaceDir: string;
  image?: string;
  memoryMb?: number;
  pidsLimit?: number;
  cpus?: number;
  networkMode?: 'none';
}

export function getTerminalContainerName(sessionId: string): string {
  const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return `codeorbit-term-${safe}`;
}

/**
 * Builds hardened Docker arguments for isolated per-user workspace terminal containers
 * (Phase 7.1 / TC-SEC-P7-02 / TC-AH-P7-02):
 * - NEVER spawns a host shell outside an isolated container
 * - Non-root UID/GID (10001:10001), --network none by default, --read-only root FS
 * - Strict PID, memory (no swap), CPU, cap-drop=ALL, no-new-privileges, seccomp
 */
export function buildHardenedTerminalDockerArgs(
  options: HardenedTerminalContainerOptions
): string[] {
  const containerName = getTerminalContainerName(options.sessionId);
  const memoryFlag = `${options.memoryMb ?? 256}m`;
  const pidsLimit = String(options.pidsLimit ?? 64);
  const cpus = String(options.cpus ?? 0.5);
  const image = options.image ?? 'node:22-alpine';

  return [
    'run',
    '--rm',
    '-i',
    '--name',
    containerName,
    '--label',
    'codeorbit.managed=true',
    '--label',
    'codeorbit.kind=terminal',
    '--label',
    `codeorbit.sessionId=${options.sessionId}`,
    '--user',
    '10001:10001',
    '--network',
    options.networkMode ?? 'none',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,size=64m',
    '--pids-limit',
    pidsLimit,
    '--memory',
    memoryFlag,
    '--memory-swap',
    memoryFlag,
    '--cpus',
    cpus,
    '--cap-drop=ALL',
    '--security-opt=no-new-privileges:true',
    '--security-opt=seccomp=default',
    '-v',
    `${options.hostWorkspaceDir}:/workspace:ro`,
    '-w',
    '/workspace',
    image,
    '/bin/sh'
  ];
}
