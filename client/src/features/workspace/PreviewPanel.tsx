import type {
  FileRecord,
  PreviewTokenDto,
  TerminalPortStatusDto,
  TerminalSessionDto
} from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ExternalLink,
  Eye,
  Loader2,
  Play,
  RefreshCw,
  Rocket,
  X
} from 'lucide-react';
import { type ReactElement, useEffect, useMemo, useRef, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import { createPreviewToken } from '../../services/devtoolsApi';
import { fetchFeatureFlags } from '../../services/executionApi';
import {
  createTerminalSession,
  fetchTerminalPorts,
  fetchTerminalSessions,
  startTerminalDevServer,
  terminateTerminalSession
} from '../../services/phase7Api';
import { Button } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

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
  files = [],
  activeSession,
  defaultPort,
  onSessionReady,
  onClose
}: {
  projectId: string;
  files?: FileRecord[];
  activeSession: TerminalSessionDto | null;
  defaultPort?: number;
  onSessionReady?: (session: TerminalSessionDto) => void;
  onClose: () => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const isFrameworkProject = useMemo(
    () =>
      Boolean(defaultPort) ||
      files.some((f) => {
        const lower = f.path.toLowerCase();
        return lower === 'package.json' || lower === 'requirements.txt';
      }),
    [defaultPort, files]
  );

  const [mode, setMode] = useState<'live' | 'static'>(() =>
    isFrameworkProject ? 'live' : 'static'
  );
  const [selectedPort, setSelectedPort] = useState<number>(() => defaultPort ?? 5173);
  const [livePath, setLivePath] = useState('/');
  const [preview, setPreview] = useState<PreviewTokenDto | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [startupLogs, setStartupLogs] = useState<string>('');
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });
  const previewEnabled = featuresQuery.data?.FEATURE_PREVIEW ?? false;
  const terminalEnabled = featuresQuery.data?.FEATURE_TERMINAL ?? false;

  const portsQuery = useQuery({
    queryKey: ['terminal-ports', activeSession?.sessionId],
    queryFn: () => fetchTerminalPorts(activeSession!.sessionId),
    enabled: mode === 'live' && Boolean(activeSession?.sessionId),
    refetchInterval: (query) => {
      const list = query.state.data?.ports ?? [];
      return list.some((p) => p.listening) ? 15_000 : 4_000;
    }
  });

  const verifiedPorts = useMemo<TerminalPortStatusDto[]>(() => {
    const polled = portsQuery.data?.ports ?? [];
    if (polled.length > 0) {
      return polled
        .map((p) => {
          const safeOrigin = sanitizeLivePreviewBase(p.url);
          return safeOrigin ? { ...p, url: safeOrigin } : null;
        })
        .filter((p): p is TerminalPortStatusDto => p !== null);
    }
    return (activeSession?.previewUrls ?? [])
      .map((p) => {
        const safeOrigin = sanitizeLivePreviewBase(p.url);
        return safeOrigin ? { port: p.port, url: safeOrigin, listening: false } : null;
      })
      .filter((p): p is TerminalPortStatusDto => p !== null);
  }, [activeSession?.previewUrls, portsQuery.data?.ports]);

  // Automatically snap selectedPort to an actually listening port (or template's defaultPort)
  useEffect(() => {
    if (verifiedPorts.length === 0) return;
    const current = verifiedPorts.find((p) => p.port === selectedPort);
    if (current?.listening) return;
    const anyListening = verifiedPorts.find((p) => p.listening);
    if (anyListening) {
      setSelectedPort(anyListening.port);
      return;
    }
    if (defaultPort && verifiedPorts.some((p) => p.port === defaultPort)) {
      setSelectedPort(defaultPort);
    }
  }, [defaultPort, selectedPort, verifiedPorts]);

  const startDevMutation = useMutation({
    mutationFn: async (forceInstall: boolean) => {
      let target = activeSession;
      if (!target) {
        const existing = await fetchTerminalSessions();
        const match = existing.sessions.find((s) => s.projectId === projectId);
        if (match) {
          target = match;
        } else {
          for (const other of existing.sessions) {
            await terminateTerminalSession(other.sessionId);
          }
          const created = await createTerminalSession(projectId);
          target = created.session;
        }
        onSessionReady?.(target);
      }
      return startTerminalDevServer(target.sessionId, {
        ...(defaultPort ? { port: defaultPort } : {}),
        forceInstall
      });
    },
    onSuccess: (res) => {
      const dev = res.dev;
      setStartupLogs(dev.logs);
      setSelectedPort(dev.port);
      setReloadNonce((n) => n + 1);
      void queryClient.invalidateQueries({ queryKey: ['terminal-ports'] });
      void queryClient.invalidateQueries({ queryKey: ['terminal-sessions'] });
      if (dev.synced && (dev.synced.createdCount > 0 || dev.synced.updatedCount > 0)) {
        void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      }
      pushToast(
        dev.ready
          ? `Live dev server ready on port :${dev.port}!`
          : `Dev server started (${dev.command}) — check startup logs below.`,
        dev.ready ? 'success' : 'info'
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to start dev server.';
      setStartupLogs(msg);
      pushToast(msg, 'error');
    }
  });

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
    verifiedPorts.find((p) => p.port === selectedPort) ??
    verifiedPorts.find((p) => p.listening) ??
    verifiedPorts[0] ??
    null;
  const normalizedPath = livePath.startsWith('/') ? livePath : `/${livePath}`;
  const fullLiveUrl = activeLiveEntry ? `${activeLiveEntry.url}${normalizedPath}` : null;
  const isPortListening = Boolean(activeLiveEntry?.listening);

  return (
    <aside
      aria-label="Isolated live preview"
      className="flex h-full w-full shrink-0 flex-col border-l border-[var(--co-border)] bg-[var(--co-bg-canvas)] text-xs md:w-[360px] xl:w-[420px]"
    >
      <div className="flex items-center justify-between border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-2 font-mono">
        <div className="flex items-center gap-2">
          <Eye className="h-3.5 w-3.5 text-[var(--co-accent)]" aria-hidden="true" />
          <div className="flex border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] p-0.5 text-[10px] uppercase">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`px-2 py-0.5 font-bold ${
                mode === 'live'
                  ? 'bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Live Server
            </button>
            <button
              type="button"
              onClick={() => setMode('static')}
              className={`px-2 py-0.5 font-bold ${
                mode === 'static'
                  ? 'bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                  : 'text-slate-400 hover:text-white'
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
                void portsQuery.refetch();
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
            className="border border-transparent p-1 text-slate-400 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {mode === 'live' ? (
        <>
          {/* Address & Port Bar (TC-SEC-P9-03: origin strictly locked to verified *.vercel.run VM port) */}
          {verifiedPorts.length > 0 ? (
            <div className="flex items-center gap-1.5 border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-2.5 py-1.5">
              <select
                aria-label="Preview port"
                value={selectedPort}
                onChange={(e) => setSelectedPort(Number(e.target.value))}
                className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-1.5 py-1 font-mono text-[11px] text-[var(--co-accent)]"
              >
                {verifiedPorts.map((p) => (
                  <option key={p.port} value={p.port}>
                    :{p.port} {p.listening ? '■ LIVE' : '(idle)'}
                  </option>
                ))}
              </select>
              <input
                aria-label="Preview path"
                value={livePath}
                onChange={(e) => setLivePath(e.target.value)}
                placeholder="/"
                className="min-w-0 flex-1 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-1 font-mono text-[11px] text-slate-200"
              />
              {fullLiveUrl && isPortListening ? (
                <a
                  href={fullLiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1 text-slate-400 hover:bg-[var(--co-bg-elevated)] hover:text-[var(--co-accent)]"
                  title="Open live preview in new tab"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          ) : null}

          {fullLiveUrl && isPortListening ? (
            <iframe
              key={`${fullLiveUrl}-${reloadNonce}`}
              title="CodeArena Firecracker Dev Server Preview"
              src={fullLiveUrl}
              referrerPolicy="no-referrer"
              className="flex-1 bg-white"
            />
          ) : (
            <div className="flex flex-1 flex-col justify-between overflow-y-auto p-5">
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Rocket className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <span>
                    {startDevMutation.isPending
                      ? 'Starting Live Dev Server...'
                      : 'Launch Live Dev Server'}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-400">
                  {startDevMutation.isPending
                    ? 'Booting Firecracker VM, installing dependencies (npm / pip), and waiting for the port to bind cleanly...'
                    : `No server is listening on port :${selectedPort} yet. Click below to automatically install dependencies and start your dev server — edits saved in Monaco will hot-reload live!`}
                </p>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    disabled={!terminalEnabled || startDevMutation.isPending}
                    onClick={() => startDevMutation.mutate(false)}
                  >
                    {startDevMutation.isPending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        <span>Installing & Starting...</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Install & Start Dev Server</span>
                      </>
                    )}
                  </Button>
                  {activeSession && !startDevMutation.isPending ? (
                    <Button variant="secondary" onClick={() => startDevMutation.mutate(true)}>
                      Reinstall & Restart
                    </Button>
                  ) : null}
                </div>

                {startupLogs ? (
                  <div className="border border-[var(--co-border)] bg-[#050607] p-2.5">
                    <div className="mb-1 text-[10px] font-semibold uppercase text-slate-400">
                      Dev Server Startup Logs
                    </div>
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-slate-300">
                      {startupLogs}
                    </pre>
                  </div>
                ) : null}
              </div>

              <p className="mt-4 text-[11px] text-slate-500">
                Supports React / Vite / Vue / Svelte (<code>:5173</code>), Next.js / Express (
                <code>:3000</code>), and Python FastAPI / Flask (<code>:8000</code>). For plain
                HTML/CSS/JS files, switch to <strong>Static HTML</strong> above.
              </p>
            </div>
          )}
        </>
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
            title="CodeArena Isolated Preview"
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
