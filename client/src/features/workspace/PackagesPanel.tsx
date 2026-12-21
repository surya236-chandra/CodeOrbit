import type { FileRecord, PackageManagerId, TerminalSessionDto } from '@codeorbit/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Package, Plus } from 'lucide-react';
import { type FormEvent, type ReactElement, useMemo, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import {
  createTerminalSession,
  installTerminalPackages,
  terminateTerminalSession,
  fetchTerminalSessions
} from '../../services/phase7Api';
import { Button } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

const POPULAR_JS_PACKAGES = ['axios', 'lucide-react', 'zod', 'lodash', 'clsx', 'zustand'];
const POPULAR_PY_PACKAGES = ['fastapi', 'uvicorn', 'requests', 'flask', 'pydantic', 'numpy'];

interface ParsedDeps {
  npmDeps: Array<{ name: string; version: string; dev: boolean }>;
  pyDeps: string[];
}

function parseProjectDependencies(files: FileRecord[]): ParsedDeps {
  const npmDeps: Array<{ name: string; version: string; dev: boolean }> = [];
  const pyDeps: string[] = [];

  const pkgFile = files.find((f) => f.path.toLowerCase() === 'package.json');
  if (pkgFile) {
    try {
      const parsed = JSON.parse(pkgFile.content) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      for (const [name, version] of Object.entries(parsed.dependencies ?? {})) {
        npmDeps.push({ name, version: String(version), dev: false });
      }
      for (const [name, version] of Object.entries(parsed.devDependencies ?? {})) {
        npmDeps.push({ name, version: String(version), dev: true });
      }
    } catch {
      // Ignore malformed JSON while user is typing
    }
  }

  const reqFile = files.find((f) => f.path.toLowerCase() === 'requirements.txt');
  if (reqFile) {
    for (const line of reqFile.content.split(/\r?\n/)) {
      const clean = line.trim();
      if (clean && !clean.startsWith('#')) {
        pyDeps.push(clean);
      }
    }
  }

  return { npmDeps, pyDeps };
}

export function PackagesPanel({
  projectId,
  files,
  activeSession,
  onSessionReady
}: {
  projectId: string;
  files: FileRecord[];
  activeSession: TerminalSessionDto | null;
  onSessionReady: (session: TerminalSessionDto) => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const hasPython = useMemo(
    () =>
      files.some(
        (f) => f.path.toLowerCase() === 'requirements.txt' || f.path.toLowerCase().endsWith('.py')
      ),
    [files]
  );
  const [manager, setManager] = useState<PackageManagerId>(() => (hasPython ? 'pip' : 'npm'));
  const [pkgInput, setPkgInput] = useState('');
  const [isDev, setIsDev] = useState(false);
  const [lastLog, setLastLog] = useState<string>('');

  const parsed = useMemo(() => parseProjectDependencies(files), [files]);

  const installMutation = useMutation({
    mutationFn: async (specs: string[]) => {
      let targetSession = activeSession;
      if (!targetSession) {
        const existing = await fetchTerminalSessions();
        const sameProj = existing.sessions.find((s) => s.projectId === projectId);
        if (sameProj) {
          targetSession = sameProj;
        } else {
          for (const other of existing.sessions) {
            await terminateTerminalSession(other.sessionId);
          }
          const created = await createTerminalSession(projectId);
          targetSession = created.session;
        }
        onSessionReady(targetSession);
      }
      return installTerminalPackages(targetSession.sessionId, {
        manager,
        packages: specs,
        dev: isDev
      });
    },
    onSuccess: (res) => {
      const out = res.install;
      setPkgInput('');
      setLastLog(
        out.exitCode === 0
          ? `Installed ${out.packages.join(', ')} (${out.durationMs}ms)`
          : out.stderr || `Failed (exit ${out.exitCode})`
      );
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['terminal-sessions'] });
      pushToast(
        out.exitCode === 0
          ? `Installed ${out.packages.join(', ')} via ${out.manager}.`
          : `Package install exited with code ${out.exitCode}.`,
        out.exitCode === 0 ? 'success' : 'error'
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Package install failed.';
      setLastLog(msg);
      pushToast(msg, 'error');
    }
  });

  const handleInstall = (e: FormEvent) => {
    e.preventDefault();
    const specs = pkgInput
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (specs.length === 0) return;
    installMutation.mutate(specs);
  };

  const quickChips = manager === 'pip' ? POPULAR_PY_PACKAGES : POPULAR_JS_PACKAGES;

  return (
    <aside
      aria-label="Packages Manager"
      className="flex h-full flex-col border-r border-slate-800 bg-slate-950/95 p-3 text-xs text-slate-200"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-white">
          <Package className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          <span>Packages</span>
        </span>
        <select
          aria-label="Package manager"
          value={manager}
          onChange={(e) => setManager(e.target.value as PackageManagerId)}
          className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[11px] text-slate-200"
        >
          <option value="npm">npm</option>
          <option value="pnpm">pnpm</option>
          <option value="pip">pip3</option>
        </select>
      </div>

      <form onSubmit={handleInstall} className="mt-3 space-y-2">
        <div className="flex gap-1">
          <input
            aria-label="Add package"
            placeholder={manager === 'pip' ? 'e.g. requests, numpy' : 'e.g. axios, lucide-react'}
            value={pkgInput}
            disabled={installMutation.isPending}
            onChange={(e) => setPkgInput(e.target.value)}
            className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white placeholder:text-slate-500"
          />
          <Button
            type="submit"
            className="px-2 py-1.5 text-xs"
            disabled={installMutation.isPending || !pkgInput.trim()}
            aria-label="Install package"
          >
            {installMutation.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>
        {manager !== 'pip' ? (
          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <input type="checkbox" checked={isDev} onChange={(e) => setIsDev(e.target.checked)} />
            <span>Save as devDependency</span>
          </label>
        ) : null}
      </form>

      <div className="mt-3">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
          Popular ({manager})
        </p>
        <div className="flex flex-wrap gap-1">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={installMutation.isPending}
              onClick={() => installMutation.mutate([chip])}
              className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-300 hover:border-sky-500 hover:text-white disabled:opacity-50"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      {lastLog ? (
        <div className="mt-3 rounded-md border border-slate-800 bg-slate-900/80 p-2 font-mono text-[11px] text-sky-300">
          {lastLog}
        </div>
      ) : null}

      <div className="mt-4 flex-1 space-y-3 overflow-y-auto">
        {parsed.npmDeps.length > 0 ? (
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              package.json ({parsed.npmDeps.length})
            </p>
            <ul className="space-y-1">
              {parsed.npmDeps.map((d) => (
                <li
                  key={`${d.dev ? 'dev' : 'prod'}:${d.name}`}
                  className="flex items-center justify-between rounded bg-slate-900/70 px-2 py-1 text-[11px]"
                >
                  <span className="truncate font-medium text-slate-200">{d.name}</span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-slate-400">
                    {d.version}
                    {d.dev ? ' (dev)' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {parsed.pyDeps.length > 0 ? (
          <div>
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              requirements.txt ({parsed.pyDeps.length})
            </p>
            <ul className="space-y-1">
              {parsed.pyDeps.map((line) => (
                <li
                  key={line}
                  className="truncate rounded bg-slate-900/70 px-2 py-1 font-mono text-[11px] text-slate-200"
                >
                  {line}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {parsed.npmDeps.length === 0 && parsed.pyDeps.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            No dependencies declared yet. Add any npm, pnpm, or pip package above to install
            directly in your Firecracker sandbox.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
