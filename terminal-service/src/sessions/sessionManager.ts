import crypto from 'node:crypto';
import {
  MAX_SHELLS_PER_CONTAINER,
  TERMINAL_DISCONNECT_GRACE_SEC,
  TERMINAL_MAX_LIFETIME_MIN,
  type TerminalSessionStatus
} from '@codeorbit/shared';
import { getTerminalContainerName } from '../sandbox/containerFlags.js';

export const DEFAULT_RING_BUFFER_BYTES = 64 * 1024; // 64 KB bounded backpressure buffer

export interface ManagedShell {
  shellId: string;
  label: string;
  ringBuffer: string;
  createdAtMs: number;
}

export interface ManagedTerminalSession {
  sessionId: string;
  userId: string;
  projectId: string;
  containerName: string;
  status: TerminalSessionStatus;
  shells: ManagedShell[];
  createdAtMs: number;
  lastActiveAtMs: number;
  disconnectedAtMs: number | null;
  idleWarned: boolean;
}

export interface TerminalSessionManagerOptions {
  maxSessionsPerUser?: number;
  maxShellsPerContainer?: number;
  idleTimeoutMs?: number;
  idleWarnMs?: number;
  maxLifetimeMs?: number;
  disconnectGraceMs?: number;
  ringBufferBytes?: number;
  onTerminateContainer?: (containerName: string) => Promise<void>;
}

/**
 * Isolated per-user terminal session lifecycle manager (Phase 7.1):
 * - CSPRNG unguessable session IDs (EC-026)
 * - 1 workspace container per user / max 3 shells per container (Conflict C4)
 * - 5-min idle timeout (warn at 4m) & 60-min max lifetime (Conflict C5 / EC-028)
 * - 60s disconnect grace window with 64 KB bounded ring buffer replay (EC-027)
 */
export class TerminalSessionManager {
  private readonly sessions = new Map<string, ManagedTerminalSession>();
  private readonly maxSessionsPerUser: number;
  private readonly maxShellsPerContainer: number;
  private readonly idleTimeoutMs: number;
  private readonly idleWarnMs: number;
  private readonly maxLifetimeMs: number;
  private readonly disconnectGraceMs: number;
  private readonly ringBufferBytes: number;
  private readonly onTerminateContainer: (containerName: string) => Promise<void>;

  constructor(options: TerminalSessionManagerOptions = {}) {
    this.maxSessionsPerUser = options.maxSessionsPerUser ?? 1;
    this.maxShellsPerContainer = options.maxShellsPerContainer ?? MAX_SHELLS_PER_CONTAINER;
    this.idleTimeoutMs = options.idleTimeoutMs ?? 5 * 60 * 1000;
    this.idleWarnMs = options.idleWarnMs ?? 4 * 60 * 1000;
    this.maxLifetimeMs = options.maxLifetimeMs ?? TERMINAL_MAX_LIFETIME_MIN * 60 * 1000;
    this.disconnectGraceMs = options.disconnectGraceMs ?? TERMINAL_DISCONNECT_GRACE_SEC * 1000;
    this.ringBufferBytes = options.ringBufferBytes ?? DEFAULT_RING_BUFFER_BYTES;
    this.onTerminateContainer = options.onTerminateContainer ?? (async () => undefined);
  }

  createSession(userId: string, projectId: string, nowMs = Date.now()): ManagedTerminalSession {
    const activeForUser = [...this.sessions.values()].filter(
      (s) => s.userId === userId && s.status !== 'terminated'
    );
    if (activeForUser.length >= this.maxSessionsPerUser) {
      throw new Error(`MAX_TERMINAL_SESSIONS_REACHED:${this.maxSessionsPerUser}`);
    }

    const sessionId = crypto.randomBytes(24).toString('base64url');
    const session: ManagedTerminalSession = {
      sessionId,
      userId,
      projectId,
      containerName: getTerminalContainerName(sessionId),
      status: 'active',
      shells: [
        {
          shellId: crypto.randomBytes(12).toString('base64url'),
          label: 'shell-1',
          ringBuffer: '',
          createdAtMs: nowMs
        }
      ],
      createdAtMs: nowMs,
      lastActiveAtMs: nowMs,
      disconnectedAtMs: null,
      idleWarned: false
    };

    this.sessions.set(sessionId, session);
    return session;
  }

