import type {
  BookmarkDto,
  CreateBookmarkBody,
  DocCatalogEntryDto,
  GitConnectionDto,
  GitHubCommitPushBody,
  GitHubImportBody,
  GitHubRepoSummaryDto,
  PreviewTokenDto,
  ProjectSummary,
  SecretFinding
} from '@codeorbit/shared';
import { apiRequest } from './apiClient';

// --- Docs Hub (5.3) ---

export async function fetchDocsCatalog(params: {
  q?: string;
  language?: string;
  fileName?: string;
}): Promise<{ docs: DocCatalogEntryDto[]; recommendedLanguage: string | null }> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.language) qs.set('language', params.language);
  if (params.fileName) qs.set('fileName', params.fileName);
  const query = qs.toString();
  return apiRequest(`/api/v1/docs${query ? `?${query}` : ''}`);
}

export async function fetchBookmarks(): Promise<{ bookmarks: BookmarkDto[] }> {
  return apiRequest('/api/v1/docs/bookmarks');
}

export async function addBookmark(body: CreateBookmarkBody): Promise<{ bookmark: BookmarkDto }> {
  return apiRequest('/api/v1/docs/bookmarks', { method: 'POST', body });
}

export async function deleteBookmark(bookmarkId: string): Promise<{ deleted: true }> {
  return apiRequest(`/api/v1/docs/bookmarks/${bookmarkId}`, { method: 'DELETE' });
}

// --- Live Preview (5.2) ---

export async function createPreviewToken(projectId: string): Promise<PreviewTokenDto> {
  return apiRequest(`/api/v1/preview/${projectId}/token`, { method: 'POST', body: {} });
}

// --- GitHub Integration (5.1) ---

export async function fetchGitHubConnection(): Promise<{
  connection: GitConnectionDto;
  oauthConfigured?: boolean;
}> {
  return apiRequest('/api/v1/github/connection');
}

export async function startGitHubOAuth(): Promise<{ authUrl: string; state: string }> {
  return apiRequest('/api/v1/github/oauth/start');
}

export async function completeGitHubOAuth(
  code: string,
  state: string
): Promise<{ connection: GitConnectionDto }> {
  return apiRequest('/api/v1/github/oauth/callback', {
    method: 'POST',
    body: { code, state }
  });
}

export async function disconnectGitHub(): Promise<{ disconnected: true }> {
  return apiRequest('/api/v1/github/connection', { method: 'DELETE' });
}

export async function fetchGitHubRepos(): Promise<{ repos: GitHubRepoSummaryDto[] }> {
  return apiRequest('/api/v1/github/repos');
}

export async function importGitHubRepo(body: GitHubImportBody): Promise<{
  project: ProjectSummary;
  branch: string;
  importedCount: number;
  skipped: Array<{ path: string; reason: string }>;
  warnings: string[];
}> {
  return apiRequest('/api/v1/github/import', { method: 'POST', body });
}

export async function scanProjectSecrets(
  projectId: string
): Promise<{ findings: SecretFinding[]; gitignoredFiles: string[] }> {
  return apiRequest(`/api/v1/github/projects/${projectId}/scan-secrets`, {
    method: 'POST',
    body: {}
  });
}

export async function commitAndPushProject(
  projectId: string,
  body: GitHubCommitPushBody
): Promise<{ commitSha: string; branch: string; htmlUrl: string; warnings: string[] }> {
  return apiRequest(`/api/v1/github/projects/${projectId}/commit-push`, {
    method: 'POST',
    body
  });
}
