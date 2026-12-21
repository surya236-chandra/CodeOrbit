import crypto from 'node:crypto';
import {
  type GitConnectionDto,
  type GitHubCallbackBody,
  type GitHubCommitPushBody,
  type GitHubImportBody,
  type GitHubRepoSummaryDto,
  type ProjectSummary,
  type SecretFinding,
  scanFilesForSecrets
} from '@codeorbit/shared';
import { Types } from 'mongoose';
import type { AppLimits } from '../../config/limits.js';
import { recordAuditLog } from '../../core/audit/auditLog.model.js';
import { AppError } from '../../core/errors/AppError.js';
import type { EnvelopeCrypto } from '../../core/security/crypto.js';
import {
  computeWorkspaceDiff,
  filterImportableRepoFiles,
  findGitignoredFiles
} from '../workspace-sync/index.js';
import type { GitHubApiClient, GitHubPushResult } from './client.js';
import { GitConnectionModel, WebhookDeliveryModel } from './model.js';

export const GITHUB_OAUTH_STATE_COOKIE = 'codeorbit_gh_oauth_state';
const MAX_IMPORT_REPO_SIZE_KB = 20 * 1024; // 20 MB pre-flight cap (EC-033)
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

interface SignedOAuthState {
  state: string;
  userId: string;
  codeVerifier: string;
  exp: number;
}

export interface GitHubProjectBridge {
  assertReadableProject(userId: string, projectId: string): Promise<void>;
  createImportedProjectInternal(
    userId: string,
    input: { name: string; files: Array<{ path: string; content: string }> }
  ): Promise<ProjectSummary>;
}

export interface GitHubFilesBridge {
  getProjectFilesForExportInternal(
    projectId: string
  ): Promise<Array<{ path: string; content: string; size: number }>>;
}

export class GitHubService {
  private readonly consumedStates = new Set<string>();

  constructor(
    private readonly apiClient: GitHubApiClient,
    private readonly cryptoBox: EnvelopeCrypto,
    private readonly projectBridge: GitHubProjectBridge,
    private readonly filesBridge: GitHubFilesBridge,
    private readonly limits: AppLimits,
    private readonly config: {
      clientId: string;
      clientOrigin: string;
      stateSigningSecret: string;
      webhookSecret: string;
      featurePushEnabled: boolean;
    }
  ) {}