  getOwnedSession(userId: string, sessionId: string): ManagedTerminalSession | null {
    const session = this.sessions.get(sessionId);
    if (!session || session.userId !== userId || session.status === 'terminated') {
      return null;
    }
    return session;
  }

  openShell(userId: string, sessionId: string, label: string, nowMs = Date.now()): ManagedShell {
    const session = this.getOwnedSession(userId, sessionId);
    if (!session) throw new Error('SESSION_NOT_FOUND');
    if (session.shells.length >= this.maxShellsPerContainer) {
      throw new Error(`MAX_SHELLS_REACHED:${this.maxShellsPerContainer}`);
    }
    const shell: ManagedShell = {
      shellId: crypto.randomBytes(12).toString('base64url'),
      label,
      ringBuffer: '',
      createdAtMs: nowMs
    };
    session.shells.push(shell);
    session.lastActiveAtMs = nowMs;
    session.idleWarned = false;
    return shell;
  }

  appendOutput(
    userId: string,
    sessionId: string,
    shellId: string,
    chunk: string,
    nowMs = Date.now()
  ): void {
    const session = this.getOwnedSession(userId, sessionId);
    if (!session) return;
    const shell = session.shells.find((s) => s.shellId === shellId) ?? session.shells[0];
    if (!shell) return;

    const combined = shell.ringBuffer + chunk;
    const bytes = Buffer.from(combined, 'utf8');
    if (bytes.byteLength <= this.ringBufferBytes) {
      shell.ringBuffer = combined;
    } else {
      shell.ringBuffer = bytes.subarray(bytes.byteLength - this.ringBufferBytes).toString('utf8');
    }
    session.lastActiveAtMs = nowMs;
    session.idleWarned = false;
  }

  markDisconnected(userId: string, sessionId: string, nowMs = Date.now()): boolean {
    const session = this.getOwnedSession(userId, sessionId);
    if (!session) return false;
    session.status = 'disconnected';
    session.disconnectedAtMs = nowMs;
    return true;
  }

  reattach(
    userId: string,
    sessionId: string,
    nowMs = Date.now()
  ): { session: ManagedTerminalSession; bufferedOutput: string } | null {
    const session = this.getOwnedSession(userId, sessionId);
    if (!session) return null;

    if (
      session.status === 'disconnected' &&
      session.disconnectedAtMs !== null &&
      nowMs - session.disconnectedAtMs > this.disconnectGraceMs
    ) {
      return null;
    }

    session.status = 'active';
    session.disconnectedAtMs = null;
    session.lastActiveAtMs = nowMs;
    session.idleWarned = false;
    return {
      session,
      bufferedOutput: session.shells[0]?.ringBuffer ?? ''
    };
  }

  async terminateSession(userId: string, sessionId: string): Promise<boolean> {
    const session = this.getOwnedSession(userId, sessionId);
    if (!session) return false;
    session.status = 'terminated';
    this.sessions.delete(sessionId);
    await this.onTerminateContainer(session.containerName);
    return true;
  }

  /**
   * Reaps idle (>=5m), max-lifetime (>=60m), and grace-expired disconnected (>60s) sessions,
   * and emits 4-minute idle warnings (EC-027 / EC-028 / C5).
   */
  async reapExpired(nowMs = Date.now()): Promise<{
    warnedSessionIds: string[];
    reapedSessionIds: string[];
  }> {
    const warnedSessionIds: string[] = [];
    const reapedSessionIds: string[] = [];

    for (const [id, session] of this.sessions.entries()) {
      const idleElapsed = nowMs - session.lastActiveAtMs;
      const totalElapsed = nowMs - session.createdAtMs;
      const disconnectElapsed =
        session.status === 'disconnected' && session.disconnectedAtMs !== null
          ? nowMs - session.disconnectedAtMs
          : 0;

      const expired =
        idleElapsed >= this.idleTimeoutMs ||
        totalElapsed >= this.maxLifetimeMs ||
        (session.status === 'disconnected' && disconnectElapsed > this.disconnectGraceMs);

      if (expired) {
        session.status = 'terminated';
        this.sessions.delete(id);
        await this.onTerminateContainer(session.containerName);
        reapedSessionIds.push(id);
      } else if (
        session.status === 'active' &&
        !session.idleWarned &&
        idleElapsed >= this.idleWarnMs
      ) {
        session.idleWarned = true;
        warnedSessionIds.push(id);
      }
    }

    return { warnedSessionIds, reapedSessionIds };
  }
}
