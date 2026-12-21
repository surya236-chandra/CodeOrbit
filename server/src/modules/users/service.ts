import {
  ACCOUNT_DELETION_GRACE_DAYS,
  type AccountDeletionStatusDto,
  type PurgeCascadeResultDto,
  type RequestAccountDeleteBody,
  type UpdateUserProfileBody,
  type UpdateUserSettingsBody,
  type UserDataExportDto,
  type UserSettingsDto,
  normalizeIanaTimeZone
} from '@codeorbit/shared';
import { anonymizeUserAuditLogs, recordAuditLog } from '../../core/audit/auditLog.model.js';
import { AppError } from '../../core/errors/AppError.js';
import type { Mailer } from '../../core/mail/mailer.js';
import type { ForceDisconnectUserFn } from '../admin/index.js';
import type { AiService } from '../ai/index.js';
import type { AuthRepository } from '../auth/index.js';
import type { DocsHubService } from '../docs-hub/index.js';
import type { ExecutionsService } from '../executions/index.js';
import type { ExtensionsService } from '../extensions/index.js';
import type { GitHubService } from '../github/index.js';
import type { GoalsService } from '../goals/index.js';
import type { PracticeService } from '../practice/index.js';
import type { ProjectsService } from '../projects/index.js';
import type { TerminalService } from '../terminal/index.js';

export interface UsersServiceDeps {
  authRepo: AuthRepository;
  projectsService: ProjectsService;
  executionsService: ExecutionsService;
  practiceService: PracticeService;
  githubService: GitHubService;
  docsHubService: DocsHubService;
  goalsService: GoalsService;
  aiService: AiService;
  terminalService: TerminalService;
  extensionsService: ExtensionsService;
  mailer: Mailer;
  onForceDisconnectUser?: ForceDisconnectUserFn;
}

const GRACE_MS = ACCOUNT_DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000;

/**
 * Account lifecycle service (Phase 8.2):
 * - Profile & IANA timezone management (EC-040: future windows use new TZ, history untouched)
 * - GDPR JSON + projects/files data export (strictly redacts secrets/tokens/hidden tests)
 * - 7-day grace deletion request + idempotent cascade purge saga (EC-025) preserving anonymized AuditLogs
 */
export class UsersService {
  private onForceDisconnectUser: ForceDisconnectUserFn | null;

  constructor(private readonly deps: UsersServiceDeps) {
    this.onForceDisconnectUser = deps.onForceDisconnectUser ?? null;
  }

  setForceDisconnectHandler(fn: ForceDisconnectUserFn | null): void {
    this.onForceDisconnectUser = fn;
  }

