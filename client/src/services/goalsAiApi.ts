import type {
  AiByoKeyBody,
  AiChatRequestBody,
  AiChatResponseDto,
  AiHealthDto,
  AnalyticsSummaryDto,
  CreateGoalBody,
  GoalDto,
  RecordHeartbeatBody,
  UpdateGoalBody
} from '@codeorbit/shared';
import { apiRequest } from './apiClient';

// --- Goals & Analytics (6.1) ---

export async function fetchAnalyticsSummary(
  timeZone?: string,
  days = 90
): Promise<AnalyticsSummaryDto> {
  const tz =
    timeZone ??
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC');
  const params = new URLSearchParams({ tz, days: String(days) });
  return apiRequest(`/api/v1/goals/analytics?${params.toString()}`);
}

export async function createGoal(body: CreateGoalBody): Promise<{ goal: GoalDto }> {
  return apiRequest('/api/v1/goals', { method: 'POST', body });
}

export async function updateGoal(goalId: string, body: UpdateGoalBody): Promise<{ goal: GoalDto }> {
  return apiRequest(`/api/v1/goals/${goalId}`, { method: 'PATCH', body });
}

export async function sendActivityHeartbeat(
  body: RecordHeartbeatBody
): Promise<{ creditedSeconds: number; deduplicated: boolean }> {
  return apiRequest('/api/v1/activity/heartbeat', { method: 'POST', body });
}

// --- Provider-Independent AI Assistant (6.2) ---

export async function fetchAiHealth(): Promise<AiHealthDto> {
  return apiRequest('/api/v1/ai/health');
}

export async function sendAiChat(
  body: AiChatRequestBody,
  signal?: AbortSignal
): Promise<AiChatResponseDto> {
  return apiRequest('/api/v1/ai/chat', { method: 'POST', body, signal });
}

export async function saveAiByoKey(
  body: AiByoKeyBody
): Promise<{ configured: true; baseUrl: string; defaultModel: string }> {
  return apiRequest('/api/v1/ai/byo-key', { method: 'PUT', body });
}

export async function deleteAiByoKey(): Promise<{ deleted: true }> {
  return apiRequest('/api/v1/ai/byo-key', { method: 'DELETE' });
}
