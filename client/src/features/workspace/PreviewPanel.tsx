import type { PreviewTokenDto } from '@codeorbit/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Eye, RefreshCw, X } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import { createPreviewToken } from '../../services/devtoolsApi';
import { fetchFeatureFlags } from '../../services/executionApi';
import { Button } from '../../shared-ui/Primitives';

interface ConsoleEntry {
  level: string;
  text: string;
}

export function PreviewPanel({
  projectId,
  onClose
}: {
  projectId: string;
  onClose: () => void;
}): ReactElement {
  const [preview, setPreview] = useState<PreviewTokenDto | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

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
    if (previewEnabled && !preview && !mintMutation.isPending && !mintMutation.isError) {
      mintMutation.mutate();
    }
  }, [mintMutation, preview, previewEnabled]);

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

  return (
    <aside
      aria-label="Isolated live preview"
      className="flex h-full w-96 shrink-0 flex-col border-l border-slate-800 bg-slate-950 text-xs"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-white">
          <Eye className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          <span>Isolated Preview</span>
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            className="px-2 py-1 text-xs"
            disabled={!previewEnabled || mintMutation.isPending}
            onClick={() => mintMutation.mutate()}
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

      {!previewEnabled ? (
        <div className="flex items-start gap-2 bg-amber-950/60 p-3 text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Live preview is disabled in server configuration. Enable FEATURE_PREVIEW with a distinct
            PREVIEW_ORIGIN to preview web projects.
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