  private signStatePayload(payload: SignedOAuthState): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.config.stateSigningSecret)
      .update(encoded, 'utf8')
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  private verifyStateCookie(cookieValue: string | undefined): SignedOAuthState | null {
    if (!cookieValue) return null;
    const parts = cookieValue.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const [encoded, sig] = parts;
    const expected = crypto
      .createHmac('sha256', this.config.stateSigningSecret)
      .update(encoded, 'utf8')
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8')
      ) as SignedOAuthState;
      if (!parsed.state || !parsed.userId || !parsed.codeVerifier || Date.now() > parsed.exp) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  startOAuth(userId: string): { authUrl: string; stateCookieValue: string; state: string } {
    const state = crypto.randomBytes(24).toString('base64url');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');

    const stateCookieValue = this.signStatePayload({
      state,
      userId,
      codeVerifier,
      exp: Date.now() + OAUTH_STATE_TTL_MS
    });

    const params = new URLSearchParams({
      client_id: this.config.clientId || 'unconfigured',
      redirect_uri: `${this.config.clientOrigin.replace(/\/+$/, '')}/github/callback`,
      scope: 'read:user user:email repo',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    return {
      authUrl: `https://github.com/login/oauth/authorize?${params.toString()}`,
      stateCookieValue,
      state
    };
  }

  /**
   * Completes GitHub OAuth with strict state cookie validation & replay audit (EC-059 / TC-SEC-P5-01),
   * verified email check (EC-061), duplicate account guard (EC-060 / TC-SEC-P5-02), and AES-256-GCM encryption.
   */
  async completeOAuth(
    userId: string,
    body: GitHubCallbackBody,
    rawStateCookie: string | undefined
  ): Promise<GitConnectionDto> {
    const parsedCookie = this.verifyStateCookie(rawStateCookie);
    const stateMatches =
      parsedCookie !== null &&
      parsedCookie.userId === userId &&
      !this.consumedStates.has(parsedCookie.state) &&
      Buffer.byteLength(body.state) === Buffer.byteLength(parsedCookie.state) &&
      crypto.timingSafeEqual(
        Buffer.from(body.state, 'utf8'),
        Buffer.from(parsedCookie.state, 'utf8')
      );

    if (!stateMatches || !parsedCookie) {
      await recordAuditLog({
        actorId: Types.ObjectId.isValid(userId) ? userId : null,
        action: 'github.oauth.state_mismatch',
        meta: { reason: 'Missing, tampered, expired, or replayed OAuth state' }
      });
      throw new AppError('UNAUTHENTICATED', 'Invalid or replayed GitHub OAuth state');
    }

    this.consumedStates.add(parsedCookie.state);

    const exchange = await this.apiClient.exchangeOAuthCode(body.code, parsedCookie.codeVerifier);
    const profile = await this.apiClient.getProfile(exchange.accessToken);

    // EC-061: Require verified GitHub email
    if (!profile.email || !profile.emailVerified) {
      throw new AppError(
        'EMAIL_NOT_VERIFIED',
        'Your GitHub account must have a verified email address before connecting'
      );
    }

    // EC-060 / TC-SEC-P5-02: Refuse binding an accountId already owned by another CodeOrbit user
    const existingForAccount = await GitConnectionModel.findOne({
      accountId: profile.accountId
    }).exec();
    if (existingForAccount && existingForAccount.userId.toString() !== userId) {
      throw new AppError(
        'DUPLICATE_REQUEST',
        'This GitHub account is already linked to another CodeOrbit account'
      );
    }

    const encrypted = this.cryptoBox.encrypt(exchange.accessToken);
    const updated = await GitConnectionModel.findOneAndUpdate(
      { userId: new Types.ObjectId(userId) },
      {
        $set: {
          accountId: profile.accountId,
          username: profile.username,
          email: profile.email.toLowerCase(),
          encryptedToken: encrypted.ciphertext,
          keyVersion: encrypted.keyVersion,
          scopes: exchange.scopes,
          status: 'connected'
        }
      },
      { upsert: true, returnDocument: 'after' }
    ).exec();

    await recordAuditLog({
      actorId: userId,
      action: 'github.oauth.connected',
      resourceId: updated._id.toString(),
      meta: { username: profile.username, keyVersion: encrypted.keyVersion }
    });

    return {
      connected: true,
      username: updated.username,
      email: updated.email,
      scopes: updated.scopes,
      status: updated.status,
      updatedAt: updated.updatedAt.toISOString()
    };
  }

  async getConnection(userId: string): Promise<GitConnectionDto> {
    const doc = await GitConnectionModel.findOne({ userId: new Types.ObjectId(userId) }).exec();
    if (!doc) {
      return {
        connected: false,
        username: null,
        email: null,
        scopes: [],
        status: 'disconnected',
        updatedAt: null
      };
    }
    return {
      connected: doc.status === 'connected',
      username: doc.username,
      email: doc.email,
      scopes: doc.scopes,
      status: doc.status,
      updatedAt: doc.updatedAt.toISOString()
    };
  }

  async disconnect(userId: string): Promise<{ disconnected: true }> {
    await GitConnectionModel.deleteOne({ userId: new Types.ObjectId(userId) }).exec();
    await recordAuditLog({
      actorId: userId,
      action: 'github.oauth.disconnected'
    });
    return { disconnected: true };
  }

  private async getDecryptedToken(userId: string): Promise<{
    token: string;
    username: string;
    email: string;
  }> {
    const doc = await GitConnectionModel.findOne({ userId: new Types.ObjectId(userId) })
      .select('+encryptedToken')
      .exec();
    if (!doc || doc.status === 'needs_reauth') {
      throw new AppError('GITHUB_REAUTH_REQUIRED', 'Connect or reconnect your GitHub account');
    }
    const token = this.cryptoBox.decrypt({
      ciphertext: doc.encryptedToken,
      keyVersion: doc.keyVersion
    });
    return { token, username: doc.username, email: doc.email };
  }

  private async recordReauthIfAuthError(userId: string, err: unknown): Promise<void> {
    if (err instanceof AppError && err.code === 'GITHUB_REAUTH_REQUIRED') {
      await GitConnectionModel.updateOne(
        { userId: new Types.ObjectId(userId) },
        { $set: { status: 'needs_reauth' } }
      ).exec();
    }
  }

  async listRepos(userId: string): Promise<{ repos: GitHubRepoSummaryDto[] }> {
    const { token } = await this.getDecryptedToken(userId);
    try {
      const repos = await this.apiClient.listRepos(token);
      return { repos };
    } catch (err) {
      await this.recordReauthIfAuthError(userId, err);
      throw err;
    }
  }

  async importRepo(
    userId: string,
    body: GitHubImportBody
  ): Promise<{
    project: ProjectSummary;
    branch: string;
    importedCount: number;
    skipped: Array<{ path: string; reason: string }>;
    warnings: string[];
  }> {
    const { token } = await this.getDecryptedToken(userId);
    let snapshot;
    try {
      snapshot = await this.apiClient.fetchRepoSnapshot(token, body.owner, body.repo, body.branch);
    } catch (err) {
      await this.recordReauthIfAuthError(userId, err);
      throw err;
    }

    // EC-033: Pre-flight repo size guard before importing into DB
    if (snapshot.sizeKb > MAX_IMPORT_REPO_SIZE_KB) {
      throw new AppError(
        'QUOTA_EXCEEDED',
        `Repository size (${Math.round(snapshot.sizeKb / 1024)} MB) exceeds import cap (20 MB)`
      );
    }

    const filtered = filterImportableRepoFiles(snapshot.files, this.limits.maxFileKb);
    const project = await this.projectBridge.createImportedProjectInternal(userId, {
      name: body.projectName ?? body.repo,
      files: filtered.accepted
    });

    return {
      project,
      branch: body.branch ?? snapshot.defaultBranch,
      importedCount: filtered.accepted.length,
      skipped: filtered.skipped,
      warnings: filtered.warnings
    };
  }

  async scanProjectSecrets(
    userId: string,
    projectId: string
  ): Promise<{ findings: SecretFinding[]; gitignoredFiles: string[] }> {
    await this.projectBridge.assertReadableProject(userId, projectId);
    const files = await this.filesBridge.getProjectFilesForExportInternal(projectId);
    const entries = files.map((f) => ({ path: f.path, content: f.content }));
    return {
      findings: scanFilesForSecrets(entries),
      gitignoredFiles: findGitignoredFiles(entries)
    };
  }

  /**
   * Commits and pushes workspace changes via GitHub API behind FEATURE_GITHUB_PUSH.
   * Enforces explicit push confirmation (TC-AH-P5-01), non-empty diff (EC-120),
   * secret scanning with masked findings & audited override (EC-032 / TC-SEC-P5-03),
   * and NEVER force-pushes.
   */
  async commitAndPush(
    userId: string,
    projectId: string,
    body: GitHubCommitPushBody
  ): Promise<GitHubPushResult & { warnings: string[] }> {
    if (!this.config.featurePushEnabled) {
      throw new AppError('SERVICE_UNAVAILABLE', 'GitHub push is currently disabled');
    }
    if (!body.confirmPush) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Explicit push confirmation (confirmPush: true) is required before pushing'
      );
    }

    await this.projectBridge.assertReadableProject(userId, projectId);
    const { token, username, email } = await this.getDecryptedToken(userId);

    const projectFiles = await this.filesBridge.getProjectFilesForExportInternal(projectId);
    const currentEntries = projectFiles.map((f) => ({ path: f.path, content: f.content }));
    if (currentEntries.length === 0) {
      throw new AppError('VALIDATION_FAILED', 'Nothing to commit in this project');
    }

    let remoteSnapshot;
    try {
      remoteSnapshot = await this.apiClient.fetchRepoSnapshot(
        token,
        body.owner,
        body.repo,
        body.branch
      );
    } catch (err) {
      await this.recordReauthIfAuthError(userId, err);
      throw err;
    }

    const remoteEntries = remoteSnapshot.files.map((f) => ({ path: f.path, content: f.content }));
    const diff = computeWorkspaceDiff(remoteEntries, currentEntries);
    if (!diff.hasChanges) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Nothing to commit — workspace matches remote branch'
      );
    }

    const changedFiles = [...diff.added, ...diff.modified];
    const findings = scanFilesForSecrets(changedFiles);
    if (findings.length > 0 && !body.acknowledgeSecrets) {
      throw new AppError(
        'SECRET_DETECTED',
        `Detected ${findings.length} potential secret(s) in diff. Remove them or explicitly acknowledge before pushing.`,
        { details: { findings } }
      );
    }

    if (findings.length > 0 && body.acknowledgeSecrets) {
      await recordAuditLog({
        actorId: userId,
        action: 'github.push.secret_override',
        resourceId: projectId,
        meta: {
          repo: `${body.owner}/${body.repo}`,
          findingCount: findings.length,
          rules: findings.map((f) => `${f.path}:${f.line}:${f.ruleId}`)
        }
      });
    }

    const targetBranch = body.branch ?? remoteSnapshot.defaultBranch;
    let pushResult: GitHubPushResult;
    try {
      pushResult = await this.apiClient.pushCommit(token, {
        owner: body.owner,
        repo: body.repo,
        branch: targetBranch,
        commitMessage: body.commitMessage,
        authorName: username,
        authorEmail: email,
        files: changedFiles,
        force: false
      });
    } catch (err) {
      await this.recordReauthIfAuthError(userId, err);
      throw err;
    }

    await recordAuditLog({
      actorId: userId,
      action: 'github.push.succeeded',
      resourceId: projectId,
      meta: {
        repo: `${body.owner}/${body.repo}`,
        branch: pushResult.branch,
        commitSha: pushResult.commitSha
      }
    });

    const ignored = findGitignoredFiles(currentEntries);
    return {
      ...pushResult,
      warnings:
        ignored.length > 0
          ? [`Files matching .gitignore (${ignored.join(', ')}) were noted in workspace.`]
          : []
    };
  }

  /**
   * Verifies GitHub HMAC-SHA256 webhook signature and deduplicates delivery IDs (EC-122).
   */
  async handleWebhook(
    rawPayload: Buffer,
    signatureHeader: string | undefined,
    deliveryId: string | undefined,
    eventName: string | undefined
  ): Promise<{ accepted: boolean; duplicate: boolean }> {
    if (!this.config.webhookSecret) {
      throw new AppError('SERVICE_UNAVAILABLE', 'GitHub webhook secret not configured');
    }
    if (!signatureHeader || !signatureHeader.startsWith('sha256=') || !deliveryId) {
      throw new AppError('UNAUTHENTICATED', 'Missing GitHub webhook signature or delivery ID');
    }

    const providedHex = signatureHeader.slice(7);
    const expectedHex = crypto
      .createHmac('sha256', this.config.webhookSecret)
      .update(rawPayload)
      .digest('hex');

    const a = Buffer.from(providedHex, 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new AppError('UNAUTHENTICATED', 'Invalid GitHub webhook signature');
    }

    const existing = await WebhookDeliveryModel.findOne({ deliveryId }).exec();
    if (existing) {
      return { accepted: true, duplicate: true };
    }

    await WebhookDeliveryModel.create({
      deliveryId,
      event: eventName ?? 'unknown'
    });
    return { accepted: true, duplicate: false };
  }

  async purgeUserGitHubData(userId: string): Promise<number> {
    if (!Types.ObjectId.isValid(userId)) return 0;
    const res = await GitConnectionModel.deleteMany({
      userId: new Types.ObjectId(userId)
    }).exec();
    return res.deletedCount ?? 0;
  }
}
