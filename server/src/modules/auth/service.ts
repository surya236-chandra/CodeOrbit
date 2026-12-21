import crypto from 'node:crypto';
import {
  type LoginBody,
  type PublicUser,
  type RegisterBody,
  type ResetPasswordBody,
  type SessionSummary,
  normalizeEmail
} from '@codeorbit/shared';
import type { AppEnv } from '../../config/env.js';
import { recordAuditLog } from '../../core/audit/auditLog.model.js';
import { AppError } from '../../core/errors/AppError.js';
import type { Mailer } from '../../core/mail/mailer.js';
import {
  buildAlreadyRegisteredEmailTemplate,
  buildPasswordResetEmailTemplate,
  buildVerifyEmailTemplate
} from '../../core/mail/templates.js';
import { hashPassword, verifyPasswordTimingSafe } from '../../core/security/password.js';
import {
  type JwtKeyRing,
  generateOpaqueToken,
  hashToken,
  signAccessToken
} from '../../core/security/tokens.js';
import type { UserDoc } from './model.js';
import type { AuthRepository } from './repository.js';

export interface RequestMeta {
  ip: string;
  userAgent: string;
}

export interface IssuedAuthTokens {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  user: PublicUser;
}

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_REFRESH_GRACE_MS = 5000; // 5s multi-tab single-flight grace window (EC-022)

function toPublicUser(doc: UserDoc): PublicUser {
  return {
    id: doc._id.toString(),
    name: doc.name,
    email: doc.email,
    role: doc.role,
    timezone: doc.timezone,
    emailVerified: doc.emailVerified,
    status: doc.status,
    createdAt: doc.createdAt.toISOString()
  };
}

export class AuthService {
  // Single-flight grace cache maps rotated old tokenHash -> { nextTokens, expiresAt } for EC-022
  private readonly refreshGraceCache = new Map<
    string,
    { issued: IssuedAuthTokens; expiresAt: number }
  >();

  constructor(
    private readonly repo: AuthRepository,
    private readonly mailer: Mailer,
    private readonly env: AppEnv,
    private readonly keyRing: JwtKeyRing,
    private readonly refreshGraceMs = DEFAULT_REFRESH_GRACE_MS
  ) {}

  private pruneGraceCache(): void {
    const now = Date.now();
    for (const [k, entry] of this.refreshGraceCache.entries()) {
      if (entry.expiresAt <= now) {
        this.refreshGraceCache.delete(k);
      }
    }
  }

