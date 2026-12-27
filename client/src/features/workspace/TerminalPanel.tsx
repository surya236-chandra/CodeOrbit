import type { FileRecord, TerminalPreviewUrlDto, TerminalSessionDto } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  TerminalSquare,
  Trash2,
  X
} from 'lucide-react';
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactElement,
  useEffect,
  useRef,
  useState
} from 'react';
import { ApiClientError } from '../../services/apiClient';
import { fetchFeatureFlags } from '../../services/executionApi';
import {
  createTerminalSession,
  execTerminalCommand,
  fetchTerminalSessions,
  openTerminalShell,
  startTerminalDevServer,
  syncTerminalWorkspace,
  terminateTerminalSession
} from '../../services/phase7Api';
import { Button } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

interface TerminalLine {
  kind: 'system' | 'input' | 'output' | 'error';
  text: string;
}

function commandLikelyMutatesFiles(cmd: string): boolean {
  return /\b(npm|pnpm|bun|yarn|pip|pip3|uv|touch|mkdir|rm|mv|cp|npx|git|create-)\b|>/.test(cmd);
}

const QUICK_COMMANDS: ReadonlyArray<{ label: string; cmd: string; detached?: boolean }> = [
  {
    label: 'Runtimes',
    cmd: 'node -v && python3 --version && javac -version && g++ --version | head -n 1'
  },
  { label: 'ls -la', cmd: 'ls -la' },
  { label: 'npm init -y', cmd: 'npm init -y' },
  { label: 'npm install', cmd: 'npm install' },
  { label: 'pip install -r', cmd: 'pip3 install -r requirements.txt' }
];

/**
 * Evaluates strictly read-only in-memory workspace commands when no live Firecracker
 * VM is attached (preserves TC-AH-P7-02 — never spawns a host OS shell).
 */
function runSafeWorkspaceCommand(
  rawCmd: string,
  files: FileRecord[],
  session: TerminalSessionDto
): { lines: TerminalLine[]; clear?: boolean } {
  const trimmed = rawCmd.trim();
  const [cmd, ...args] = trimmed.split(/\s+/);
  const name = (cmd ?? '').toLowerCase();

  if (name === 'clear' || name === 'cls') {
    return { lines: [], clear: true };
  }
  if (name === 'help') {
    return {
      lines: [
        {
          kind: 'output',
          text: [
            'Built-in workspace console commands (read-only fallback mode):',
            '  ls              List files in this project',
            '  cat <path>      Print contents of a project file',
            '  wc <path>       Show line, word, and byte count of a file',
            '  pwd             Show workspace mount directory (/workspace)',
            '  status          Show isolated container session & limits',
            '  echo <text>     Echo text',
            '  clear           Clear console output',
            'Configure VERCEL_TOKEN on the server to unlock full Firecracker Linux shell (npm, pip, python3, node, java, g++, git).'
          ].join('\n')
        }
      ]
    };
  }
  if (name === 'pwd') {
    return { lines: [{ kind: 'output', text: '/workspace' }] };
  }
  if (name === 'ls' || name === 'dir') {
    const out =
      files.length > 0
        ? files
            .map((f) => f.path)
            .sort()
            .join('\n')
        : '(empty workspace)';
    return { lines: [{ kind: 'output', text: out }] };
  }
  if (name === 'echo') {
    return { lines: [{ kind: 'output', text: args.join(' ') }] };
  }
  if (name === 'status') {
    return {
      lines: [
        {
          kind: 'output',
          text: `Session: ${session.sessionId.slice(0, 12)}... | Shells: ${session.shellCount}/${session.maxShells} | Idle cap: ${session.idleTimeoutMin}m | Max lifetime: ${session.maxLifetimeMin}m | Network: ${session.networkPolicy}`
        }
      ]
    };
  }
  if (name === 'cat') {
    const target = args[0];
    if (!target) return { lines: [{ kind: 'error', text: 'Usage: cat <file-path>' }] };
    const found = files.find((f) => f.path.toLowerCase() === target.toLowerCase());
    if (!found)
      return { lines: [{ kind: 'error', text: `cat: ${target}: No such file in workspace` }] };
    return { lines: [{ kind: 'output', text: found.content || '(empty file)' }] };
  }
  if (name === 'wc') {
    const target = args[0];
    if (!target) return { lines: [{ kind: 'error', text: 'Usage: wc <file-path>' }] };
    const found = files.find((f) => f.path.toLowerCase() === target.toLowerCase());
    if (!found)
      return { lines: [{ kind: 'error', text: `wc: ${target}: No such file in workspace` }] };
    const lineCount = found.content ? found.content.split(/\r?\n/).length : 0;
    const words = found.content.trim() ? found.content.trim().split(/\s+/).length : 0;
    return {
      lines: [
        {
          kind: 'output',
          text: `${lineCount} lines, ${words} words, ${found.size} bytes — ${found.path}`
        }
      ]
    };
  }

  return {
    lines: [
      {
        kind: 'error',
        text: `Command "${cmd}" requires a live Firecracker Linux sandbox (not configured on this server). Type "help" for built-in commands.`
      }
    ]
  };
}

