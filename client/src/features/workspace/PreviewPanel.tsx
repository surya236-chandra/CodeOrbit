import type { PreviewTokenDto, TerminalPreviewUrlDto } from '@codeorbit/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, ExternalLink, Eye, Globe, RefreshCw, X } from 'lucide-react';
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import { createPreviewToken } from '../../services/devtoolsApi';
import { fetchFeatureFlags } from '../../services/executionApi';
import { Button } from '../../shared-ui/Primitives';

interface ConsoleEntry {
  level: string;
  text: string;
}

const SAFE_SANDBOX_HOST_RE = /^https:\/\/[a-z0-9-]+\.vercel\.run$/i;

function sanitizeLivePreviewBase(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (SAFE_SANDBOX_HOST_RE.test(parsed.origin)) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function PreviewPanel({
  projectId,
  livePreviewUrls = [],
  defaultPort,
  onClose
}: {
  projectId: string;
  livePreviewUrls?: TerminalPreviewUrlDto[];
  defaultPort?: number;
  onClose: () => void;
}): ReactElement {
  const verifiedLiveUrls = useMemo(
    () =>
      livePreviewUrls
        .map((p) => {
          const safeOrigin = sanitizeLivePreviewBase(p.url);
          return safeOrigin ? { port: p.port, url: safeOrigin } : null;
        })
        .filter((p): p is TerminalPreviewUrlDto => p !== null),
    [livePreviewUrls]
  );

  const [mode, setMode] = useState<'live' | 'static'>(() =>
    verifiedLiveUrls.length > 0 ? 'live' : 'static'
  );
  const [selectedPort, setSelectedPort] = useState<number>(
    () => defaultPort ?? verifiedLiveUrls[0]?.port ?? 5173
  );
  const [livePath, setLivePath] = useState('/');
  const [preview, setPreview] = useState<PreviewTokenDto | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (verifiedLiveUrls.length > 0 && !verifiedLiveUrls.some((p) => p.port === selectedPort)) {
      const preferred =
        verifiedLiveUrls.find((p) => p.port === defaultPort) ?? verifiedLiveUrls[0]!;
      setSelectedPort(preferred.port);
    }
  }, [defaultPort, selectedPort, verifiedLiveUrls]);

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });
  const previewEnabled = featuresQuery.data?.FEATURE_PREVIEW ?? false;

  const mintMutation = useMutation({
    mutationFn: () => createPreviewToken(projectId),
    onSuccess: (data) => {
      setPreview(data);
      setConsoleLogs([]);
      setReloadNonce((n) => n + 1);
    }
  });

  useEffect(() => {
    if (
      mode === 'static' &&
      previewEnabled &&
      !preview &&
      !mintMutation.isPending &&
      !mintMutation.isError
    ) {
      mintMutation.mutate();
    }
  }, [mintMutation, mode, preview, previewEnabled]);

  // Source-verified console bridge listener (sandbox="allow-scripts" has opaque origin 'null' per EC-047)
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (!preview) return;
      const fromOurIframe =
        iframeRef.current?.contentWindow !== null &&
        event.source === iframeRef.current?.contentWindow;
      const allowedOrigin = event.origin === 'null' || event.origin === preview.previewOrigin;
      if (!fromOurIframe || !allowedOrigin) return;

      const data = event.data as { type?: string; level?: string; args?: unknown[] } | null;
      if (data?.type !== 'codeorbit:preview-console') return;
      setConsoleLogs((prev) => [
        ...prev.slice(-49),
        {
          level: String(data.level ?? 'log'),
          text: Array.isArray(data.args) ? data.args.map(String).join(' ') : ''
        }
      ]);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [preview]);

  const activeLiveEntry =
    verifiedLiveUrls.find((p) => p.port === selectedPort) ?? verifiedLiveUrls[0];
  const normalizedPath = livePath.startsWith('/') ? livePath : `/${livePath}`;
  const fullLiveUrl = activeLiveEntry ? `${activeLiveEntry.url}${normalizedPath}` : null;

  return (
    <aside
      aria-label="Isolated live preview"
      className="flex h-full w-[420px] shrink-0 flex-col border-l border-slate-800 bg-slate-950 text-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-2">
          <Eye className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          <div className="flex rounded-md border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`rounded px-2 py-0.5 font-medium ${
                mode === 'live' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              Live Server
            </button>
            <button
              type="button"
              onClick={() => setMode('static')}
              className={`rounded px-2 py-0.5 font-medium ${
                mode === 'static' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              Static HTML
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            className="px-2 py-1 text-xs"
            onClick={() => {
              if (mode === 'live') {
                setReloadNonce((n) => n + 1);
              } else if (previewEnabled) {
                mintMutation.mutate();
              }
            }}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            <span>Reload</span>
          </Button>
          <button
            type="button"
            aria-label="Close preview"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {mode === 'live' ? (
        fullLiveUrl ? (
          <>
            {/* Live Dev Server Address Bar (TC-SEC-P9-03: origin locked to verified *.vercel.run VM port) */}
            <div className="flex items-center gap-1.5 border-b border-slate-800 bg-slate-900/70 px-2.5 py-1.5">
              <select
                aria-label="Preview port"
                value={selectedPort}
                onChange={(e) => setSelectedPort(Number(e.target.value))}
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-[11px] text-sky-300"
              >
                {verifiedLiveUrls.map((p) => (
                  <option key={p.port} value={p.port}>
                    :{p.port}
                  </option>
                ))}
              </select>
              <input
                aria-label="Preview path"
                value={livePath}
                onChange={(e) => setLivePath(e.target.value)}
                placeholder="/"
                className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-200"
              />
              <a
                href={fullLiveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                title="Open live preview in new tab"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
            <iframe
              key={`${fullLiveUrl}-${reloadNonce}`}
              title="CodeOrbit Firecracker Dev Server Preview"
              src={fullLiveUrl}
              referrerPolicy="no-referrer"
              className="flex-1 bg-white"
            />
          </>
        ) : (
          <div className="space-y-3 p-4 text-slate-300">
            <div className="flex items-center gap-2 font-semibold text-white">
              <Globe className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Start your dev server in Terminal</span>
            </div>
            <p className="text-slate-400">
              Open <strong>Terminal</strong>, click <strong>Start Live Terminal</strong>, install
              dependencies (<code>npm install</code> or{' '}
              <code>pip3 install -r requirements.txt</code>
              ), and start your server in <strong>Background (Dev Server)</strong> mode.
            </p>
            <p className="text-[11px] text-slate-500">
              Ports <code>:5173</code> (Vite / React / Vue / Svelte), <code>:3000</code> (Next.js /
              Express), and <code>:8000</code> (FastAPI / Flask) will automatically appear here for
              live preview!
            </p>
          </div>
        )
      ) : !previewEnabled ? (
        <div className="flex items-start gap-2 bg-amber-950/60 p-3 text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Live preview is disabled in server configuration. Enable FEATURE_PREVIEW with a distinct
            PREVIEW_ORIGIN to preview static web projects.
          </span>
        </div>
      ) : mintMutation.isError ? (
        <div className="p-3 text-red-300">
          {mintMutation.error instanceof ApiClientError
            ? mintMutation.error.message
            : 'Could not initialize preview.'}
        </div>
      ) : preview ? (
        <>
          {/* Strictly sandboxed iframe WITHOUT allow-same-origin (EC-047) */}
          <iframe
            ref={iframeRef}
            key={`${preview.token}-${reloadNonce}`}
            title="CodeOrbit Isolated Preview"
            src={preview.previewUrl}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            className="flex-1 bg-white"
          />
          <div className="h-28 overflow-y-auto border-t border-slate-800 bg-slate-900/90 p-2 font-mono text-[11px]">
            <div className="mb-1 text-slate-400">Preview Console</div>
            {consoleLogs.length === 0 ? (
              <div className="text-slate-500">(no console messages)</div>
            ) : (
              consoleLogs.map((entry, idx) => (
                <div
                  key={idx}
                  className={entry.level === 'error' ? 'text-red-300' : 'text-slate-200'}
                >
                  [{entry.level}] {entry.text}
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="p-4 text-slate-400">Preparing sandboxed preview...</div>
      )}
    </aside>
  );
}
