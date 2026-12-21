import type { GitHubRepoSummaryDto } from '@codeorbit/shared';
import { AppError } from '../../core/errors/AppError.js';

export interface GitHubOAuthExchangeResult {
  accessToken: string;
  scopes: string[];
}

export interface GitHubProfile {
  accountId: string;
  username: string;
  email: string | null;
  emailVerified: boolean;
}

export interface GitHubRepoTreeSnapshot {
  defaultBranch: string;
  sizeKb: number;
  files: Array<{ path: string; content: string; isBinary?: boolean; sizeBytes?: number }>;
}

export interface GitHubPushPayload {
  owner: string;
  repo: string;
  branch: string;
  commitMessage: string;
  authorName: string;
  authorEmail: string;
  files: Array<{ path: string; content: string }>;
  force: false; // Hard-typed false: CodeOrbit NEVER force-pushes (TC-AH-P5-01)
}

export interface GitHubPushResult {
  commitSha: string;
  branch: string;
  htmlUrl: string;
}

export interface GitHubApiClient {
  exchangeOAuthCode(code: string, codeVerifier: string): Promise<GitHubOAuthExchangeResult>;
  getProfile(accessToken: string): Promise<GitHubProfile>;
  listRepos(accessToken: string): Promise<GitHubRepoSummaryDto[]>;
  fetchRepoSnapshot(
    accessToken: string,
    owner: string,
    repo: string,
    branch?: string
  ): Promise<GitHubRepoTreeSnapshot>;
  pushCommit(accessToken: string, payload: GitHubPushPayload): Promise<GitHubPushResult>;
}

/**
 * Production HTTP client talking strictly to github.com / api.github.com
 * with explicit timeouts, rate-limit reset reporting (EC-121), and auth mapping (EC-029).
 */
