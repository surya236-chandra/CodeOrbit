import crypto from 'node:crypto';
import {
  type ExecTerminalCommandBody,
  type InstallTerminalPackagesBody,
  MAX_SHELLS_PER_CONTAINER,
  type PushTerminalFilesBody,
  type RemoveTerminalPackagesBody,
  type StartDevServerBody,
  TERMINAL_DISCONNECT_GRACE_SEC,
  TERMINAL_MAX_LIFETIME_MIN,
  type TerminalDevServerResultDto,
  type TerminalExecResultDto,
  type TerminalInstallPackagesResultDto,
  type TerminalPortStatusDto,
  type TerminalPushFilesResultDto,
  type TerminalSessionDto,
  type TerminalSyncResultDto
} from '@codeorbit/shared';
import { Types } from 'mongoose';
import type { AppLimits } from '../../config/limits.js';
import { AppError } from '../../core/errors/AppError.js';
import { type WorkspaceSessionDoc, WorkspaceSessionModel } from './model.js';
import type { TerminalSandboxHandle, TerminalSandboxProvider } from './vercelTerminalSandbox.js';

export interface TerminalProjectBridge {
  assertReadableProject(userId: string, projectId: string): Promise<void>;
}

export interface TerminalFilesBridge {
  getProjectFilesForExportInternal(
    projectId: string
  ): Promise<Array<{ path: string; content: string; size: number }>>;
  syncExternalFilesInternal(
    userId: string,
    projectId: string,
    incomingFiles: Array<{ path: string; content: string }>
  ): Promise<TerminalSyncResultDto>;
}

function toTerminalDto(
  doc: WorkspaceSessionDoc,
  idleTimeoutMin: number,
  options: {
    bufferedOutput?: string;
    sandboxProvider: TerminalSandboxProvider | null;
    meta?: TerminalSandboxHandle | null;
  }
): TerminalSessionDto {
  const isFirecracker = options.sandboxProvider !== null;
  return {
    sessionId: doc.sessionId,
    projectId: doc.projectId.toString(),
    status: doc.status,
    shellCount: doc.shellCount,
    maxShells: MAX_SHELLS_PER_CONTAINER,
    idleTimeoutMin,
    maxLifetimeMin: TERMINAL_MAX_LIFETIME_MIN,
    networkPolicy: isFirecracker ? options.sandboxProvider!.networkPolicy : 'none',
    sandboxMode: isFirecracker ? 'firecracker' : 'console',
    ...(options.meta?.cwd ? { cwd: options.meta.cwd } : {}),
    ...(options.meta?.previewUrls ? { previewUrls: options.meta.previewUrls } : {}),
    lastActiveAt: doc.lastActiveAt.toISOString(),
    expiresAt: doc.expiresAt.toISOString(),
    ...(options.bufferedOutput !== undefined ? { bufferedOutput: options.bufferedOutput } : {})
  };
}

/**
 * Interactive Workspace Terminal registry & lifecycle service (Phase 7.1 / C4 / C5).
 * Enforces FEATURE_TERMINAL, 1 container per user, max 3 shells per container,
 * 60s disconnect grace window (EC-027), and 5m idle / 60m max-lifetime reaping (EC-028).
 * When a Firecracker `TerminalSandboxProvider` is configured, provisions isolated Linux VMs
 * with multi-language compilers, package managers, and exposed dev-server preview ports.
 */
export class TerminalService {
  private readonly buffers = new Map<string, string>();

  constructor(
    private readonly projectBridge: TerminalProjectBridge,
    private readonly limits: AppLimits,
    private readonly featureTerminalEnabled: boolean,
    private readonly filesBridge: TerminalFilesBridge | null = null,
    private readonly sandboxProvider: TerminalSandboxProvider | null = null
  ) {}

  private assertEnabled(): void {
    if (!this.featureTerminalEnabled) {
      throw new AppError('SERVICE_UNAVAILABLE', 'Interactive terminal feature is disabled');
    }
  }

