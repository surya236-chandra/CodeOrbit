import type {
  CreateFileBody,
  CreateProjectBody,
  FileRecord,
  FileRevisionRecord,
  ProjectSummary,
  ProjectTemplateSummary,
  SearchMatch,
  UpdateFileBody,
  UpdateProjectBody
} from '@codeorbit/shared';
import { apiRequest } from './apiClient';

export async function fetchTemplates(): Promise<{ templates: ProjectTemplateSummary[] }> {
  return apiRequest<{ templates: ProjectTemplateSummary[] }>('/api/v1/templates');
}

export async function fetchProjects(includeArchived = false): Promise<{
  projects: ProjectSummary[];
  storageUsedBytes: number;
  storageLimitBytes: number;
}> {
  const qs = includeArchived ? '?includeArchived=true' : '';
  return apiRequest(`/api/v1/projects${qs}`);
}

export async function fetchProject(projectId: string): Promise<{ project: ProjectSummary }> {
  return apiRequest(`/api/v1/projects/${projectId}`);
}

export async function createProject(body: CreateProjectBody): Promise<{ project: ProjectSummary }> {
  return apiRequest('/api/v1/projects', { method: 'POST', body });
}

export async function updateProject(
  projectId: string,
  body: UpdateProjectBody
): Promise<{ project: ProjectSummary }> {
  return apiRequest(`/api/v1/projects/${projectId}`, { method: 'PATCH', body });
}

export async function duplicateProject(projectId: string): Promise<{ project: ProjectSummary }> {
  return apiRequest(`/api/v1/projects/${projectId}/duplicate`, { method: 'POST', body: {} });
}

export async function deleteProject(projectId: string): Promise<{ deleted: true }> {
  return apiRequest(`/api/v1/projects/${projectId}`, { method: 'DELETE' });
}

export async function fetchProjectFiles(projectId: string): Promise<{ files: FileRecord[] }> {
  return apiRequest(`/api/v1/projects/${projectId}/files`);
}

export async function createProjectFile(
  projectId: string,
  body: CreateFileBody
): Promise<{ file: FileRecord; hadBom: boolean }> {
  return apiRequest(`/api/v1/projects/${projectId}/files`, { method: 'POST', body });
}

export async function updateProjectFile(
  projectId: string,
  fileId: string,
  body: UpdateFileBody
): Promise<{ file: FileRecord; hadBom: boolean }> {
  return apiRequest(`/api/v1/projects/${projectId}/files/${fileId}`, { method: 'PATCH', body });
}

export async function renameProjectFile(
  projectId: string,
  fileId: string,
  newPath: string
): Promise<{ file: FileRecord }> {
  return apiRequest(`/api/v1/projects/${projectId}/files/${fileId}/rename`, {
    method: 'POST',
    body: { newPath }
  });
}

export async function deleteProjectFile(
  projectId: string,
  fileId: string
): Promise<{ deleted: true }> {
  return apiRequest(`/api/v1/projects/${projectId}/files/${fileId}`, { method: 'DELETE' });
}

export async function fetchFileRevisions(
  projectId: string,
  fileId: string
): Promise<{ revisions: FileRevisionRecord[] }> {
  return apiRequest(`/api/v1/projects/${projectId}/files/${fileId}/revisions`);
}

export async function restoreProjectFile(
  projectId: string,
  fileId: string,
  revisionId?: string
): Promise<{ file: FileRecord }> {
  return apiRequest(`/api/v1/projects/${projectId}/files/${fileId}/restore`, {
    method: 'POST',
    body: revisionId ? { revisionId } : {}
  });
}

export async function searchProjectFiles(
  projectId: string,
  q: string,
  isRegex = false
): Promise<{ matches: SearchMatch[] }> {
  const params = new URLSearchParams({ q, isRegex: String(isRegex) });
  return apiRequest(`/api/v1/projects/${projectId}/search?${params.toString()}`);
}

export function getProjectExportUrl(projectId: string): string {
  const base = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(
    /\/+$/,
    ''
  );
  return `${base}/api/v1/projects/${projectId}/export`;
}