export function TerminalPanel({
  projectId,
  files,
  externalSession,
  onSessionChange,
  onClose
}: {
  projectId: string;
  files: FileRecord[];
  externalSession?: TerminalSessionDto | null;
  onSessionChange?: (session: TerminalSessionDto | null) => void;
  onClose: () => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [session, setSession] = useState<TerminalSessionDto | null>(externalSession ?? null);
  const [activeShellIdx, setActiveShellIdx] = useState(0);
  const [cwd, setCwd] = useState(externalSession?.cwd ?? '/vercel/workspace');
  const [previewUrls, setPreviewUrls] = useState<TerminalPreviewUrlDto[]>(
    externalSession?.previewUrls ?? []
  );

  useEffect(() => {
    if (externalSession && (!session || session.sessionId !== externalSession.sessionId)) {
      setSession(externalSession);
      if (externalSession.cwd) setCwd(externalSession.cwd);
      if (externalSession.previewUrls) setPreviewUrls(externalSession.previewUrls);
    }
  }, [externalSession, session]);

  useEffect(() => {
    onSessionChange?.(session);
  }, [onSessionChange, session]);
  const [detachedMode, setDetachedMode] = useState(false);
  const [lines, setLines] = useState<TerminalLine[]>([]);
  const [commandInput, setCommandInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const outputEndRef = useRef<HTMLDivElement | null>(null);

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });
  const terminalEnabled = featuresQuery.data?.FEATURE_TERMINAL ?? false;

  const existingSessionsQuery = useQuery({
    queryKey: ['terminal-sessions'],
    queryFn: fetchTerminalSessions,
    enabled: terminalEnabled
  });

  // Auto-reattach if an active terminal session already exists for this project
  useEffect(() => {
    if (session || !existingSessionsQuery.data) return;
    const match = existingSessionsQuery.data.sessions.find((s) => s.projectId === projectId);
    if (match) {
      setSession(match);
      if (match.cwd) setCwd(match.cwd);
      if (match.previewUrls) setPreviewUrls(match.previewUrls);
      const isLive = match.sandboxMode === 'firecracker';
      setLines([
        {
          kind: 'system',
          text: isLive
            ? `Reattached to live Firecracker Linux VM (session ${match.sessionId.slice(0, 12)}...). Run npm, pnpm, bun, pip3, uv, node, tsx, python3, javac/java, g++, git.`
            : `Reattached to workspace console (session ${match.sessionId.slice(0, 12)}..., ${match.shellCount} shell(s)). Type "help" or "ls".`
        }
      ]);
    }
  }, [existingSessionsQuery.data, projectId, session]);

  const otherProjectSession = !session
    ? (existingSessionsQuery.data?.sessions.find((s) => s.projectId !== projectId) ?? null)
    : null;

  useEffect(() => {
    outputEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  const hasPackageJson = files.some((f) => f.path.toLowerCase() === 'package.json');
  const hasRequirementsTxt = files.some((f) => f.path.toLowerCase() === 'requirements.txt');
  const smartQuickCommands = QUICK_COMMANDS.filter((q) => {
    if (q.label === 'npm install') return hasPackageJson;
    if (q.label === 'npm init -y') return !hasPackageJson;
    if (q.label === 'pip install -r') return hasRequirementsTxt;
    return true;
  });

  const isFirecracker = session?.sandboxMode === 'firecracker';

  const startMutation = useMutation({
    mutationFn: async () => {
      if (otherProjectSession) {
        await terminateTerminalSession(otherProjectSession.sessionId);
      }
      return createTerminalSession(projectId);
    },
    onSuccess: (res) => {
      setSession(res.session);
      setActiveShellIdx(0);
      setCwd(res.session.cwd ?? '/vercel/workspace');
      setPreviewUrls(res.session.previewUrls ?? []);
      const isLive = res.session.sandboxMode === 'firecracker';
      setLines([
        {
          kind: 'system',
          text: isLive
            ? 'Firecracker Linux Sandbox booted (Ubuntu 26.04 · Node 24 · Bun · Python 3.14 · pip3/uv · OpenJDK 21 · GCC · tsx · Git). Your project files are mounted in /vercel/workspace.'
            : `CodeArena Workspace Console connected (session ${res.session.sessionId.slice(0, 12)}..., network: ${res.session.networkPolicy}). Type "help" or "ls".`
        }
      ]);
      void queryClient.invalidateQueries({ queryKey: ['terminal-sessions'] });
      pushToast(
        isLive ? 'Live Firecracker Linux sandbox ready.' : 'Workspace terminal session started.',
        'success'
      );
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Unable to start terminal session.',
        'error'
      );
    }
  });

  const addShellMutation = useMutation({
    mutationFn: () =>
      openTerminalShell(session!.sessionId, `shell-${(session?.shellCount ?? 1) + 1}`),
    onSuccess: (res) => {
      setSession(res.session);
      setActiveShellIdx(res.session.shellCount - 1);
      setLines((prev) => [
        ...prev,
        { kind: 'system', text: `Opened shell #${res.session.shellCount} in sandbox.` }
      ]);
      void queryClient.invalidateQueries({ queryKey: ['terminal-sessions'] });
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Cannot open another shell.',
        'error'
      );
    }
  });

  const execMutation = useMutation({
    mutationFn: (payload: { command: string; detached: boolean }) =>
      execTerminalCommand(session!.sessionId, {
        command: payload.command,
        cwd,
        detached: payload.detached,
        autoSync: !payload.detached && commandLikelyMutatesFiles(payload.command)
      }),
    onSuccess: (res, vars) => {
      const r = res.result;
      setCwd(r.cwd);
      if (r.previewUrls.length > 0) {
        setPreviewUrls(r.previewUrls);
      }
      const nextLines: TerminalLine[] = [];
      if (r.stdout) nextLines.push({ kind: 'output', text: r.stdout });
      if (r.stderr) nextLines.push({ kind: 'error', text: r.stderr });
      if (/^\s*npm\s+(i|install)\s+init(\s|$)/i.test(vars.command)) {
        nextLines.push({
          kind: 'system',
          text: 'Tip: "npm i init" installs a tiny npm package named "init". To generate a full package.json, run "npm init -y" instead.'
        });
      }
      if (r.synced && (r.synced.createdCount > 0 || r.synced.updatedCount > 0)) {
        void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
        nextLines.push({
          kind: 'system',
          text: `[auto-synced ${r.synced.createdCount} added, ${r.synced.updatedCount} updated file(s) to Editor]`
        });
      }
      if (r.detached) {
        void queryClient.invalidateQueries({ queryKey: ['terminal-ports'] });
        nextLines.push({
          kind: 'system',
          text: `Background server started for "${vars.command}". Open Live Preview once listening.`
        });
      } else if (r.exitCode !== 0 && r.exitCode !== null) {
        nextLines.push({
          kind: 'error',
          text: `[exited with code ${r.exitCode} in ${r.durationMs}ms]`
        });
      } else if (!r.stdout && !r.stderr) {
        nextLines.push({ kind: 'system', text: `[done in ${r.durationMs}ms]` });
      }
      setLines((prev) => [...prev, ...nextLines]);
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Command execution failed.';
      setLines((prev) => [...prev, { kind: 'error', text: msg }]);
      pushToast(msg, 'error');
    }
  });

  const startDevMutation = useMutation({
    mutationFn: () => startTerminalDevServer(session!.sessionId, {}),
    onSuccess: (res) => {
      const dev = res.dev;
      void queryClient.invalidateQueries({ queryKey: ['terminal-ports'] });
      if (dev.synced && (dev.synced.createdCount > 0 || dev.synced.updatedCount > 0)) {
        void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      }
      setLines((prev) => [
        ...prev,
        { kind: 'output', text: dev.logs },
        {
          kind: 'system',
          text: dev.ready
            ? `Dev server LIVE on port :${dev.port} (${dev.url ?? ''}). Click Preview in the toolbar!`
            : `Dev server launched (${dev.command}) — port :${dev.port} still starting.`
        }
      ]);
      pushToast(
        dev.ready ? `Dev server live on :${dev.port}!` : 'Dev server launched.',
        dev.ready ? 'success' : 'info'
      );
    },
    onError: (err) => {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to start dev server.';
      setLines((prev) => [...prev, { kind: 'error', text: msg }]);
      pushToast(msg, 'error');
    }
  });

  const syncMutation = useMutation({
    mutationFn: () => syncTerminalWorkspace(session!.sessionId),
    onSuccess: (res) => {
      const s = res.sync;
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      const summary = `Synced sandbox files to editor: ${s.createdCount} added, ${s.updatedCount} updated (${s.totalFiles} total).`;
      setLines((prev) => [...prev, { kind: 'system', text: summary }]);
      pushToast(summary, 'success');
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Failed to sync files from sandbox.',
        'error'
      );
    }
  });

  const stopMutation = useMutation({
    mutationFn: () => terminateTerminalSession(session!.sessionId),
    onSuccess: () => {
      setSession(null);
      setPreviewUrls([]);
      setLines([]);
      void queryClient.invalidateQueries({ queryKey: ['terminal-sessions'] });
      pushToast('Terminal sandbox stopped cleanly.', 'info');
    }
  });

  const executeTextCommand = (rawCommand: string, forceDetached?: boolean) => {
    if (!session || !rawCommand.trim()) return;
    const cmd = rawCommand.trim();
    setHistory((prev) => [cmd, ...prev.slice(0, 49)]);
    setHistoryIdx(-1);
    setCommandInput('');

    if (cmd.toLowerCase() === 'clear' || cmd.toLowerCase() === 'cls') {
      setLines([]);
      return;
    }

    if (!isFirecracker) {
      const res = runSafeWorkspaceCommand(cmd, files, session);
      if (res.clear) {
        setLines([]);
      } else {
        setLines((prev) => [...prev, { kind: 'input', text: `$ ${cmd}` }, ...res.lines]);
      }
      return;
    }

    const useDetached = forceDetached ?? detachedMode;
    setLines((prev) => [
      ...prev,
      { kind: 'input', text: `${cwd} $ ${cmd}${useDetached ? '  [background]' : ''}` }
    ]);
    execMutation.mutate({ command: cmd, detached: useDetached });
  };

  const handleSubmitCommand = (e: FormEvent) => {
    e.preventDefault();
    if (execMutation.isPending) return;
    executeTextCommand(commandInput);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp' && history.length > 0) {
      e.preventDefault();
      const next = Math.min(historyIdx + 1, history.length - 1);
      setHistoryIdx(next);
      setCommandInput(history[next] ?? '');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = historyIdx - 1;
      setHistoryIdx(next);
      setCommandInput(next >= 0 ? (history[next] ?? '') : '');
    }
  };

  return (
    <section
      aria-label="Isolated workspace terminal"
      className="flex h-full flex-col border-t border-[var(--co-border)] bg-[var(--co-bg-canvas)] text-sm md:h-72"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3.5 py-2 font-mono">
        <div className="flex flex-wrap items-center gap-2">
          <TerminalSquare className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
          <span className="text-xs font-bold uppercase text-white">Workspace Terminal</span>
          {session ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`border px-2 py-0.5 text-[10px] font-bold uppercase ${
                  isFirecracker
                    ? 'border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 text-[var(--co-accent)]'
                    : 'border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] text-slate-300'
                }`}
              >
                {isFirecracker ? 'Firecracker Linux VM' : 'Read-Only Console'}
              </span>
              {Array.from({ length: session.shellCount }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveShellIdx(idx)}
                  className={`border px-2 py-0.5 text-[11px] font-bold ${
                    activeShellIdx === idx
                      ? 'border-[var(--co-accent)] bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                      : 'border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] text-slate-300 hover:border-[var(--co-accent)]'
                  }`}
                >
                  shell-{idx + 1}
                </button>
              ))}
              {isFirecracker && previewUrls.length > 0 ? (
                <div className="flex items-center gap-1">
                  {previewUrls.map((p) => (
                    <a
                      key={p.port}
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 border border-cyan-500/50 bg-cyan-950/60 px-2 py-0.5 text-[10px] text-cyan-300 hover:bg-cyan-900"
                      title={`Open live dev server on port ${p.port}`}
                    >
                      <span>:{p.port}</span>
                      <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="flex items-center gap-1.5">
          {!session ? (
            <Button
              variant="primary"
              className="px-2 py-1 text-xs"
              disabled={!terminalEnabled || startMutation.isPending}
              onClick={() => startMutation.mutate()}
            >
              {startMutation.isPending
                ? 'Booting Sandbox...'
                : otherProjectSession
                  ? 'Switch Sandbox Here'
                  : 'Start Live Terminal'}
            </Button>
          ) : (
            <>
              {isFirecracker ? (
                <Button
                  variant="secondary"
                  className="px-2 py-1 text-xs"
                  disabled={syncMutation.isPending || execMutation.isPending}
                  onClick={() => syncMutation.mutate()}
                  title="Pull newly installed or scaffolded files from sandbox into File Explorer"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${syncMutation.isPending ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Sync Files</span>
                </Button>
              ) : null}
              <Button
                variant="ghost"
                className="px-2 py-1 text-xs"
                disabled={session.shellCount >= session.maxShells || addShellMutation.isPending}
                onClick={() => addShellMutation.mutate()}
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
                <span>Shell</span>
              </Button>
              <Button
                variant="danger"
                className="px-2 py-1 text-xs"
                disabled={stopMutation.isPending}
                onClick={() => stopMutation.mutate()}
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                <span>Stop</span>
              </Button>
            </>
          )}
          <button
            type="button"
            aria-label="Close terminal panel"
            onClick={onClose}
            className="border border-transparent p-1 text-slate-400 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {!terminalEnabled ? (
        <div className="flex items-center gap-2 bg-amber-950/60 p-3 text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Interactive terminal is disabled in server settings. Enable FEATURE_TERMINAL to open a
            workspace terminal session.
          </span>
        </div>
      ) : !session ? (
        <div className="space-y-2 p-4 text-slate-400">
          <p>
            Click <strong>Start Live Terminal</strong> to launch an isolated Linux sandbox with{' '}
            <strong>Node 24, npm, pnpm, Bun, Python 3.14, pip, uv, Java 21, GCC/G++, tsx</strong>{' '}
            and <strong>Git</strong>.
          </p>
          <p className="text-[11px] text-slate-500">
            Install frameworks & libraries (<code>npm install react express</code>,{' '}
            <code>pip3 install fastapi uvicorn</code>), run dev servers on ports 3000 / 5173 / 8000,
            and sync new files straight back to your editor.
          </p>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden bg-[#050607] font-mono text-sm">
          {isFirecracker ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-1 font-mono text-[11px]">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-slate-500 uppercase">QUICK:</span>
                {hasPackageJson || hasRequirementsTxt ? (
                  <button
                    type="button"
                    disabled={execMutation.isPending || startDevMutation.isPending}
                    onClick={() => startDevMutation.mutate()}
                    className="border border-[var(--co-accent)] bg-[var(--co-accent)]/15 px-2 py-0.5 font-bold uppercase text-[var(--co-accent)] hover:bg-[var(--co-accent)] hover:text-[var(--co-accent-contrast)] disabled:opacity-50"
                  >
                    {startDevMutation.isPending ? 'Starting Dev...' : 'Install & Start Dev'}
                  </button>
                ) : null}
                {smartQuickCommands.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={execMutation.isPending}
                    onClick={() => executeTextCommand(q.cmd, q.detached ?? false)}
                    className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-1.5 py-0.5 text-slate-300 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] disabled:opacity-50"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
              <label className="flex cursor-pointer items-center gap-1.5 text-slate-300">
                <input
                  type="checkbox"
                  checked={detachedMode}
                  onChange={(e) => setDetachedMode(e.target.checked)}
                />
                <span>Background (Dev Server)</span>
              </label>
            </div>
          ) : null}

          <div className="flex-1 space-y-1 overflow-y-auto p-3">
            {lines.map((line, i) => (
              <pre
                key={i}
                className={`whitespace-pre-wrap break-words ${
                  line.kind === 'error'
                    ? 'text-red-300'
                    : line.kind === 'input'
                      ? 'text-sky-300'
                      : line.kind === 'system'
                        ? 'text-slate-400'
                        : 'text-emerald-300'
                }`}
              >
                {line.text}
              </pre>
            ))}
            {execMutation.isPending ? (
              <div className="flex items-center gap-1.5 text-sky-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Executing in Firecracker sandbox...</span>
              </div>
            ) : null}
            <div ref={outputEndRef} />
          </div>

          <form
            onSubmit={handleSubmitCommand}
            className="flex items-center gap-2 border-t border-slate-800 px-3 py-2"
          >
            <span className="max-w-[120px] shrink-0 truncate select-none text-xs text-emerald-400 sm:max-w-none sm:text-sm">
              {isFirecracker ? cwd : '/workspace'} [shell-{activeShellIdx + 1}] $
            </span>
            <input
              aria-label="Terminal command input"
              value={commandInput}
              disabled={execMutation.isPending}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isFirecracker
                  ? 'npm install, pip3 install, node, python3, git...'
                  : 'Type "help", "ls", "cat index.js", or "clear"...'
              }
              className="min-w-0 flex-1 bg-transparent text-slate-100 outline-none placeholder:text-slate-600 disabled:opacity-50"
            />
          </form>
        </div>
      )}
    </section>
  );
}
