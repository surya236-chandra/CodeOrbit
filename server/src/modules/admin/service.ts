import type {
  AdminAuditLogDto,
  AdminListUsersQuery,
  AdminQueueOverviewDto,
  AdminUserDto,
  MvpLanguageId,
  Role
} from '@codeorbit/shared';
import { listAuditLogs, recordAuditLog } from '../../core/audit/auditLog.model.js';
import { AppError } from '../../core/errors/AppError.js';
import type { AuthRepository, UserDoc } from '../auth/index.js';
import type { ExecutionsService } from '../executions/index.js';
import type { ExtensionsService } from '../extensions/index.js';
import type { LanguagesService } from '../languages/index.js';
import type { TerminalService } from '../terminal/index.js';

export type ForceDisconnectUserFn = (userId: string, reason: string) => Promise<void>;

export interface AdminServiceDeps {
  authRepo: AuthRepository;
  executionsService: ExecutionsService;
  terminalService: TerminalService;
  languagesService: LanguagesService;
  extensionsService: ExtensionsService;
  onForceDisconnectUser?: ForceDisconnectUserFn;
}

function toAdminUserDto(doc: UserDoc): AdminUserDto {
  return {
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    role: doc.role,
    status: doc.status,
    emailVerified: doc.emailVerified,
    timezone: doc.timezone,
    deletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString()
  };
}

/**
 * Admin governance & operations service (Phase 8.1).
 * Enforces last-admin invariant (EC-050), immediate session/job/socket revocation on suspend (EC-024),
 * extension moderation force-disable (EC-139), and mandatory AuditLogs on every mutation (TC-SEC-P8-03).
 */
export class AdminService {
  private onForceDisconnectUser: ForceDisconnectUserFn | null;

  constructor(private readonly deps: AdminServiceDeps) {
    this.onForceDisconnectUser = deps.onForceDisconnectUser ?? null;
  }

  setForceDisconnectHandler(fn: ForceDisconnectUserFn | null): void {
    this.onForceDisconnectUser = fn;
  }

  async listUsers(query: AdminListUsersQuery): Promise<{
    users: AdminUserDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    const res = await this.deps.authRepo.listUsersPaginated({
      page: query.page,
      limit: query.limit,
      status: query.status,
      search: query.search
    });
    return {
      users: res.users.map(toAdminUserDto),
      total: res.total,
      page: query.page,
      limit: query.limit
    };
  }

  async suspendUser(
    actorId: string,
    targetUserId: string,
    reason: string,
    ip: string
  ): Promise<{
    user: AdminUserDto;
    revokedSessions: number;
    cancelledJobs: number;
    terminatedTerminals: number;
  }> {
    const target = await this.deps.authRepo.findUserById(targetUserId);
    if (!target) {
      throw new AppError('NOT_FOUND');
    }

    // EC-050: never allow suspending the last remaining active admin
    if (target.role === 'admin' && target.status === 'active') {
      const activeAdmins = await this.deps.authRepo.countActiveAdmins();
      if (activeAdmins <= 1) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Cannot suspend the last active admin account (EC-050)'
        );
      }
    }

    const updated = await this.deps.authRepo.updateUserStatus(
      targetUserId,
      'suspended',
      target.deletedAt
    );
    if (!updated) {
      throw new AppError('NOT_FOUND');
    }

    const [revokedSessions, cancelledJobs, terminatedTerminals] = await Promise.all([
      this.deps.authRepo.revokeAllUserSessions(targetUserId),
      this.deps.executionsService.cancelAllActiveForUser(targetUserId),
      this.deps.terminalService.terminateAllForUser(targetUserId)
    ]);

    if (this.onForceDisconnectUser) {
      await this.onForceDisconnectUser(targetUserId, 'ACCOUNT_SUSPENDED');
    }

    await recordAuditLog({
      actorId,
      action: 'admin.user_suspended',
      resourceId: targetUserId,
      ip,
      meta: {
        reason,
        revokedSessions,
        cancelledJobs,
        terminatedTerminals
      }
    });

    return {
      user: toAdminUserDto(updated),
      revokedSessions,
      cancelledJobs,
      terminatedTerminals
    };
  }

  async restoreUser(actorId: string, targetUserId: string, ip: string): Promise<AdminUserDto> {
    const target = await this.deps.authRepo.findUserById(targetUserId);
    if (!target) {
      throw new AppError('NOT_FOUND');
    }
    const updated = await this.deps.authRepo.updateUserStatus(targetUserId, 'active', null);
    if (!updated) {
      throw new AppError('NOT_FOUND');
    }

    await recordAuditLog({
      actorId,
      action: 'admin.user_restored',
      resourceId: targetUserId,
      ip,
      meta: { previousStatus: target.status }
    });

    return toAdminUserDto(updated);
  }

  async updateUserRole(
    actorId: string,
    targetUserId: string,
    nextRole: Role,
    ip: string
  ): Promise<AdminUserDto> {
    const target = await this.deps.authRepo.findUserById(targetUserId);
    if (!target) {
      throw new AppError('NOT_FOUND');
    }

    // EC-050: prevent the last active admin from demoting themselves or being demoted
    if (target.role === 'admin' && nextRole !== 'admin' && target.status === 'active') {
      const activeAdmins = await this.deps.authRepo.countActiveAdmins();
      if (activeAdmins <= 1) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Cannot demote the last active admin account (EC-050)'
        );
      }
    }

    const updated = await this.deps.authRepo.updateUserRole(targetUserId, nextRole);
    if (!updated) {
      throw new AppError('NOT_FOUND');
    }

    await recordAuditLog({
      actorId,
      action: 'admin.user_role_updated',
      resourceId: targetUserId,
      ip,
      meta: { previousRole: target.role, nextRole }
    });

    return toAdminUserDto(updated);
  }

  async toggleLanguage(actorId: string, languageId: MvpLanguageId, enabled: boolean, ip: string) {
    const language = await this.deps.languagesService.setEnabled(languageId, enabled);
    await recordAuditLog({
      actorId,
      action: 'admin.language_toggled',
      resourceId: languageId,
      ip,
      meta: { enabled }
    });
    return language;
  }

  async moderateExtension(
    actorId: string,
    slug: string,
    reason: string,
    ip: string
  ): Promise<{ affectedUsers: number }> {
    const result = await this.deps.extensionsService.moderateRemoveExtension(actorId, slug, reason);
    await recordAuditLog({
      actorId,
      action: 'admin.extension_moderated',
      resourceId: slug,
      ip,
      meta: { reason, affectedUsers: result.affectedUsers }
    });
    return result;
  }

  async getQueueOverview(): Promise<AdminQueueOverviewDto> {
    const [execOverview, activeTerminalSessions] = await Promise.all([
      this.deps.executionsService.getQueueOverview(),
      this.deps.terminalService.countActiveSessions()
    ]);
    return {
      ...execOverview,
      activeTerminalSessions
    };
  }

  async listAuditLogs(query: { page: number; limit: number; action?: string }): Promise<{
    logs: AdminAuditLogDto[];
    total: number;
    page: number;
    limit: number;
  }> {
    const res = await listAuditLogs(query);
    return {
      logs: res.logs.map((l) => ({
        id: l._id.toString(),
        actorId: l.actorId ? l.actorId.toString() : null,
        action: l.action,
        resourceId: l.resourceId,
        ip: l.ip,
        timestamp: l.timestamp.toISOString(),
        meta: l.meta ?? {}
      })),
      total: res.total,
      page: query.page,
      limit: query.limit
    };
  }
}
