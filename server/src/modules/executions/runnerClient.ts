import type { MvpLanguageId, RunnerExecuteRequest, RunnerExecuteResult } from '@codeorbit/shared';
import { AppError } from '../../core/errors/AppError.js';
import type { LanguageVerifier } from '../languages/index.js';

export interface RunnerClient extends LanguageVerifier {
  execute(request: RunnerExecuteRequest, signal?: AbortSignal): Promise<RunnerExecuteResult>;
  cancel(jobId: string): Promise<boolean>;
  health(): Promise<boolean>;
}

interface RunnerEnvelope<T> {
  success: boolean;
  data: T | null;
  error?: { code?: string; message?: string };
}

/**
 * Narrow HTTP client for the isolated Runner service (ADR-004).
 * Never imports dockerode; authenticates strictly via X-Runner-Token.
 */
export class HttpRunnerClient implements RunnerClient {
  private readonly baseUrl: string;

  constructor(
    runnerUrl: string,
    private readonly serviceToken: string
  ) {
    this.baseUrl = runnerUrl.replace(/\/+$/, '');
  }

  async execute(request: RunnerExecuteRequest, signal?: AbortSignal): Promise<RunnerExecuteResult> {
    const timeoutMs = Math.max(15_000, (request.limits.timeoutSec + 20) * 1000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = (): void => controller.abort();
    signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(`${this.baseUrl}/internal/execute`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-runner-token': this.serviceToken
        },
        body: JSON.stringify(request),
        signal: controller.signal
      });

      const body = (await response
        .json()
        .catch(() => null)) as RunnerEnvelope<RunnerExecuteResult> | null;

      if (response.status === 503) {
        throw new AppError(
          'RUNNER_UNAVAILABLE',
          body?.error?.message ?? 'Execution runner is temporarily unavailable'
        );
      }

      if (!response.ok || !body?.success || !body.data) {
        throw new AppError(
          'RUNNER_UNAVAILABLE',
          body?.error?.message ?? `Runner request failed with status ${response.status}`
        );
      }

      return body.data;
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError('RUNNER_UNAVAILABLE', 'Unable to reach execution runner');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async cancel(jobId: string): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/internal/cancel/${encodeURIComponent(jobId)}`, {
        method: 'POST',
        headers: { 'x-runner-token': this.serviceToken },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) return false;
      const body = (await response.json().catch(() => null)) as RunnerEnvelope<{
        cancelled: boolean;
      }> | null;
      return Boolean(body?.success && body.data?.cancelled);
    } catch {
      return false;
    }
  }

  async verifyLanguage(language: MvpLanguageId): Promise<{ verified: boolean; reason?: string }> {
    try {
      const response = await fetch(
        `${this.baseUrl}/internal/verify/${encodeURIComponent(language)}`,
        {
          method: 'POST',
          headers: { 'x-runner-token': this.serviceToken },
          signal: AbortSignal.timeout(30_000)
        }
      );
      if (!response.ok) {
        return { verified: false, reason: `Runner returned HTTP ${response.status}` };
      }
      const body = (await response.json().catch(() => null)) as RunnerEnvelope<{
        verified: boolean;
        reason?: string;
      }> | null;
      if (!body?.success || !body.data) {
        return { verified: false, reason: body?.error?.message ?? 'Invalid verification response' };
      }
      return body.data;
    } catch {
      return { verified: false, reason: 'Execution runner unreachable' };
    }
  }

  async health(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/internal/health`, {
        method: 'GET',
        headers: { 'x-runner-token': this.serviceToken },
        signal: AbortSignal.timeout(3000)
      });
      return response.ok;
    } catch {
      return false;
    }
  }
}