  private async sendEmailSafely(payload: Parameters<Mailer['send']>[0]): Promise<void> {
    try {
      await this.mailer.send(payload);
    } catch (err) {
      // Graceful degrade: never fail account signup/reset with 500 if an SMTP host blocks egress or times out
      console.error(
        'Outbound email delivery failed (graceful degrade):',
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  /**
   * Registers a user with anti-enumeration guarantee (EC-053):
   * Existing emails return the identical generic success message while sending an out-of-band notice.
   */
  async register(input: RegisterBody, meta: RequestMeta): Promise<{ message: string }> {
    const { email, emailCanonical } = normalizeEmail(input.email);
    const existing = await this.repo.findUserByEmail(email);

    const genericResponse = {
      message: 'If this email is eligible, a verification link has been sent.'
    };

    if (existing) {
      const tpl = buildAlreadyRegisteredEmailTemplate({
        email,
        loginUrl: `${this.env.CLIENT_ORIGIN}/login`,
        forgotUrl: `${this.env.CLIENT_ORIGIN}/forgot-password`
      });
      await this.sendEmailSafely({
        to: email,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
        metadata: { kind: 'already_registered' }
      });
      return genericResponse;
    }

    const passwordHash = await hashPassword(input.password);
    const user = await this.repo.createUserWithSettings({
      name: input.name,
      email,
      emailCanonical,
      passwordHash,
      timezone: input.timezone
    });

    await this.issueVerificationEmail(user._id.toString(), user.name, user.email);
    await recordAuditLog({
      actorId: user._id.toString(),
      action: 'auth.register',
      resourceId: user._id.toString(),
      ip: meta.ip
    });

    return genericResponse;
  }

  private async issueVerificationEmail(userId: string, name: string, email: string): Promise<void> {
    await this.repo.invalidateUnusedEmailTokens(userId, 'verify');
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);

    await this.repo.createEmailToken({
      userId,
      type: 'verify',
      tokenHash,
      expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS)
    });

    const verifyUrl = `${this.env.CLIENT_ORIGIN}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const tpl = buildVerifyEmailTemplate({ name, email, verifyUrl });
    await this.sendEmailSafely({
      to: email,
      subject: tpl.subject,
      text: tpl.text,
      html: tpl.html,
      metadata: { kind: 'verify', token: rawToken }
    });
  }

  async verifyEmail(rawToken: string, meta: RequestMeta): Promise<{ verified: true }> {
    const tokenHash = hashToken(rawToken);
    const consumed = await this.repo.consumeEmailToken(tokenHash, 'verify');
    if (!consumed) {
      throw new AppError('TOKEN_EXPIRED', 'Verification link is invalid, expired, or already used');
    }

    const userId = consumed.userId.toString();
    await this.repo.markEmailVerified(userId);
    await recordAuditLog({
      actorId: userId,
      action: 'auth.verify_email',
      resourceId: userId,
      ip: meta.ip
    });

    return { verified: true };
  }

  async resendVerification(rawEmail: string): Promise<{ message: string }> {
    const { email } = normalizeEmail(rawEmail);
    const user = await this.repo.findUserByEmail(email);
    if (user && user.status === 'active' && !user.emailVerified) {
      await this.issueVerificationEmail(user._id.toString(), user.name, user.email);
    }
    return { message: 'If an unverified account matches this email, a new link has been sent.' };
  }

  async login(input: LoginBody, meta: RequestMeta): Promise<IssuedAuthTokens> {
    const { email } = normalizeEmail(input.email);
    const user = await this.repo.findUserByEmail(email, true);

    const passwordValid = await verifyPasswordTimingSafe(input.password, user?.passwordHash);
    if (!user || !passwordValid) {
      throw new AppError('UNAUTHENTICATED', 'Invalid email or password');
    }

    if (user.status === 'suspended') {
      throw new AppError('ACCOUNT_SUSPENDED');
    }
    if (user.status === 'deleted') {
      throw new AppError('UNAUTHENTICATED', 'Invalid email or password');
    }

    const family = crypto.randomUUID();
    const rawRefresh = generateOpaqueToken(32);
    const refreshExpiresAt = new Date(Date.now() + this.env.REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

    const session = await this.repo.createSession({
      userId: user._id.toString(),
      tokenHash: hashToken(rawRefresh),
      family,
      userAgent: meta.userAgent,
      ip: meta.ip,
      expiresAt: refreshExpiresAt
    });

    const accessToken = signAccessToken(
      { sub: user._id.toString(), role: user.role, sid: session._id.toString() },
      this.keyRing,
      this.env.ACCESS_TTL_MIN
    );

    await recordAuditLog({
      actorId: user._id.toString(),
      action: 'auth.login',
      resourceId: session._id.toString(),
      ip: meta.ip
    });

    return {
      accessToken,
      refreshToken: rawRefresh,
      sessionId: session._id.toString(),
      user: toPublicUser(user)
    };
  }

  /**
   * Rotating refresh token handler with:
   * - Short multi-tab single-flight grace window (EC-022)
   * - Family-wide revocation + AuditLogs on rotated token reuse outside grace (EC-021)
   */
  async refresh(rawRefreshToken: string, meta: RequestMeta): Promise<IssuedAuthTokens> {
    this.pruneGraceCache();
    if (!rawRefreshToken) {
      throw new AppError('UNAUTHENTICATED', 'Missing refresh token');
    }

    const incomingHash = hashToken(rawRefreshToken);

    // EC-022: If a sibling tab raced within the grace window, return the coalesced refresh result once
    const graceEntry = this.refreshGraceCache.get(incomingHash);
    if (graceEntry && graceEntry.expiresAt > Date.now()) {
      return graceEntry.issued;
    }

    const existing = await this.repo.findSessionByTokenHash(incomingHash);
    if (!existing) {
      throw new AppError('UNAUTHENTICATED', 'Invalid refresh token');
    }

    // EC-021: Reuse of an already-rotated or already-revoked token outside grace => REVOKE WHOLE FAMILY
    if (existing.rotatedAt !== null || existing.revokedAt !== null) {
      await this.repo.revokeSessionFamily(existing.family);
      await recordAuditLog({
        actorId: existing.userId.toString(),
        action: 'auth.refresh_token_reused',
        resourceId: existing._id.toString(),
        ip: meta.ip,
        meta: { family: existing.family }
      });
      throw new AppError('TOKEN_REUSED');
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      throw new AppError('UNAUTHENTICATED', 'Refresh token expired');
    }

    const user = await this.repo.findUserById(existing.userId.toString());
    if (!user || user.status === 'deleted') {
      await this.repo.revokeSessionFamily(existing.family);
      throw new AppError('UNAUTHENTICATED', 'Account unavailable');
    }
    if (user.status === 'suspended') {
      await this.repo.revokeAllUserSessions(user._id.toString());
      throw new AppError('ACCOUNT_SUSPENDED');
    }

    const nextRawRefresh = generateOpaqueToken(32);
    const nextExpiresAt = new Date(Date.now() + this.env.REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

    const nextSession = await this.repo.createSession({
      userId: user._id.toString(),
      tokenHash: hashToken(nextRawRefresh),
      family: existing.family,
      userAgent: meta.userAgent,
      ip: meta.ip,
      expiresAt: nextExpiresAt
    });

    const rotated = await this.repo.markSessionRotated(
      existing._id.toString(),
      nextSession._id.toString()
    );

    if (!rotated) {
      // Lost concurrent race to another tab — clean up duplicate session and serve grace cache if available
      await this.repo.revokeSessionByIdAndOwner(nextSession._id.toString(), user._id.toString());
      const racedGrace = this.refreshGraceCache.get(incomingHash);
      if (racedGrace && racedGrace.expiresAt > Date.now()) {
        return racedGrace.issued;
      }
      await this.repo.revokeSessionFamily(existing.family);
      throw new AppError('TOKEN_REUSED');
    }

    const accessToken = signAccessToken(
      { sub: user._id.toString(), role: user.role, sid: nextSession._id.toString() },
      this.keyRing,
      this.env.ACCESS_TTL_MIN
    );

    const issued: IssuedAuthTokens = {
      accessToken,
      refreshToken: nextRawRefresh,
      sessionId: nextSession._id.toString(),
      user: toPublicUser(user)
    };

    if (this.refreshGraceMs > 0) {
      this.refreshGraceCache.set(incomingHash, {
        issued,
        expiresAt: Date.now() + this.refreshGraceMs
      });
    }

    return issued;
  }

  async logout(
    userId: string,
    currentSessionId: string,
    revokeAll: boolean,
    meta: RequestMeta
  ): Promise<{ loggedOut: true }> {
    if (revokeAll) {
      await this.repo.revokeAllUserSessions(userId);
    } else {
      await this.repo.revokeSessionByIdAndOwner(currentSessionId, userId);
    }
    await recordAuditLog({
      actorId: userId,
      action: revokeAll ? 'auth.logout_all' : 'auth.logout',
      resourceId: currentSessionId,
      ip: meta.ip
    });
    return { loggedOut: true };
  }

  async forgotPassword(rawEmail: string, meta: RequestMeta): Promise<{ message: string }> {
    const { email } = normalizeEmail(rawEmail);
    const user = await this.repo.findUserByEmail(email);

    if (user && user.status === 'active') {
      await this.repo.invalidateUnusedEmailTokens(user._id.toString(), 'reset');
      const rawToken = generateOpaqueToken(32);
      await this.repo.createEmailToken({
        userId: user._id.toString(),
        type: 'reset',
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS)
      });

      const resetUrl = `${this.env.CLIENT_ORIGIN}/reset-password?token=${encodeURIComponent(rawToken)}`;
      const tpl = buildPasswordResetEmailTemplate({ email: user.email, resetUrl });
      await this.sendEmailSafely({
        to: user.email,
        subject: tpl.subject,
        text: tpl.text,
        html: tpl.html,
        metadata: { kind: 'reset', token: rawToken }
      });

      await recordAuditLog({
        actorId: user._id.toString(),
        action: 'auth.forgot_password_requested',
        resourceId: user._id.toString(),
        ip: meta.ip
      });
    }

    return { message: 'If an account matches this email, a password reset link has been sent.' };
  }

  /**
   * Single-use password reset: revokes ALL active sessions (EC-023).
   */
  async resetPassword(input: ResetPasswordBody, meta: RequestMeta): Promise<{ reset: true }> {
    const consumed = await this.repo.consumeEmailToken(hashToken(input.token), 'reset');
    if (!consumed) {
      throw new AppError(
        'TOKEN_EXPIRED',
        'Password reset link is invalid, expired, or already used'
      );
    }

    const userId = consumed.userId.toString();
    const newHash = await hashPassword(input.password);
    await this.repo.updatePasswordHash(userId, newHash);
    await this.repo.revokeAllUserSessions(userId);
    this.refreshGraceCache.clear();

    await recordAuditLog({
      actorId: userId,
      action: 'auth.password_reset',
      resourceId: userId,
      ip: meta.ip
    });

    return { reset: true };
  }

  async getMe(
    userId: string,
    currentSessionId: string
  ): Promise<{ user: PublicUser; currentSessionId: string }> {
    const user = await this.repo.findUserById(userId);
    if (!user || user.status !== 'active') {
      throw new AppError('UNAUTHENTICATED');
    }
    return {
      user: toPublicUser(user),
      currentSessionId
    };
  }

  async listSessions(userId: string, currentSessionId: string): Promise<SessionSummary[]> {
    const docs = await this.repo.listActiveSessions(userId);
    return docs.map((s) => ({
      id: s._id.toString(),
      userAgent: s.userAgent,
      ip: s.ip,
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      isCurrent: s._id.toString() === currentSessionId
    }));
  }

  /**
   * Ownership-scoped session revoke:
   * - Cross-user ID returns 404 NOT_FOUND (EC-008)
   * - Revoking current session requires explicit confirmSelf=true (EC-065)
   */
  async revokeSession(
    userId: string,
    currentSessionId: string,
    targetSessionId: string,
    confirmSelf: boolean,
    meta: RequestMeta
  ): Promise<{ revoked: true; revokedCurrent: boolean }> {
    const isCurrent = targetSessionId === currentSessionId;
    if (isCurrent && !confirmSelf) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Explicit confirmation required to revoke current session',
        {
          details: [
            { path: 'confirmSelf', message: 'Set confirmSelf to true to sign out this device' }
          ]
        }
      );
    }

    const revoked = await this.repo.revokeSessionByIdAndOwner(targetSessionId, userId);
    if (!revoked) {
      throw new AppError('NOT_FOUND');
    }

    await recordAuditLog({
      actorId: userId,
      action: 'auth.session_revoked',
      resourceId: targetSessionId,
      ip: meta.ip,
      meta: { isCurrent }
    });

    return { revoked: true, revokedCurrent: isCurrent };
  }
}
