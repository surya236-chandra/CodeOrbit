import type {
  CreateSubmissionBody,
  DsaDifficulty,
  DsaTopic,
  PracticeDashboardDto,
  ProblemDetailDto,
  ProblemSummaryDto,
  RunPracticeSampleBody,
  SampleRunResultDto,
  SubmissionDto
} from '@codeorbit/shared';
import { apiRequest } from './apiClient';

export async function fetchPracticeDashboard(timeZone?: string): Promise<PracticeDashboardDto> {
  const tz =
    timeZone ??
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC');
  const params = new URLSearchParams({ tz });
  return apiRequest<PracticeDashboardDto>(`/api/v1/practice/dashboard?${params.toString()}`);
}

export async function fetchPracticeProblems(filters: {
  topic?: DsaTopic;
  difficulty?: DsaDifficulty;
  status?: 'all' | 'solved' | 'unsolved';
  search?: string;
}): Promise<{ problems: ProblemSummaryDto[] }> {
  const params = new URLSearchParams();
  if (filters.topic) params.set('topic', filters.topic);
  if (filters.difficulty) params.set('difficulty', filters.difficulty);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.search && filters.search.trim().length > 0)
    params.set('search', filters.search.trim());
  const qs = params.toString();
  return apiRequest(`/api/v1/practice/problems${qs ? `?${qs}` : ''}`);
}

export async function fetchPracticeProblem(slug: string): Promise<{ problem: ProblemDetailDto }> {
  return apiRequest(`/api/v1/practice/problems/${encodeURIComponent(slug)}`);
}

export async function runPracticeSample(
  slug: string,
  body: RunPracticeSampleBody
): Promise<SampleRunResultDto> {
  return apiRequest(`/api/v1/practice/problems/${encodeURIComponent(slug)}/run`, {
    method: 'POST',
    body
  });
}

export async function submitPracticeSolution(
  slug: string,
  body: CreateSubmissionBody,
  idempotencyKey: string
): Promise<{ submission: SubmissionDto; deduplicated: boolean }> {
  return apiRequest(`/api/v1/practice/problems/${encodeURIComponent(slug)}/submissions`, {
    method: 'POST',
    body,
    headers: { 'Idempotency-Key': idempotencyKey }
  });
}

export async function fetchPracticeSubmissions(
  problemSlug?: string,
  limit = 20,
  cursor?: string
): Promise<{ submissions: SubmissionDto[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (problemSlug) params.set('problemSlug', problemSlug);
  if (cursor) params.set('cursor', cursor);
  return apiRequest(`/api/v1/practice/submissions?${params.toString()}`);
}
