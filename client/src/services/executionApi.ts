import type {
  CreateExecutionBody,
  ExecutionJobDto,
  FeatureFlags,
  LanguageRuntimeDto
} from '@codeorbit/shared';
import { apiRequest } from './apiClient';

export async function fetchFeatureFlags(): Promise<FeatureFlags> {
  return apiRequest<FeatureFlags>('/api/v1/config/features');
}

export async function fetchLanguages(): Promise<{ languages: LanguageRuntimeDto[] }> {
  return apiRequest<{ languages: LanguageRuntimeDto[] }>('/api/v1/languages');
}

export async function createExecution(
  body: CreateExecutionBody,
  idempotencyKey: string
): Promise<{ job: ExecutionJobDto; deduplicated: boolean }> {
  return apiRequest('/api/v1/executions', {
    method: 'POST',
    body,
    headers: { 'Idempotency-Key': idempotencyKey }
  });
}

export async function fetchExecution(executionId: string): Promise<{ job: ExecutionJobDto }> {
  return apiRequest(`/api/v1/executions/${executionId}`);
}

export async function fetchExecutionHistory(
  projectId: string,
  limit = 15,
  cursor?: string
): Promise<{ executions: ExecutionJobDto[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ projectId, limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  return apiRequest(`/api/v1/executions?${params.toString()}`);
}

export async function cancelExecution(executionId: string): Promise<{ job: ExecutionJobDto }> {
  return apiRequest(`/api/v1/executions/${executionId}/cancel`, {
    method: 'POST',
    body: {}
  });
}