  async getProfileAndSettings(userId: string): Promise<{
    user: {
      id: string;
      name: string;
      email: string;
      role: 'user' | 'admin';
      timezone: string;
      emailVerified: boolean;
      createdAt: string;
    };
    settings: UserSettingsDto;
    deletion: AccountDeletionStatusDto;
  }> {
    const user = await this.deps.authRepo.findUserById(userId);
    if (!user) {
      throw new AppError('NOT_FOUND');
    }
    const settingsDoc = await this.deps.authRepo.getOrCreateSettings(userId);

    const scheduledPurgeAt = user.deletedAt
      ? new Date(user.deletedAt.getTime() + GRACE_MS).toISOString()
      : null;

    return {
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        timezone: user.timezone,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt.toISOString()
      },
      settings: {
        theme: settingsDoc.theme,
        aiConsent: settingsDoc.aiConsent,
        editorPreferences: {
          fontSize: settingsDoc.editorPreferences.fontSize,
          tabSize: settingsDoc.editorPreferences.tabSize,
          wordWrap: settingsDoc.editorPreferences.wordWrap,
          minimap: settingsDoc.editorPreferences.minimap
        }
      },
      deletion: {
        status: user.status,
        deletedAt: user.deletedAt ? user.deletedAt.toISOString() : null,
        scheduledPurgeAt,
        graceDays: ACCOUNT_DELETION_GRACE_DAYS
      }
    };
  }

  async updateProfile(
    userId: string,
    body: UpdateUserProfileBody
  ): Promise<{
    user: {
      id: string;
      name: string;
      email: string;
      role: 'user' | 'admin';
      timezone: string;
      emailVerified: boolean;
    };
    timezoneNotice: string | null;
  }> {
    const existing = await this.deps.authRepo.findUserById(userId);
    if (!existing) throw new AppError('NOT_FOUND');

    const safeTz = body.timezone ? normalizeIanaTimeZone(body.timezone) : undefined;
    const updated = await this.deps.authRepo.updateUserProfile(userId, {
      name: body.name,
      timezone: safeTz
    });
    if (!updated) throw new AppError('NOT_FOUND');

    const tzChanged = Boolean(safeTz && safeTz !== existing.timezone);
    return {
      user: {
        id: updated._id.toString(),
        name: updated.name,
        email: updated.email,
        role: updated.role,
        timezone: updated.timezone,
        emailVerified: updated.emailVerified
      },
      timezoneNotice: tzChanged
        ? `Timezone updated to ${updated.timezone}. Future streaks and goals use this timezone; historical DailyStats remain unchanged (EC-040).`
        : null
    };
  }

  async updateSettings(userId: string, body: UpdateUserSettingsBody): Promise<UserSettingsDto> {
    const doc = await this.deps.authRepo.updateSettings(userId, body);
    return {
      theme: doc.theme,
      aiConsent: doc.aiConsent,
      editorPreferences: {
        fontSize: doc.editorPreferences.fontSize,
        tabSize: doc.editorPreferences.tabSize,
        wordWrap: doc.editorPreferences.wordWrap,
        minimap: doc.editorPreferences.minimap
      }
    };
  }

  /**
   * Produces a structured GDPR export bundle for the authenticated user.
   * Never includes password hashes, encrypted GitHub/AI keys, session hashes, or hidden DSA test cases.
   */
  async exportUserData(userId: string, ip: string): Promise<UserDataExportDto> {
    const user = await this.deps.authRepo.findUserById(userId);
    if (!user) throw new AppError('NOT_FOUND');

    const [settingsDoc, projects, submissionsCount, goalsCount, bookmarksCount] = await Promise.all(
      [
        this.deps.authRepo.getOrCreateSettings(userId),
        this.deps.projectsService.exportUserProjectsBundle(userId),
        this.deps.practiceService.countUserSubmissions(userId),
        this.deps.goalsService.countUserGoals(userId),
        this.deps.docsHubService.countUserBookmarks(userId)
      ]
    );

    await recordAuditLog({
      actorId: userId,
      action: 'user.data_exported',
      resourceId: userId,
      ip,
      meta: { projectsCount: projects.length }
    });

    return {
      exportedAt: new Date().toISOString(),
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        timezone: user.timezone,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt.toISOString()
      },
      settings: {
        theme: settingsDoc.theme,
        aiConsent: settingsDoc.aiConsent,
        editorPreferences: {
          fontSize: settingsDoc.editorPreferences.fontSize,
          tabSize: settingsDoc.editorPreferences.tabSize,
          wordWrap: settingsDoc.editorPreferences.wordWrap,
          minimap: settingsDoc.editorPreferences.minimap
        }
      },
      projects,
      submissionsCount,
      goalsCount,
      bookmarksCount
    };
  }

  /**
   * Soft-deletes account with a 7-day grace window, revokes all active sessions/jobs/sockets immediately (EC-025).
   */
  async requestAccountDeletion(
    userId: string,
    body: RequestAccountDeleteBody,
    ip: string
  ): Promise<AccountDeletionStatusDto> {
    const user = await this.deps.authRepo.findUserById(userId);
    if (!user) throw new AppError('NOT_FOUND');

    if (body.confirmEmail.toLowerCase() !== user.email.toLowerCase()) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Confirmation email does not match your account email'
      );
    }

    // EC-050: never leave platform with zero active admins
    if (user.role === 'admin' && user.status === 'active') {
      const activeAdmins = await this.deps.authRepo.countActiveAdmins();
      if (activeAdmins <= 1) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Cannot delete the last active admin account (EC-050)'
        );
      }
    }

    const now = new Date();
    const updated = await this.deps.authRepo.updateUserStatus(userId, 'deleted', now);
    if (!updated) throw new AppError('NOT_FOUND');

    await Promise.all([
      this.deps.authRepo.revokeAllUserSessions(userId),
      this.deps.executionsService.cancelAllActiveForUser(userId),
      this.deps.terminalService.terminateAllForUser(userId)
    ]);

    if (this.onForceDisconnectUser) {
      await this.onForceDisconnectUser(userId, 'ACCOUNT_DELETED');
    }

    await recordAuditLog({
      actorId: userId,
      action: 'user.deletion_requested',
      resourceId: userId,
      ip,
      meta: {
        graceDays: ACCOUNT_DELETION_GRACE_DAYS,
        reason: body.reason ?? null
      }
    });

    const scheduledPurgeAt = new Date(now.getTime() + GRACE_MS);
    try {
      const msg = `Your CodeOrbit account (${user.email}) has been scheduled for permanent deletion on ${scheduledPurgeAt.toISOString()}. All active sessions have been signed out.`;
      await this.deps.mailer.send({
        to: user.email,
        subject: 'CodeOrbit — Account deletion scheduled (7-day grace window)',
        text: msg,
        html: `<p>${msg}</p>`
      });
    } catch {
      // Email delivery failure never blocks account deletion safety (graceful degrade)
    }

    return {
      status: 'deleted',
      deletedAt: now.toISOString(),
      scheduledPurgeAt: scheduledPurgeAt.toISOString(),
      graceDays: ACCOUNT_DELETION_GRACE_DAYS
    };
  }

  /**
   * Idempotent cascade purge saga for a single user past the 7-day grace window (EC-025).
   * Strict cascade order (PROJECT_PLAN.md §12 Phase 8.2):
   *   sessions -> executions -> submissions -> AI chats/keys -> files/revisions/projects ->
   *   git connections -> terminal sessions -> extensions -> goals/activities/bookmarks ->
   *   anonymize AuditLogs -> hard-delete user.
   */
  async purgeSingleUserCascade(userId: string): Promise<PurgeCascadeResultDto> {
    const deletedExecutions = await this.deps.executionsService.purgeUserExecutions(userId);
    const deletedSubmissions = await this.deps.practiceService.purgeUserSubmissions(userId);
    const deletedAiRecords = await this.deps.aiService.purgeUserAiData(userId);
    const deletedFilesAndProjects =
      await this.deps.projectsService.purgeUserProjectsAndFiles(userId);
    const deletedGitHubRecords = await this.deps.githubService.purgeUserGitHubData(userId);
    const deletedTerminalSessions = await this.deps.terminalService.purgeUserSessions(userId);
    const deletedExtensions = await this.deps.extensionsService.purgeUserExtensions(userId);
    const deletedGoalsAndActivity = await this.deps.goalsService.purgeUserGoalsAndActivity(userId);
    const deletedBookmarks = await this.deps.docsHubService.purgeUserBookmarks(userId);
    const anonymizedAuditLogs = await anonymizeUserAuditLogs(userId);
    const { deletedSessions, userDeleted } =
      await this.deps.authRepo.purgeAuthRecordsForUser(userId);

    await recordAuditLog({
      actorId: null,
      action: 'user.purged_cascade',
      resourceId: null,
      ip: 'system',
      meta: {
        anonymizedUser: true,
        deletedSessions,
        deletedExecutions,
        deletedSubmissions,
        deletedAiRecords,
        deletedFilesAndProjects,
        deletedGitHubRecords,
        deletedTerminalSessions,
        deletedExtensions,
        deletedGoalsAndActivity,
        deletedBookmarks
      }
    });

    return {
      userId,
      deletedSessions,
      deletedExecutions,
      deletedSubmissions,
      deletedAiRecords,
      deletedFilesAndProjects,
      deletedGitHubRecords,
      deletedTerminalSessions,
      deletedExtensions,
      deletedGoalsAndActivity,
      deletedBookmarks,
      anonymizedAuditLogs,
      userDeleted
    };
  }

  /**
   * Scheduled saga runner: purges all users whose `deletedAt <= now - 7 days` (EC-025).
   */
  async purgeExpiredDeletedUsers(now = new Date()): Promise<PurgeCascadeResultDto[]> {
    const cutoff = new Date(now.getTime() - GRACE_MS);
    const dueUsers = await this.deps.authRepo.findUsersDueForPurge(cutoff);
    const results: PurgeCascadeResultDto[] = [];
    for (const u of dueUsers) {
      results.push(await this.purgeSingleUserCascade(u._id.toString()));
    }
    return results;
  }
}
