import type {
  AccountDeletionStatusDto,
  AdminAuditLogDto,
  AdminQueueOverviewDto,
  AdminUserDto,
  LanguageRuntimeDto,
  MvpLanguageId,
  Role,
  UpdateUserProfileBody,
  UpdateUserSettingsBody,
  UserDataExportDto,
  UserSettingsDto
} from '@codeorbit/shared';
import { apiRequest } from './apiClient';

// --- Admin API (8.1) ---

export async function fetchAdminUsers(params?: {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
}): Promise<{ users: AdminUserDto[]; total: number; page: number; limit: number }> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set('page', String(params.page));
  if (params?.limit) sp.set('limit', String(params.limit));
  if (params?.status) sp.set('status', params.status);
  if (params?.search) sp.set('search', params.search);
  const qs = sp.toString();
  return apiRequest(`/api/v1/admin/users${qs ? `?${qs}` : ''}`);
}

export async function suspendAdminUser(
  userId: string,
  reason: string
): Promise<{
  user: AdminUserDto;
  revokedSessions: number;
  cancelledJobs: number;
  terminatedTerminals: number;
}> {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/suspend`, {
    method: 'POST',
    body: { reason }
  });
}

export async function restoreAdminUser(userId: string): Promise<{ user: AdminUserDto }> {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/restore`, {
    method: 'POST',
    body: {}
  });
}

export async function updateAdminUserRole(
  userId: string,
  role: Role
): Promise<{ user: AdminUserDto }> {
  return apiRequest(`/api/v1/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PATCH',
    body: { role }
  });
}

export async function toggleAdminLanguage(
  languageId: MvpLanguageId,
  enabled: boolean
): Promise<{ language: LanguageRuntimeDto }> {
  return apiRequest(`/api/v1/admin/languages/${encodeURIComponent(languageId)}`, {
    method: 'PATCH',
    body: { enabled }
  });
}

export async function moderateAdminExtension(
  slug: string,
  reason: string
): Promise<{ affectedUsers: number }> {
  return apiRequest(`/api/v1/admin/extensions/${encodeURIComponent(slug)}/moderate`, {
    method: 'POST',
    body: { reason }
  });
}

export async function fetchAdminQueueOverview(): Promise<AdminQueueOverviewDto> {
  return apiRequest('/api/v1/admin/queue');
}

export async function fetchAdminAuditLogs(
  page = 1,
  limit = 30
): Promise<{ logs: AdminAuditLogDto[]; total: number; page: number; limit: number }> {
  return apiRequest(`/api/v1/admin/audit-logs?page=${page}&limit=${limit}`);
}

// --- User Account Lifecycle API (8.2) ---

export async function fetchUserProfileAndSettings(): Promise<{
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    timezone: string;
    emailVerified: boolean;
    createdAt: string;
  };
  settings: UserSettingsDto;
  deletion: AccountDeletionStatusDto;
}> {
  return apiRequest('/api/v1/users/me/profile');
}

export async function updateUserProfile(body: UpdateUserProfileBody): Promise<{
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    timezone: string;
    emailVerified: boolean;
  };
  timezoneNotice: string | null;
}> {
  return apiRequest('/api/v1/users/me/profile', { method: 'PATCH', body });
}

export async function updateUserSettings(
  body: UpdateUserSettingsBody
): Promise<{ settings: UserSettingsDto }> {
  return apiRequest('/api/v1/users/me/settings', { method: 'PATCH', body });
}

export async function fetchUserDataExport(): Promise<UserDataExportDto> {
  return apiRequest('/api/v1/users/me/export');
}

export async function requestAccountDeletion(
  confirmEmail: string,
  reason?: string
): Promise<{ deletion: AccountDeletionStatusDto }> {
  return apiRequest('/api/v1/users/me/delete-request', {
    method: 'POST',
    body: { confirmEmail, ...(reason ? { reason } : {}) }
  });
}
