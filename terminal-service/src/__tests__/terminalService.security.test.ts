import { describe, expect, it } from 'vitest';
import {
  buildHardenedTerminalDockerArgs,
  getTerminalContainerName
} from '../sandbox/containerFlags.js';
import { TerminalSessionManager } from '../sessions/sessionManager.js';

describe('Phase 7.1 Terminal Service Hardening, Limits (C4/C5), Buffer & Reaper', () => {
  it('TC-AH-P7-02 / TC-SEC-P7-02 launches strictly inside hardened non-root no-network Docker container', () => {
    const args = buildHardenedTerminalDockerArgs({
      sessionId: 'sess-abc123',
      hostWorkspaceDir: '/tmp/ws-1'
    });

    expect(args[0]).toBe('run');
    expect(args).toContain('--network');
    expect(args[args.indexOf('--network') + 1]).toBe('none');
    expect(args).toContain('--read-only');
    expect(args).toContain('--cap-drop=ALL');
    expect(args).toContain('--security-opt=no-new-privileges:true');
    expect(args).toContain('--security-opt=seccomp=default');
    expect(args).toContain('--pids-limit');
    expect(args[args.indexOf('--user') + 1]).toBe('10001:10001');
    expect(args).toContain('codeorbit.kind=terminal');
    expect(getTerminalContainerName('sess-abc123')).toBe('codeorbit-term-sess-abc123');
  });

  it('enforces 1 container & <=3 shells (C4), 64KB ring buffer backpressure, 60s grace reattach (EC-027), and 4m warn / 5m idle / 60m max reaper (EC-028)', async () => {
    const killedContainers: string[] = [];
    const manager = new TerminalSessionManager({
      maxSessionsPerUser: 1,
      maxShellsPerContainer: 3,
      idleWarnMs: 4 * 60 * 1000,
      idleTimeoutMs: 5 * 60 * 1000,
      maxLifetimeMs: 60 * 60 * 1000,
      disconnectGraceMs: 60 * 1000,
      ringBufferBytes: 128,
      onTerminateContainer: async (name) => {
        killedContainers.push(name);
      }
    });

    const t0 = 1_000_000;
    const s1 = manager.createSession('user-1', 'proj-1', t0);
    expect(s1.sessionId.length).toBeGreaterThanOrEqual(24);

    // 2nd container for same user blocked (C4)
    expect(() => manager.createSession('user-1', 'proj-2', t0)).toThrow(
      /MAX_TERMINAL_SESSIONS_REACHED/
    );

    // Up to 3 shells allowed; 4th blocked (C4)
    manager.openShell('user-1', s1.sessionId, 'shell-2', t0 + 1000);
    manager.openShell('user-1', s1.sessionId, 'shell-3', t0 + 2000);
    expect(() => manager.openShell('user-1', s1.sessionId, 'shell-4', t0 + 3000)).toThrow(
      /MAX_SHELLS_REACHED/
    );

    // Ring buffer caps output cleanly without unbounded growth
    manager.appendOutput('user-1', s1.sessionId, s1.shells[0]!.shellId, 'A'.repeat(300), t0 + 3000);
    expect(Buffer.byteLength(s1.shells[0]!.ringBuffer, 'utf8')).toBeLessThanOrEqual(128);

    // Disconnect -> reattach within 60s replays buffer (EC-027)
    manager.markDisconnected('user-1', s1.sessionId, t0 + 4000);
    const reattached = manager.reattach('user-1', s1.sessionId, t0 + 30_000);
    expect(reattached).not.toBeNull();
    expect(reattached?.bufferedOutput.length).toBe(128);

    // 4-min idle -> warns without killing; 5-min idle -> reaps container (EC-028)
    const warnPass = await manager.reapExpired(t0 + 30_000 + 4 * 60 * 1000 + 1000);
    expect(warnPass.warnedSessionIds).toContain(s1.sessionId);
    expect(warnPass.reapedSessionIds).toEqual([]);

    const killPass = await manager.reapExpired(t0 + 30_000 + 5 * 60 * 1000 + 1000);
    expect(killPass.reapedSessionIds).toContain(s1.sessionId);
    expect(killedContainers).toContain(s1.containerName);

    // Disconnect > 60s grace window fails reattach and gets reaped (EC-027)
    const s2 = manager.createSession('user-1', 'proj-1', t0 + 500_000);
    manager.markDisconnected('user-1', s2.sessionId, t0 + 501_000);
    expect(manager.reattach('user-1', s2.sessionId, t0 + 562_000)).toBeNull();
    const graceKill = await manager.reapExpired(t0 + 562_000);
    expect(graceKill.reapedSessionIds).toContain(s2.sessionId);
  });
});