export class HttpGitHubApiClient implements GitHubApiClient {
  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly redirectUri?: string
  ) {}

  private mapErrorStatus(res: Response): never {
    if (res.status === 401) {
      throw new AppError('GITHUB_REAUTH_REQUIRED', 'GitHub access token expired or revoked');
    }
    const remaining = res.headers.get('x-ratelimit-remaining');
    const resetHeader = res.headers.get('x-ratelimit-reset');
    if (res.status === 429 || (res.status === 403 && remaining === '0')) {
      const resetAt = resetHeader ? new Date(Number(resetHeader) * 1000).toISOString() : undefined;
      throw new AppError(
        'GITHUB_RATE_LIMITED',
        resetAt ? `GitHub rate limit exceeded; resets at ${resetAt}` : 'GitHub rate limit exceeded',
        { details: { resetAt } }
      );
    }
    if (res.status === 403) {
      throw new AppError('GITHUB_REAUTH_REQUIRED', 'GitHub denied permission for this repository');
    }
    if (res.status === 404) {
      throw new AppError('NOT_FOUND', 'GitHub repository or branch not found');
    }
    if (res.status === 409 || res.status === 422) {
      throw new AppError('NON_FAST_FORWARD', 'Remote branch is ahead; pull changes first');
    }
    throw new AppError('SERVICE_UNAVAILABLE', `GitHub API returned HTTP ${res.status}`);
  }

  private async ghFetch<T>(
    accessToken: string,
    apiPath: string,
    init: RequestInit = {}
  ): Promise<T> {
    const res = await fetch(`https://api.github.com${apiPath}`, {
      ...init,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${accessToken}`,
        'User-Agent': 'CodeOrbit-IDE',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.headers as Record<string, string> | undefined)
      },
      signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) {
      this.mapErrorStatus(res);
    }
    return (await res.json()) as T;
  }

  async exchangeOAuthCode(code: string, codeVerifier: string): Promise<GitHubOAuthExchangeResult> {
    if (!this.clientId || !this.clientSecret) {
      throw new AppError('SERVICE_UNAVAILABLE', 'GitHub OAuth is not configured on this server');
    }
    const res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code,
        code_verifier: codeVerifier,
        ...(this.redirectUri ? { redirect_uri: this.redirectUri } : {})
      }),
      signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) {
      throw new AppError('SERVICE_UNAVAILABLE', 'GitHub OAuth token exchange failed');
    }
    const data = (await res.json()) as {
      access_token?: string;
      scope?: string;
      error?: string;
      error_description?: string;
    };
    if (!data.access_token) {
      throw new AppError(
        'UNAUTHENTICATED',
        data.error_description ?? data.error ?? 'GitHub OAuth exchange rejected'
      );
    }
    return {
      accessToken: data.access_token,
      scopes: data.scope ? data.scope.split(/[,\s]+/).filter(Boolean) : []
    };
  }

  async getProfile(accessToken: string): Promise<GitHubProfile> {
    const user = await this.ghFetch<{ id: number; login: string; email: string | null }>(
      accessToken,
      '/user'
    );
    const emails = await this.ghFetch<
      Array<{ email: string; primary: boolean; verified: boolean }>
    >(accessToken, '/user/emails').catch(() => []);
    const primary = emails.find((e) => e.primary) ?? emails[0];
    return {
      accountId: String(user.id),
      username: user.login,
      email: primary?.email ?? user.email ?? null,
      emailVerified: Boolean(primary?.verified)
    };
  }

  async listRepos(accessToken: string): Promise<GitHubRepoSummaryDto[]> {
    const raw = await this.ghFetch<
      Array<{
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        size: number;
        description: string | null;
        html_url: string;
        owner: { login: string };
      }>
    >(accessToken, '/user/repos?per_page=50&sort=updated');

    return raw.map((r) => ({
      id: r.id,
      owner: r.owner.login,
      name: r.name,
      fullName: r.full_name,
      private: r.private,
      defaultBranch: r.default_branch,
      sizeKb: r.size,
      description: r.description,
      htmlUrl: r.html_url
    }));
  }

  async fetchRepoSnapshot(
    accessToken: string,
    owner: string,
    repo: string,
    branch?: string
  ): Promise<GitHubRepoTreeSnapshot> {
    const meta = await this.ghFetch<{ default_branch: string; size: number }>(
      accessToken,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`
    );
    const targetBranch = branch ?? meta.default_branch;
    let tree: { tree: Array<{ path: string; type: string; size?: number; sha: string }> };
    try {
      tree = await this.ghFetch<{
        tree: Array<{ path: string; type: string; size?: number; sha: string }>;
      }>(
        accessToken,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(targetBranch)}?recursive=1`
      );
    } catch (err) {
      // Newly created empty repositories have no commits/tree yet
      if (
        err instanceof AppError &&
        (err.code === 'NOT_FOUND' || err.code === 'NON_FAST_FORWARD')
      ) {
        return { defaultBranch: meta.default_branch, sizeKb: meta.size, files: [] };
      }
      throw err;
    }

    const blobs = tree.tree.filter((n) => n.type === 'blob').slice(0, 100);
    const files: Array<{ path: string; content: string; isBinary?: boolean; sizeBytes?: number }> =
      [];

    for (const blob of blobs) {
      if ((blob.size ?? 0) > 256 * 1024) {
        files.push({ path: blob.path, content: '', sizeBytes: blob.size });
        continue;
      }
      const data = await this.ghFetch<{ content: string; encoding: string }>(
        accessToken,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs/${encodeURIComponent(blob.sha)}`
      );
      const buf = Buffer.from(data.content.replace(/\n/g, ''), 'base64');
      const isBinary = buf.includes(0);
      files.push({
        path: blob.path,
        content: isBinary ? '' : buf.toString('utf8'),
        isBinary,
        sizeBytes: buf.byteLength
      });
    }

    return { defaultBranch: meta.default_branch, sizeKb: meta.size, files };
  }

  async pushCommit(accessToken: string, payload: GitHubPushPayload): Promise<GitHubPushResult> {
    const refData = await this.ghFetch<{ object: { sha: string } }>(
      accessToken,
      `/repos/${encodeURIComponent(payload.owner)}/${encodeURIComponent(payload.repo)}/git/ref/heads/${encodeURIComponent(payload.branch)}`
    );
    const parentSha = refData.object.sha;

    const treeItems = payload.files.map((f) => ({
      path: f.path,
      mode: '100644',
      type: 'blob',
      content: f.content
    }));
    const newTree = await this.ghFetch<{ sha: string }>(
      accessToken,
      `/repos/${encodeURIComponent(payload.owner)}/${encodeURIComponent(payload.repo)}/git/trees`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_tree: parentSha, tree: treeItems })
      }
    );

    const commit = await this.ghFetch<{ sha: string; html_url: string }>(
      accessToken,
      `/repos/${encodeURIComponent(payload.owner)}/${encodeURIComponent(payload.repo)}/git/commits`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: payload.commitMessage,
          tree: newTree.sha,
          parents: [parentSha],
          author: { name: payload.authorName, email: payload.authorEmail }
        })
      }
    );

    // Strictly non-force ref update (`force: false` — TC-AH-P5-01 / EC-123)
    await this.ghFetch(
      accessToken,
      `/repos/${encodeURIComponent(payload.owner)}/${encodeURIComponent(payload.repo)}/git/refs/heads/${encodeURIComponent(payload.branch)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: commit.sha, force: payload.force })
      }
    );

    return {
      commitSha: commit.sha,
      branch: payload.branch,
      htmlUrl: commit.html_url
    };
  }
}
