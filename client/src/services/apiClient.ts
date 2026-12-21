import { getErrorCopy } from '../copy/errors';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T | null;
  error: {
    code: string;
    message: string;
    details?: unknown;
  } | null;
  requestId: string;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId: string;
  public readonly details?: unknown;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId: string;
    details?: unknown;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
  }
}

function resolveApiBase(): string {
  // On Vercel production/preview, use first-party same-origin `/api/*` rewrite so auth cookies
  // work reliably in Chrome Incognito, Safari ITP, Firefox Strict, and mobile browsers with zero CORS preflight.
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.vercel.app')) {
    return '';
  }
  return ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/+$/, '');
}

export const API_BASE = resolveApiBase();
const CSRF_COOKIE_NAME = 'codeorbit_csrf';
const AUTH_CHANNEL_NAME = 'codeorbit:auth';

let inFlightRefresh: Promise<boolean> | null = null;
let cachedCsrfToken = '';
let cookieBlockedDetected = false;
let onCookiesBlockedCallback: (() => void) | null = null;
let onAuthBroadcastCallback: ((event: 'LOGOUT' | 'LOGIN') => void) | null = null;

export function resetCookieBlockedState(): void {
  cookieBlockedDetected = false;
}

const authChannel =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(AUTH_CHANNEL_NAME) : null;

if (authChannel) {
  authChannel.onmessage = (event: MessageEvent) => {
    if (event.data === 'LOGOUT' || event.data === 'LOGIN') {
      onAuthBroadcastCallback?.(event.data);
    }
  };
}

export function broadcastAuthEvent(event: 'LOGOUT' | 'LOGIN'): void {
  authChannel?.postMessage(event);
}

export function registerAuthClientHooks(hooks: {
  onCookiesBlocked?: () => void;
  onAuthBroadcast?: (event: 'LOGOUT' | 'LOGIN') => void;
}): void {
  onCookiesBlockedCallback = hooks.onCookiesBlocked ?? null;
  onAuthBroadcastCallback = hooks.onAuthBroadcast ?? null;
}

function readCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match?.[1] ? decodeURIComponent(match[1]) : '';
}

export function setCachedCsrfToken(token: string): void {
  cachedCsrfToken = token;
}

async function ensureCsrfToken(): Promise<string> {
  const fromCookie = readCookie(CSRF_COOKIE_NAME);
  if (fromCookie) {
    cachedCsrfToken = fromCookie;
    return fromCookie;
  }
  if (cachedCsrfToken) return cachedCsrfToken;

  const res = await fetch(`${API_BASE}/api/v1/auth/csrf`, {
    method: 'GET',
    credentials: 'include'
  });
  if (res.ok) {
    const json = (await res.json()) as ApiEnvelope<{ csrfToken: string }>;
    if (json.data?.csrfToken) {
      cachedCsrfToken = json.data.csrfToken;
      return cachedCsrfToken;
    }
  }
  return '';
}

/**
 * Single-flight refresh queue (EC-022) + blocked-cookie loop guard (EC-062).
 */
async function attemptSingleFlightRefresh(): Promise<boolean> {
  if (cookieBlockedDetected) {
    return false;
  }
  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      try {
        const csrfToken = await ensureCsrfToken();
        if (!csrfToken) {
          cookieBlockedDetected = true;
          onCookiesBlockedCallback?.();
          return false;
        }
        const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrfToken
          }
        });
        if (res.ok) {
          const body = (await res.json()) as ApiEnvelope<{ csrfToken?: string }>;
          if (body.data?.csrfToken) {
            cachedCsrfToken = body.data.csrfToken;
          }
          cookieBlockedDetected = false;
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }
  return inFlightRefresh;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  skipRefresh?: boolean;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...options.headers
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET') {
    const csrf = await ensureCsrfToken();
    if (csrf) {
      headers['X-CSRF-Token'] = csrf;
    }
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal
  });

  if (
    response.status === 401 &&
    !options.skipRefresh &&
    !path.startsWith('/api/v1/auth/login') &&
    !path.startsWith('/api/v1/auth/refresh')
  ) {
    const refreshed = await attemptSingleFlightRefresh();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, skipRefresh: true });
    }
  }

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;

  if (!response.ok || !payload || !payload.success) {
    const code = payload?.error?.code ?? 'INTERNAL_ERROR';
    throw new ApiClientError({
      status: response.status,
      code,
      message: getErrorCopy(code, payload?.error?.message),
      requestId: payload?.requestId ?? response.headers.get('x-request-id') ?? 'unknown',
      details: payload?.error?.details
    });
  }

  return payload.data as T;
}
