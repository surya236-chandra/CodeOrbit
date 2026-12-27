import type { FileRecord, PackageManagerId, TerminalSessionDto } from '@codeorbit/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Package, Plus, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactElement, useMemo, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import {
  createTerminalSession,
  execTerminalCommand,
  fetchTerminalSessions,
  installTerminalPackages,
  removeTerminalPackages,
  terminateTerminalSession
} from '../../services/phase7Api';
import { Button } from '../../shared-ui/Primitives';
import { Select } from '../../shared-ui/Select';
import { useToast } from '../../shared-ui/ToastProvider';

const POPULAR_JS_PACKAGES = ['axios', 'lucide-react', 'zod', 'lodash', 'clsx', 'zustand'];
const POPULAR_PY_PACKAGES = ['fastapi', 'uvicorn', 'requests', 'flask', 'pydantic', 'numpy'];

interface ParsedDeps {
  npmDeps: Array<{ name: string; version: string; dev: boolean }>;
  pyDeps: string[];
  hasPackageJson: boolean;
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

  return { npmDeps, pyDeps, hasPackageJson: Boolean(pkgFile) };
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

  const ensureSession = async (): Promise<TerminalSessionDto> => {
    if (activeSession) return activeSession;
    const existing = await fetchTerminalSessions();
    const sameProj = existing.sessions.find((s) => s.projectId === projectId);
    if (sameProj) {
      onSessionReady(sameProj);
      return sameProj;
    }
    for (const other of existing.sessions) {
      await terminateTerminalSession(other.sessionId);
    }
    const created = await createTerminalSession(projectId);
    onSessionReady(created.session);
    return created.session;
  };

  const initPkgMutation = useMutation({
    mutationFn: async () => {
      const sess = await ensureSession();
      return execTerminalCommand(sess.sessionId, {
        command: 'npm init -y',
        autoSync: true
      });
    },
    onSuccess: () => {
      setLastLog('Initialized complete package.json via npm init -y.');
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      pushToast('Created package.json cleanly.', 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'npm init failed.', 'error');
    }
  });

  const installMutation = useMutation({
    mutationFn: async (specs: string[]) => {
      const targetSession = await ensureSession();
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

  const removeMutation = useMutation({
    mutationFn: async ({ mgr, pkg }: { mgr: PackageManagerId; pkg: string }) => {
      const targetSession = await ensureSession();
      return removeTerminalPackages(targetSession.sessionId, {
        manager: mgr,
        packages: [pkg]
      });
    },
    onSuccess: (res) => {
      const out = res.remove;
      setLastLog(`Removed ${out.packages.join(', ')} (${out.durationMs}ms)`);
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      pushToast(`Removed ${out.packages.join(', ')}.`, 'info');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Package removal failed.', 'error');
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
  const busy = installMutation.isPending || removeMutation.isPending || initPkgMutation.isPending;

  return (
    <aside
      aria-label="Packages Manager"
      className="flex h-full flex-col border-r border-[var(--co-border)] bg-[var(--co-bg-surface)] p-3 text-xs text-slate-200"
    >
      <div className="flex items-center justify-between border-b border-[var(--co-border)] pb-2 font-mono">
        <span className="inline-flex items-center gap-1.5 font-bold uppercase text-white">
          <Package className="h-3.5 w-3.5 text-[var(--co-accent)]" aria-hidden="true" />
          <span>Packages</span>
        </span>
        <Select
          ariaLabel="Package manager"
          value={manager}
          onChange={(v) => setManager(v as PackageManagerId)}
          className="px-2 py-1 text-[11px]"
          menuMinWidth={110}
          align="right"
          options={[
            { value: 'npm', label: 'npm' },
            { value: 'pnpm', label: 'pnpm' },
            { value: 'pip', label: 'pip3' }
          ]}
        />
      </div>

      {!parsed.hasPackageJson && manager !== 'pip' ? (
        <Button
          variant="secondary"
          className="mt-2.5 w-full py-1.5 text-xs"
          disabled={busy}
          onClick={() => initPkgMutation.mutate()}
        >
          {initPkgMutation.isPending ? 'Initializing...' : 'Initialize package.json (npm init -y)'}
        </Button>
      ) : null}

      <form onSubmit={handleInstall} className="mt-3 space-y-2">
        <div className="flex gap-1">
          <input
            aria-label="Add package"
            placeholder={manager === 'pip' ? 'e.g. requests, numpy' : 'e.g. axios, lucide-react'}
            value={pkgInput}
            disabled={busy}
            onChange={(e) => setPkgInput(e.target.value)}
            className="min-w-0 flex-1 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-1.5 font-mono text-xs text-white placeholder:text-slate-600"
          />
          <Button
            type="submit"
            className="px-2 py-1.5 text-xs"
            disabled={busy || !pkgInput.trim()}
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
              disabled={busy}
              onClick={() => installMutation.mutate([chip])}
              className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-0.5 font-mono text-[11px] text-slate-300 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] disabled:opacity-50"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      {lastLog ? (
        <div className="mt-3 border border-[var(--co-accent)]/40 bg-[var(--co-bg-canvas)] p-2 font-mono text-[11px] text-[var(--co-accent)]">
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
                  className="group flex items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-2 py-1 text-[11px]"
                >
                  <span className="truncate font-medium text-slate-200">{d.name}</span>
                  <div className="ml-2 flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[10px] text-slate-400">
                      {d.version}
                      {d.dev ? ' (dev)' : ''}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Remove ${d.name}`}
                      onClick={() =>
                        removeMutation.mutate({
                          mgr: manager === 'pnpm' ? 'pnpm' : 'npm',
                          pkg: d.name
                        })
                      }
                      className="text-slate-500 opacity-0 hover:text-red-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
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
              {parsed.pyDeps.map((line) => {
                const basePkg = line.split(/[=<>~![\s]/)[0] ?? line;
                return (
                  <li
                    key={line}
                    className="group flex items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-2 py-1 font-mono text-[11px] text-slate-200"
                  >
                    <span className="truncate">{line}</span>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Remove ${basePkg}`}
                      onClick={() => removeMutation.mutate({ mgr: 'pip', pkg: basePkg })}
                      className="ml-2 shrink-0 text-slate-500 opacity-0 hover:text-red-400 group-hover:opacity-100"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <p className="text-[10px] leading-relaxed text-slate-500">
          Full installed modules live inside <code>node_modules</code> / Python site-packages inside
          your Firecracker VM (excluded from your 25 MB source-file explorer for speed).
        </p>
      </div>
    </aside>
  );
}
