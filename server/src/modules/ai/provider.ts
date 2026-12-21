import type { AiProviderKind } from '@codeorbit/shared';
import { AppError } from '../../core/errors/AppError.js';

export interface AiProviderMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface AiGenerateRequest {
  provider: AiProviderKind;
  model: string;
  messages: AiProviderMessage[];
  byoConfig?: { baseUrl: string; apiKey: string };
  signal?: AbortSignal;
}

export interface AiGenerateResponse {
  content: string;
  tokensUsed: number;
  cancelled?: boolean;
}

export interface AiProviderGateway {
  checkOllamaHealth(): Promise<{ reachable: boolean; models: string[] }>;
  generate(req: AiGenerateRequest): Promise<AiGenerateResponse>;
}

/**
 * Provider-independent HTTP AI gateway supporting local Ollama & OpenAI-compatible BYO endpoints.
 * Enforces explicit timeouts and AbortController cancellation (EC-131, EC-133).
 */
export class HttpAiProviderGateway implements AiProviderGateway {
  private readonly ollamaBaseUrl: string;

  constructor(ollamaBaseUrl: string) {
    this.ollamaBaseUrl = ollamaBaseUrl.replace(/\/+$/, '');
  }

  async checkOllamaHealth(): Promise<{ reachable: boolean; models: string[] }> {
    try {
      const res = await fetch(`${this.ollamaBaseUrl}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(2500)
      });
      if (!res.ok) return { reachable: false, models: [] };
      const body = (await res.json()) as { models?: Array<{ name?: string }> };
      const models = (body.models ?? [])
        .map((m) => m.name)
        .filter((name): name is string => typeof name === 'string' && name.length > 0);
      return { reachable: true, models };
    } catch {
      return { reachable: false, models: [] };
    }
  }

  async generate(req: AiGenerateRequest): Promise<AiGenerateResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    const onExternalAbort = (): void => controller.abort();
    req.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      if (req.provider === 'byo') {
        if (!req.byoConfig) {
          throw new AppError('AI_UNAVAILABLE', 'Bring-Your-Own AI API key is not configured');
        }
        const endpoint = `${req.byoConfig.baseUrl.replace(/\/+$/, '')}/chat/completions`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${req.byoConfig.apiKey}`
          },
          body: JSON.stringify({
            model: req.model,
            messages: req.messages,
            temperature: 0.2
          }),
          signal: controller.signal
        });
        if (res.status === 429) {
          throw new AppError('RATE_LIMITED', 'Upstream AI provider rate limit reached');
        }
        if (!res.ok) {
          throw new AppError('AI_UNAVAILABLE', `Upstream AI provider returned HTTP ${res.status}`);
        }
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { total_tokens?: number };
        };
        const content = json.choices?.[0]?.message?.content?.trim();
        if (!content) {
          throw new AppError('AI_UNAVAILABLE', 'AI provider returned an empty response');
        }
        return { content, tokensUsed: json.usage?.total_tokens ?? 0 };
      }

      // Default: local Ollama `/api/chat`
      const res = await fetch(`${this.ollamaBaseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: req.model,
          messages: req.messages,
          stream: false
        }),
        signal: controller.signal
      });
      if (!res.ok) {
        throw new AppError(
          'AI_UNAVAILABLE',
          `Ollama returned HTTP ${res.status}. Ensure the model "${req.model}" is pulled.`
        );
      }
      const json = (await res.json()) as {
        message?: { content?: string };
        eval_count?: number;
        prompt_eval_count?: number;
      };
      const content = json.message?.content?.trim();
      if (!content) {
        throw new AppError('AI_UNAVAILABLE', 'Ollama returned an empty response');
      }
      return {
        content,
        tokensUsed: (json.prompt_eval_count ?? 0) + (json.eval_count ?? 0)
      };
    } catch (err) {
      if (req.signal?.aborted) {
        return { content: '[Generation cancelled by user]', tokensUsed: 0, cancelled: true };
      }
      if (err instanceof AppError) throw err;
      throw new AppError(
        'AI_UNAVAILABLE',
        'AI provider is unreachable. Check Ollama or your BYO API configuration.'
      );
    } finally {
      clearTimeout(timeout);
      req.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
}