  async createSession(userId: string, projectId: string): Promise<TerminalSessionDto> {
    this.assertEnabled();
    await this.projectBridge.assertReadableProject(userId, projectId);

    const activeCount = await WorkspaceSessionModel.countDocuments({
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();

    if (activeCount >= this.limits.terminalSessions) {
      throw new AppError(
        'RATE_LIMITED',
        `Maximum of ${this.limits.terminalSessions} active terminal container(s) per user reached (C4)`
      );
    }

    const sessionId = crypto.randomBytes(24).toString('base64url');
    let sandboxMeta: TerminalSandboxHandle | null = null;

    if (this.sandboxProvider) {
      const files = this.filesBridge
        ? await this.filesBridge.getProjectFilesForExportInternal(projectId)
        : [];
      try {
        sandboxMeta = await this.sandboxProvider.createWorkspaceSandbox(
          sessionId,
          files.map((f) => ({ path: f.path, content: f.content }))
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to boot isolated terminal Firecracker VM';
        throw new AppError('SERVICE_UNAVAILABLE', msg);
      }
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + TERMINAL_MAX_LIFETIME_MIN * 60 * 1000);

    try {
      const doc = await WorkspaceSessionModel.create({
        sessionId,
        userId: new Types.ObjectId(userId),
        projectId: new Types.ObjectId(projectId),
        containerId: `codeorbit-term-${sessionId.slice(0, 24)}`,
        status: 'active',
        shellCount: 1,
        lastActiveAt: now,
        disconnectedAt: null,
        expiresAt
      });

      const welcome = sandboxMeta
        ? 'CodeOrbit Firecracker Linux Sandbox ready (Ubuntu 26.04 · Node 24 · Python 3.14 · Java 21 · GCC · npm/pnpm/bun/pip/uv/git).\n'
        : 'CodeOrbit isolated terminal ready (read-only / no-network).\n';
      this.buffers.set(sessionId, welcome);
      return toTerminalDto(doc, this.limits.terminalIdleMin, {
        bufferedOutput: welcome,
        sandboxProvider: this.sandboxProvider,
        meta: sandboxMeta
      });
    } catch (err) {
      if (this.sandboxProvider) {
        await this.sandboxProvider.destroyWorkspaceSandbox(sessionId).catch(() => undefined);
      }
      throw err;
    }
  }

  async listSessions(userId: string): Promise<TerminalSessionDto[]> {
    const docs = await WorkspaceSessionModel.find({
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    })
      .sort({ createdAt: -1 })
      .exec();
    return docs.map((d) =>
      toTerminalDto(d, this.limits.terminalIdleMin, {
        sandboxProvider: this.sandboxProvider,
        meta: this.sandboxProvider?.getSessionMeta(d.sessionId) ?? null
      })
    );
  }

  async openShell(userId: string, sessionId: string): Promise<TerminalSessionDto> {
    this.assertEnabled();
    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    if (doc.shellCount >= MAX_SHELLS_PER_CONTAINER) {
      throw new AppError(
        'RATE_LIMITED',
        `Maximum of ${MAX_SHELLS_PER_CONTAINER} shells per workspace container reached (C4)`
      );
    }
    doc.shellCount += 1;
    doc.lastActiveAt = new Date();
    await doc.save();
    return toTerminalDto(doc, this.limits.terminalIdleMin, {
      sandboxProvider: this.sandboxProvider,
      meta: this.sandboxProvider?.getSessionMeta(sessionId) ?? null
    });
  }

  async execCommand(
    userId: string,
    sessionId: string,
    body: ExecTerminalCommandBody
  ): Promise<TerminalExecResultDto> {
    this.assertEnabled();
    if (!this.sandboxProvider) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Live cloud terminal sandbox is not configured on this server'
      );
    }

    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }

    // Re-hydrate VM transparently if API restarted while session DB record stayed active
    if (!this.sandboxProvider.getSessionMeta(sessionId)) {
      const files = this.filesBridge
        ? await this.filesBridge.getProjectFilesForExportInternal(doc.projectId.toString())
        : [];
      await this.sandboxProvider.createWorkspaceSandbox(
        sessionId,
        files.map((f) => ({ path: f.path, content: f.content }))
      );
    }

    doc.status = 'active';
    doc.disconnectedAt = null;
    doc.lastActiveAt = new Date();
    await doc.save();

    try {
      const res = await this.sandboxProvider.execCommand(sessionId, {
        command: body.command,
        cwd: body.cwd,
        detached: body.detached
      });
      if (body.autoSync && !body.detached && res.exitCode === 0 && this.filesBridge) {
        try {
          const files = await this.sandboxProvider.readWorkspaceFiles(
            sessionId,
            this.limits.maxFileKb
          );
          const synced = await this.filesBridge.syncExternalFilesInternal(
            userId,
            doc.projectId.toString(),
            files
          );
          return { ...res, synced };
        } catch {
          return res;
        }
      }
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terminal command execution failed';
      throw new AppError('SERVICE_UNAVAILABLE', msg);
    }
  }

