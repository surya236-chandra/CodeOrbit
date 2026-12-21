import type {
  ForgotPasswordBody,
  LoginBody,
  PublicUser,
  RegisterBody,
  ResetPasswordBody,
  SessionSummary
} from '@codeorbit/shared';
import {
  apiRequest,
  broadcastAuthEvent,
  resetCookieBlockedState,
  setCachedCsrfToken
} from './apiClient';

export interface MeResponse {
  user: PublicUser;
  currentSessionId: string;
}

export async function fetchMe(): Promise<MeResponse> {
  return apiRequest<MeResponse>('/api/v1/auth/me', { method: 'GET' });
}

export async function registerUser(body: RegisterBody): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/api/v1/auth/register', { method: 'POST', body });
}

export async function loginUser(body: LoginBody): Promise<{ user: PublicUser; csrfToken: string }> {
  resetCookieBlockedState();
  const result = await apiRequest<{ user: PublicUser; csrfToken: string }>('/api/v1/auth/login', {
    method: 'POST',
    body,
    skipRefresh: true
  });
  setCachedCsrfToken(result.csrfToken);
  broadcastAuthEvent('LOGIN');
  return result;
}

export async function logoutUser(all = false): Promise<{ loggedOut: true }> {
  const result = await apiRequest<{ loggedOut: true }>('/api/v1/auth/logout', {
    method: 'POST',
    body: { all }
  });
  broadcastAuthEvent('LOGOUT');
  return result;
}

export async function verifyEmailToken(token: string): Promise<{ verified: true }> {
  return apiRequest<{ verified: true }>('/api/v1/auth/verify-email', {
    method: 'POST',
    body: { token },
    skipRefresh: true
  });
}

export async function resendVerificationEmail(email: string): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/api/v1/auth/resend-verification', {
    method: 'POST',
    body: { email },
    skipRefresh: true
  });
}

export async function requestPasswordReset(body: ForgotPasswordBody): Promise<{ message: string }> {
  return apiRequest<{ message: string }>('/api/v1/auth/forgot-password', {
    method: 'POST',
    body,
    skipRefresh: true
  });
}

export async function resetUserPassword(body: ResetPasswordBody): Promise<{ reset: true }> {
  return apiRequest<{ reset: true }>('/api/v1/auth/reset-password', {
    method: 'POST',
    body,
    skipRefresh: true
  });
}

export async function fetchSessions(): Promise<{ sessions: SessionSummary[] }> {
  return apiRequest<{ sessions: SessionSummary[] }>('/api/v1/auth/sessions', { method: 'GET' });
}

export async function revokeUserSession(
  sessionId: string,
  confirmSelf = false
): Promise<{ revoked: true; revokedCurrent: boolean }> {
  const result = await apiRequest<{ revoked: true; revokedCurrent: boolean }>(
    `/api/v1/auth/sessions/${sessionId}`,
    {
      method: 'DELETE',
      body: { confirmSelf }
    }
  );
  if (result.revokedCurrent) {
    broadcastAuthEvent('LOGOUT');
  }
  return result;
}
