import { type ReactElement, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiClientError } from '../../services/apiClient';
import { completeGitHubOAuth } from '../../services/devtoolsApi';
import { AuthLayout } from '../../shared-ui/Layouts';
import { Button } from '../../shared-ui/Primitives';

const oauthExchangeCache = new Map<string, Promise<string>>();

export default function GitHubCallbackPage(): ReactElement {
  const [params] = useSearchParams();
  const code = params.get('code') ?? '';
  const state = params.get('state') ?? '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('Completing GitHub OAuth connection...');

  useEffect(() => {
    if (!code || !state) {
      setStatus('error');
      setMessage('Missing GitHub authorization code or state parameter.');
      return;
    }

    const cacheKey = `${state}:${code}`;
    let req = oauthExchangeCache.get(cacheKey);
    if (!req) {
      req = completeGitHubOAuth(code, state).then(
        (res) => `Connected GitHub account @${res.connection.username}.`
      );
      oauthExchangeCache.set(cacheKey, req);
    }

    let cancelled = false;
    req
      .then((msg) => {
        if (!cancelled) {
          setStatus('success');
          setMessage(msg);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setStatus('error');
          setMessage(
            err instanceof ApiClientError ? err.message : 'GitHub OAuth connection failed.'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [code, state]);

  return (
    <AuthLayout title="GitHub Connection" subtitle="Secure OAuth state & PKCE verification">
      <div className="space-y-4 text-sm">
        <div
          className={`border p-3 font-mono text-xs ${
            status === 'success'
              ? 'border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 text-[var(--co-accent)]'
              : status === 'error'
                ? 'border-rose-500/60 bg-rose-950/40 text-rose-200'
                : 'border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] text-slate-300'
          }`}
        >
          {message}
        </div>
        <Link to="/dashboard">
          <Button className="w-full">Back to Dashboard</Button>
        </Link>
      </div>
    </AuthLayout>
  );
}
