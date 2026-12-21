import type { FileRecord, TerminalSessionDto } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Plus, TerminalSquare, Trash2, X } from 'lucide-react';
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
  fetchTerminalSessions,
  openTerminalShell,
  terminateTerminalSession
} from '../../services/phase7Api';
import { Button } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

interface TerminalLine {
  kind: 'system' | 'input' | 'output' | 'error';
  text: string;
}

/**
 * Evaluates strictly read-only in-memory workspace commands without ever spawning
 * a host OS shell (preserves TC-AH-P7-02 when Docker container PTY is not attached).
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
            'Built-in workspace console commands (read-only sandbox view):',
            '  ls              List files in this project',
            '  cat <path>      Print contents of a project file',
            '  wc <path>       Show line, word, and byte count of a file',
            '  pwd             Show workspace mount directory (/workspace)',
            '  status          Show isolated container session & limits',
            '  echo <text>     Echo text',
            '  clear           Clear console output',
            'Note: Full Linux shell commands (node, python3, git) require Docker Desktop + terminal-service.'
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
        text: `Command "${cmd}" requires a live Docker Linux container PTY (not detected locally). Type "help" to see built-in workspace commands.`
      }
    ]
  };
}

export function TerminalPanel({
  projectId,
  files,
  onClose
}: {
  projectId: string;
  files: FileRecord[];
  onClose: () => void;
}): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [session, setSession] = useState<TerminalSessionDto | null>(null);
  const [activeShellIdx, setActiveShellIdx] = useState(0);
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
      setLines([
        {
          kind: 'system',
          text: `Reattached to active workspace console (session ${match.sessionId.slice(0, 12)}..., ${match.shellCount} shell(s)). Type "help" or "ls".`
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
      setLines([
        {
          kind: 'system',
          text: `CodeOrbit Workspace Console connected (session ${res.session.sessionId.slice(0, 12)}..., network: ${res.session.networkPolicy}). Type "help" or "ls" to inspect project files.`
        }
      ]);
      void queryClient.invalidateQueries({ queryKey: ['terminal-sessions'] });
      pushToast('Workspace terminal session started.', 'success');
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
        { kind: 'system', text: `Opened shell #${res.session.shellCount} in container.` }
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

  const stopMutation = useMutation({
    mutationFn: () => terminateTerminalSession(session!.sessionId),
    onSuccess: () => {
      setSession(null);
      setLines([]);
      void queryClient.invalidateQueries({ queryKey: ['terminal-sessions'] });
      pushToast('Terminal session terminated cleanly.', 'info');
    }
  });

  const handleSubmitCommand = (e: FormEvent) => {
    e.preventDefault();
    if (!session || !commandInput.trim()) return;
    const cmd = commandInput.trim();
    const res = runSafeWorkspaceCommand(cmd, files, session);
    setHistory((prev) => [cmd, ...prev.slice(0, 49)]);
    setHistoryIdx(-1);
    setCommandInput('');
    if (res.clear) {
      setLines([]);
    } else {
      setLines((prev) => [...prev, { kind: 'input', text: `$ ${cmd}` }, ...res.lines]);
    }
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
      className="flex h-60 flex-col border-t border-slate-800 bg-slate-950 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-1.5">
        <div className="flex items-center gap-2">
          <TerminalSquare className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span className="font-semibold text-white">Workspace Terminal</span>
          {session ? (
            <div className="flex items-center gap-1">
              {Array.from({ length: session.shellCount }, (_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveShellIdx(idx)}
                  className={`rounded px-2 py-0.5 text-[11px] ${
                    activeShellIdx === idx
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  shell-{idx + 1}
                </button>
              ))}
              <span className="ml-1 text-[11px] text-slate-400">
                idle {session.idleTimeoutMin}m · net:{session.networkPolicy}
              </span>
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
                ? 'Starting...'
                : otherProjectSession
                  ? 'Switch Terminal Here'
                  : 'Start Terminal'}
            </Button>
          ) : (
            <>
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
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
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
        <div className="p-4 text-slate-400">
          Click <strong>Start Terminal</strong> to launch an isolated workspace session (1 container
          / up to 3 shells, 5-min idle timeout, 60-min max lifetime).
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden bg-[#070b14] font-mono text-xs">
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
            <div ref={outputEndRef} />
          </div>
          <form
            onSubmit={handleSubmitCommand}
            className="flex items-center gap-2 border-t border-slate-800 px-3 py-1.5"
          >
            <span className="select-none text-emerald-400">
              /workspace [shell-{activeShellIdx + 1}] $
            </span>
            <input
              aria-label="Terminal command input"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder='Type "help", "ls", "cat index.js", or "clear"...'
              className="flex-1 bg-transparent text-slate-100 outline-none placeholder:text-slate-600"
            />
          </form>
        </div>
      )}
    </section>
  );
}