  async getPortStatus(
    userId: string,
    sessionId: string
  ): Promise<{ ports: TerminalPortStatusDto[] }> {
    this.assertEnabled();
    if (!this.sandboxProvider) {
      return { ports: [] };
    }
    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    if (!this.sandboxProvider.getSessionMeta(sessionId)) {
      return { ports: [] };
    }
    const ports = await this.sandboxProvider.checkListeningPorts(sessionId);
    return { ports };
  }

  async startDevServer(
    userId: string,
    sessionId: string,
    body: StartDevServerBody
  ): Promise<TerminalDevServerResultDto> {
    this.assertEnabled();
    if (!this.sandboxProvider) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Live cloud terminal sandbox is not configured on this server'
      );
    }
    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    if (!this.sandboxProvider.getSessionMeta(sessionId)) {
      const files = this.filesBridge
        ? await this.filesBridge.getProjectFilesForExportInternal(doc.projectId.toString())
        : [];
      await this.sandboxProvider.createWorkspaceSandbox(
        sessionId,
        files.map((f) => ({ path: f.path, content: f.content }))
      );
    }

    doc.status = 'active';
    doc.disconnectedAt = null;
    doc.lastActiveAt = new Date();
    await doc.save();

    const started = await this.sandboxProvider.startDevServer(sessionId, {
      port: body.port,
      forceInstall: body.forceInstall
    });

    let synced: TerminalSyncResultDto | null = null;
    if (started.installedDeps && this.filesBridge) {
      try {
        const files = await this.sandboxProvider.readWorkspaceFiles(
          sessionId,
          this.limits.maxFileKb
        );
        synced = await this.filesBridge.syncExternalFilesInternal(
          userId,
          doc.projectId.toString(),
          files
        );
      } catch {
        synced = null;
      }
    }

    return { ...started, synced };
  }

  async removePackagesInSandbox(
    userId: string,
    sessionId: string,
    body: RemoveTerminalPackagesBody
  ): Promise<TerminalInstallPackagesResultDto> {
    this.assertEnabled();
    if (!this.sandboxProvider) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Live cloud terminal sandbox is not configured on this server'
      );
    }
    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    if (!this.sandboxProvider.getSessionMeta(sessionId)) {
      const files = this.filesBridge
        ? await this.filesBridge.getProjectFilesForExportInternal(doc.projectId.toString())
        : [];
      await this.sandboxProvider.createWorkspaceSandbox(
        sessionId,
        files.map((f) => ({ path: f.path, content: f.content }))
      );
    }

    doc.lastActiveAt = new Date();
    await doc.save();

    const removed = await this.sandboxProvider.uninstallPackages(sessionId, {
      manager: body.manager,
      packages: body.packages
    });

    let synced: TerminalSyncResultDto | null = null;
    if (removed.exitCode === 0 && this.filesBridge) {
      try {
        const files = await this.sandboxProvider.readWorkspaceFiles(
          sessionId,
          this.limits.maxFileKb
        );
        synced = await this.filesBridge.syncExternalFilesInternal(
          userId,
          doc.projectId.toString(),
          files
        );
      } catch {
        synced = null;
      }
    }

    return {
      manager: body.manager,
      packages: body.packages,
      stdout: removed.stdout,
      stderr: removed.stderr,
      exitCode: removed.exitCode,
      durationMs: removed.durationMs,
      synced
    };
  }

  async syncWorkspaceFromSandbox(
    userId: string,
    sessionId: string
  ): Promise<TerminalSyncResultDto> {
    this.assertEnabled();
    if (!this.sandboxProvider || !this.filesBridge) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Sandbox file synchronization is not available on this server'
      );
    }

    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }

    if (!this.sandboxProvider.getSessionMeta(sessionId)) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Sandbox VM is not active; start a fresh terminal session first'
      );
    }

    const files = await this.sandboxProvider.readWorkspaceFiles(sessionId, this.limits.maxFileKb);
    doc.lastActiveAt = new Date();
    await doc.save();

    return this.filesBridge.syncExternalFilesInternal(userId, doc.projectId.toString(), files);
  }

  /**
   * Live-pushes edited Monaco files directly into the running Firecracker VM (/vercel/workspace)
   * so Vite HMR / Next.js Fast Refresh / Express / Uvicorn reload immediately on save (TC-SEC-P9-02).
   */
  async pushFilesToSandbox(
    userId: string,
    sessionId: string,
    body: PushTerminalFilesBody
  ): Promise<TerminalPushFilesResultDto> {
    this.assertEnabled();
    if (!this.sandboxProvider) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Live cloud terminal sandbox is not configured on this server'
      );
    }

    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }

    if (!this.sandboxProvider.getSessionMeta(sessionId)) {
      const files = this.filesBridge
        ? await this.filesBridge.getProjectFilesForExportInternal(doc.projectId.toString())
        : [];
      await this.sandboxProvider.createWorkspaceSandbox(
        sessionId,
        files.map((f) => ({ path: f.path, content: f.content }))
      );
    }

    const result = await this.sandboxProvider.writeWorkspaceFiles(sessionId, body.files);
    doc.lastActiveAt = new Date();
    await doc.save();
    return result;
  }

  /**
   * Installs validated npm/pnpm/pip packages inside the isolated Firecracker VM using strict argv arrays
   * (zero shell injection — TC-SEC-P9-01) and syncs updated manifest files back into MongoDB.
   */
  async installPackagesInSandbox(
    userId: string,
    sessionId: string,
    body: InstallTerminalPackagesBody
  ): Promise<TerminalInstallPackagesResultDto> {
    this.assertEnabled();
    if (!this.sandboxProvider) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        'Live cloud terminal sandbox is not configured on this server'
      );
    }

    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }

    if (!this.sandboxProvider.getSessionMeta(sessionId)) {
      const files = this.filesBridge
        ? await this.filesBridge.getProjectFilesForExportInternal(doc.projectId.toString())
        : [];
      await this.sandboxProvider.createWorkspaceSandbox(
        sessionId,
        files.map((f) => ({ path: f.path, content: f.content }))
      );
    }

    doc.status = 'active';
    doc.disconnectedAt = null;
    doc.lastActiveAt = new Date();
    await doc.save();

    const installed = await this.sandboxProvider.installPackages(sessionId, {
      manager: body.manager,
      packages: body.packages,
      dev: body.dev
    });

    let synced: TerminalSyncResultDto | null = null;
    if (installed.exitCode === 0 && this.filesBridge) {
      try {
        const files = await this.sandboxProvider.readWorkspaceFiles(
          sessionId,
          this.limits.maxFileKb
        );
        synced = await this.filesBridge.syncExternalFilesInternal(
          userId,
          doc.projectId.toString(),
          files
        );
      } catch {
        synced = null;
      }
    }

    return {
      manager: body.manager,
      packages: body.packages,
      stdout: installed.stdout,
      stderr: installed.stderr,
      exitCode: installed.exitCode,
      durationMs: installed.durationMs,
      synced
    };
  }

  async recordDisconnect(userId: string, sessionId: string): Promise<void> {
    await WorkspaceSessionModel.updateOne(
      {
        sessionId,
        userId: new Types.ObjectId(userId),
        status: 'active'
      },
      { $set: { status: 'disconnected', disconnectedAt: new Date() } }
    ).exec();
  }

  async reattachSession(userId: string, sessionId: string): Promise<TerminalSessionDto> {
    this.assertEnabled();
    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();

    if (!doc) {
      throw new AppError('NOT_FOUND');
    }

    const now = Date.now();
    if (
      doc.status === 'disconnected' &&
      doc.disconnectedAt &&
      now - doc.disconnectedAt.getTime() > TERMINAL_DISCONNECT_GRACE_SEC * 1000
    ) {
      doc.status = 'terminated';
      await doc.save();
      this.buffers.delete(sessionId);
      if (this.sandboxProvider) {
        await this.sandboxProvider.destroyWorkspaceSandbox(sessionId).catch(() => undefined);
      }
      throw new AppError(
        'TOKEN_EXPIRED',
        'Terminal session expired after 60s disconnect grace window'
      );
    }

    doc.status = 'active';
    doc.disconnectedAt = null;
    doc.lastActiveAt = new Date(now);
    await doc.save();
    return toTerminalDto(doc, this.limits.terminalIdleMin, {
      bufferedOutput: this.buffers.get(sessionId) ?? '',
      sandboxProvider: this.sandboxProvider,
      meta: this.sandboxProvider?.getSessionMeta(sessionId) ?? null
    });
  }

  async terminateSession(userId: string, sessionId: string): Promise<{ terminated: true }> {
    const doc = await WorkspaceSessionModel.findOneAndUpdate(
      {
        sessionId,
        userId: new Types.ObjectId(userId),
        status: { $ne: 'terminated' }
      },
      { $set: { status: 'terminated' } },
      { returnDocument: 'after' }
    ).exec();
    if (!doc) {
      throw new AppError('NOT_FOUND');
    }
    this.buffers.delete(sessionId);
    if (this.sandboxProvider) {
      await this.sandboxProvider.destroyWorkspaceSandbox(sessionId).catch(() => undefined);
    }
    return { terminated: true };
  }

  async isSessionOwnedByUser(userId: string, sessionId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(userId)) return false;
    const doc = await WorkspaceSessionModel.findOne({
      sessionId,
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    })
      .select('_id')
      .lean()
      .exec();
    return doc !== null;
  }

  /**
   * Reaps idle (>= terminalIdleMin), max-lifetime, and expired disconnect-grace (>60s) containers (EC-027 / EC-028).
   */
  async reapExpiredSessions(now = new Date()): Promise<number> {
    const idleCutoff = new Date(now.getTime() - this.limits.terminalIdleMin * 60 * 1000);
    const graceCutoff = new Date(now.getTime() - TERMINAL_DISCONNECT_GRACE_SEC * 1000);

    const expired = await WorkspaceSessionModel.find({
      status: { $in: ['active', 'disconnected'] },
      $or: [
        { lastActiveAt: { $lte: idleCutoff } },
        { expiresAt: { $lte: now } },
        { status: 'disconnected', disconnectedAt: { $lte: graceCutoff } }
      ]
    }).exec();

    for (const doc of expired) {
      doc.status = 'terminated';
      await doc.save();
      this.buffers.delete(doc.sessionId);
      if (this.sandboxProvider) {
        await this.sandboxProvider.destroyWorkspaceSandbox(doc.sessionId).catch(() => undefined);
      }
    }

    return expired.length;
  }

  async terminateAllForUser(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const active = await WorkspaceSessionModel.find({
      userId: new Types.ObjectId(userId),
      status: { $in: ['active', 'disconnected'] }
    }).exec();
    for (const doc of active) {
      doc.status = 'terminated';
      await doc.save();
      this.buffers.delete(doc.sessionId);
      if (this.sandboxProvider) {
        await this.sandboxProvider.destroyWorkspaceSandbox(doc.sessionId).catch(() => undefined);
      }
    }
    return active.length;
  }

  async countActiveSessions(): Promise<number> {
    return WorkspaceSessionModel.countDocuments({
      status: { $in: ['active', 'disconnected'] }
    }).exec();
  }

  async purgeUserSessions(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    await this.terminateAllForUser(userId);
    const res = await WorkspaceSessionModel.deleteMany({
      userId: new Types.ObjectId(userId)
    }).exec();
    return res.deletedCount ?? 0;
  }
}
