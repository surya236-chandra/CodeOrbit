import { Sandbox, type NetworkPolicy, type SandboxRegion } from '@vercel/sandbox';
import type { AppEnv } from '../../config/env.js';

export const SANDBOX_WORKSPACE_DIR = '/vercel/workspace';

export interface VercelSandboxConfig {
  token: string;
  teamId: string;
  projectId: string;
  region: SandboxRegion;
  baseSandboxName: string;
}

export function resolveVercelSandboxConfig(env: AppEnv): VercelSandboxConfig | null {
  if (env.SANDBOX_PROVIDER === 'docker') {
    return null;
  }
  const token = env.VERCEL_TOKEN.trim();
  const teamId = env.VERCEL_TEAM_ID.trim();
  const projectId = env.VERCEL_PROJECT_ID.trim();
  if (!token || !teamId || !projectId) {
    return null;
  }
  return {
    token,
    teamId,
    projectId,
    region: (env.VERCEL_SANDBOX_REGION.trim() || 'bom1') as SandboxRegion,
    baseSandboxName: env.VERCEL_BASE_SANDBOX_NAME.trim() || 'codeorbit-base-runtimes'
  };
}

const inFlightBasePrep = new Map<string, Promise<void>>();

/**
 * Ensures the persistent base runtime sandbox (`codeorbit-base-runtimes`) exists with a fresh snapshot
 * containing Node 24, Bun, Python 3.14 + pip + uv, OpenJDK 21 (`javac`/`java`), GCC (`g++`), `tsx`, and Git.
 * Memoized across concurrent callers so startup/cold-start rebuilds never race.
 */
export async function ensureCodeOrbitBaseSandbox(
  config: VercelSandboxConfig,
  forceRebuild = false
): Promise<void> {
  const key = `${config.teamId}:${config.projectId}:${config.baseSandboxName}`;
  const pending = inFlightBasePrep.get(key);
  if (pending) {
    return pending;
  }

  const task = (async () => {
    const creds = {
      token: config.token,
      teamId: config.teamId,
      projectId: config.projectId
    };

    if (!forceRebuild) {
      try {
        const existing = await Sandbox.get({
          name: config.baseSandboxName,
          resume: false,
          ...creds
        });
        if (existing.currentSnapshotId) {
          return;
        }
        // Named sandbox exists without a snapshot; remove and recreate cleanly
        await existing.delete().catch(() => undefined);
      } catch {
        // Not found yet — proceed to build base runtime snapshot
      }
    } else {
      try {
        const stale = await Sandbox.get({
          name: config.baseSandboxName,
          resume: false,
          ...creds
        });
        await stale.delete().catch(() => undefined);
      } catch {
        // Already absent
      }
    }

    const base = await Sandbox.create({
      name: config.baseSandboxName,
      persistent: true,
      region: config.region,
      resources: { vcpus: 2 },
      timeout: 300_000,
      snapshotExpiration: 0,
      networkPolicy: 'allow-all',
      ...creds
    });

    try {
      const install = await base.runCommand({
        cmd: 'bash',
        args: [
          '-c',
          [
            'apt-get update -qq',
            'DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends g++ openjdk-21-jdk-headless python3-venv',
            'rm -rf /var/lib/apt/lists/*',
            'npm install -g tsx --silent',
            `mkdir -p ${SANDBOX_WORKSPACE_DIR}`,
            `chown ubuntu:ubuntu ${SANDBOX_WORKSPACE_DIR}`
          ].join(' && ')
        ],
        sudo: true,
        timeoutMs: 180_000
      });

      if (install.exitCode !== 0) {
        const errText = await install.stderr().catch(() => '');
        throw new Error(
          `Failed to bootstrap base sandbox runtimes (exit ${install.exitCode}): ${errText.slice(0, 400)}`
        );
      }
    } finally {
      // Stopping a persistent sandbox automatically takes its reusable snapshot
      await base.stop().catch(() => undefined);
    }
  })().finally(() => {
    inFlightBasePrep.delete(key);
  });

  inFlightBasePrep.set(key, task);
  return task;
}

export interface ForkFromBaseOptions {
  timeoutMs: number;
  vcpus: number;
  networkPolicy: NetworkPolicy;
  ports?: number[];
  tags?: Record<string, string>;
  signal?: AbortSignal;
}

/**
 * Forks an ephemeral Firecracker microVM from the pre-baked CodeOrbit base runtime snapshot (~0.6s cold start).
 * Self-heals automatically if the base snapshot has expired or was deleted.
 */
export async function forkFromCodeOrbitBase(
  config: VercelSandboxConfig,
  options: ForkFromBaseOptions
): Promise<Sandbox> {
  await ensureCodeOrbitBaseSandbox(config, false);

  const forkOnce = () =>
    Sandbox.fork({
      sourceSandbox: config.baseSandboxName,
      persistent: false,
      region: config.region,
      resources: { vcpus: options.vcpus },
      timeout: options.timeoutMs,
      networkPolicy: options.networkPolicy,
      ...(options.ports && options.ports.length > 0 ? { ports: options.ports } : {}),
      ...(options.tags ? { tags: options.tags } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
      token: config.token,
      teamId: config.teamId,
      projectId: config.projectId
    });

  try {
    return await forkOnce();
  } catch (err) {
    if (options.signal?.aborted) {
      throw err;
    }
    // Snapshot may have expired or been evicted; rebuild base once and retry
    await ensureCodeOrbitBaseSandbox(config, true);
    return forkOnce();
  }
}
