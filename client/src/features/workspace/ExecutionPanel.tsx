import {
  type ExecutionJobDto,
  type FileRecord,
  type LanguageRuntimeDto,
  MVP_LANGUAGE_IDS,
  type MvpLanguageId,
  isTerminalExecutionStatus
} from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  History,
  Play,
  Square,
  Terminal
} from 'lucide-react';
import { type ReactElement, useEffect, useMemo, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import {
  cancelExecution,
  createExecution,
  fetchExecution,
  fetchExecutionHistory,
  fetchFeatureFlags,
  fetchLanguages
} from '../../services/executionApi';
import { subscribeToExecutionJob } from '../../services/socketClient';
import { Button } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

export interface ExecutionPanelProps {
  projectId: string;
  projectLanguage: string;
  files: FileRecord[];
  activeFilePath: string | null;
  onBeforeRun?: () => Promise<void>;
  onOpenLivePreview?: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

function resolveInitialLanguage(projectLanguage: string): MvpLanguageId {
  return (MVP_LANGUAGE_IDS as readonly string[]).includes(projectLanguage)
    ? (projectLanguage as MvpLanguageId)
    : 'javascript';
}

type PanelTab = 'output' | 'stderr' | 'stdin' | 'history';

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function verdictTone(
  verdict: ExecutionJobDto['verdict'],
  status: ExecutionJobDto['status']
): string {
  if (status === 'queued' || status === 'running') return 'bg-sky-950 text-sky-300';
  if (status === 'cancelled') return 'bg-slate-800 text-slate-300';
  if (verdict === 'ACCEPTED') return 'bg-emerald-950 text-emerald-300';
  if (verdict === 'TIME_LIMIT' || verdict === 'MEMORY_LIMIT' || verdict === 'OUTPUT_LIMIT') {
    return 'bg-amber-950 text-amber-300';
  }
  return 'bg-red-950 text-red-300';
}

function detectLanguageFromFilePath(filePath: string | null): MvpLanguageId | null {
  if (!filePath) return null;
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.java')) return 'java';
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.cxx')) return 'cpp';
  if (
    lower.endsWith('.js') ||
    lower.endsWith('.mjs') ||
    lower.endsWith('.cjs') ||
    lower.endsWith('.ts') ||
    lower.endsWith('.tsx')
  )
    return 'javascript';
  return null;
}

export function ExecutionPanel({
  projectId,
  projectLanguage,
  files,
  activeFilePath,
  onBeforeRun,
  onOpenLivePreview,
  collapsed,
  onToggleCollapse
}: ExecutionPanelProps): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [selectedLanguage, setSelectedLanguage] = useState<MvpLanguageId>(() =>
    resolveInitialLanguage(projectLanguage)
  );
  const [selectedEntryFile, setSelectedEntryFile] = useState<string>('');
  const [stdin, setStdin] = useState<string>('');
  const [activeTab, setActiveTab] = useState<PanelTab>('output');
  const [currentJob, setCurrentJob] = useState<ExecutionJobDto | null>(null);

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });

  const languagesQuery = useQuery({
    queryKey: ['languages'],
    queryFn: fetchLanguages,
    staleTime: 30_000
  });

  const historyQuery = useQuery({
    queryKey: ['execution-history', projectId],
    queryFn: () => fetchExecutionHistory(projectId, 15),
    enabled: projectId.length > 0
  });

  const languages = useMemo<LanguageRuntimeDto[]>(
    () => languagesQuery.data?.languages ?? [],
    [languagesQuery.data?.languages]
  );

  const selectedRuntime = useMemo(
    () => languages.find((l) => l.id === selectedLanguage) ?? null,
    [languages, selectedLanguage]
  );

  const executionFeatureEnabled = featuresQuery.data?.FEATURE_EXECUTION ?? false;

  const isWebFrameworkProject = useMemo(
    () =>
      files.some((f) => {
        const lower = f.path.toLowerCase();
        if (lower === 'package.json') {
          return /"(vite|next|react|vue|svelte|express)"/i.test(f.content);
        }
        if (lower === 'requirements.txt') {
          return /(fastapi|uvicorn|flask)/i.test(f.content);
        }
        return false;
      }),
    [files]
  );

  // Auto-align selected language when user switches to a .py/.java/.cpp/.js file
  useEffect(() => {
    const inferred = detectLanguageFromFilePath(activeFilePath);
    if (inferred) {
      setSelectedLanguage(inferred);
    }
  }, [activeFilePath]);

  // Keep entryFile synchronized to a runnable code file (skipping README.md & bundler configs)
  useEffect(() => {
    const isConfigFile = (p: string) =>
      /(^|\/)(vite|next|tailwind|postcss|eslint|prettier|babel|jest|vitest)\.config\.[a-z]+$/i.test(
        p
      );
    const isCodeFile = (p: string) =>
      /\.(js|mjs|cjs|jsx|ts|tsx|py|java|cpp|cc|cxx)$/i.test(p) && !isConfigFile(p);
    if (
      selectedEntryFile &&
      files.some((f) => f.path === selectedEntryFile) &&
      isCodeFile(selectedEntryFile)
    ) {
      return;
    }
    if (
      activeFilePath &&
      files.some((f) => f.path === activeFilePath) &&
      isCodeFile(activeFilePath)
    ) {
      setSelectedEntryFile(activeFilePath);
      return;
    }
    const preferred =
      files.find((f) => /^(src\/)?(index|main|server|app)\.(js|ts|py|java|cpp)$/i.test(f.path)) ??
      files.find((f) => isCodeFile(f.path)) ??
      files[0];
    if (preferred) {
      setSelectedEntryFile(preferred.path);
    }
  }, [activeFilePath, files, selectedEntryFile]);

  const isRunning = currentJob !== null && !isTerminalExecutionStatus(currentJob.status);

  // Real-time Socket.IO subscription + polling fallback for active jobs
  useEffect(() => {
    if (!currentJob || isTerminalExecutionStatus(currentJob.status)) return;
    const jobId = currentJob.id;

    const unsubscribe = subscribeToExecutionJob(jobId, (event) => {
      setCurrentJob(event.job);
      if (isTerminalExecutionStatus(event.job.status)) {
        void queryClient.invalidateQueries({ queryKey: ['execution-history', projectId] });
        if (event.job.stderr && !event.job.stdout) {
          setActiveTab('stderr');
        }
      }
    });

    const pollTimer = window.setInterval(() => {
      void fetchExecution(jobId)
        .then((res) => {
          setCurrentJob(res.job);
          if (isTerminalExecutionStatus(res.job.status)) {
            void queryClient.invalidateQueries({ queryKey: ['execution-history', projectId] });
          }
        })
        .catch(() => undefined);
    }, 1500);

    return () => {
      unsubscribe();
      window.clearInterval(pollTimer);
    };
  }, [currentJob?.id, currentJob?.status, projectId, queryClient]);

  const runMutation = useMutation({
    mutationFn: async () => {
      if (onBeforeRun) {
        await onBeforeRun();
      }
      const entryFile = selectedEntryFile || activeFilePath || files[0]?.path;
      return createExecution(
        {
          projectId,
          language: selectedLanguage,
          ...(entryFile ? { entryFile } : {}),
          stdin
        },
        generateIdempotencyKey()
      );
    },
    onSuccess: (res) => {
      setCurrentJob(res.job);
      setActiveTab('output');
      void queryClient.invalidateQueries({ queryKey: ['execution-history', projectId] });
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Unable to start execution.',
        'error'
      );
    }
  });

  const cancelMutation = useMutation({
    mutationFn: (jobId: string) => cancelExecution(jobId),
    onSuccess: (res) => {
      setCurrentJob(res.job);
      void queryClient.invalidateQueries({ queryKey: ['execution-history', projectId] });
      pushToast('Execution cancelled.', 'info');
    },
    onError: (err) => {
      pushToast(
        err instanceof ApiClientError ? err.message : 'Could not cancel execution.',
        'error'
      );
    }
  });

  const canRun =
    executionFeatureEnabled &&
    selectedRuntime?.status === 'available' &&
    files.length > 0 &&
    !isRunning &&
    !runMutation.isPending;

  return (
    <section
      aria-label="Code execution panel"
      className={`flex shrink-0 flex-col border-t border-[var(--co-border)] bg-[var(--co-bg-canvas)] font-mono text-sm ${
        collapsed ? 'h-11' : 'h-52 sm:h-64'
      }`}
    >
      {/* Toolbar */}
      <div className="co-no-scrollbar flex items-center justify-between gap-2 overflow-x-auto border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-2.5 py-2 sm:flex-wrap sm:overflow-visible sm:px-3.5">
        <div className="flex shrink-0 items-center gap-1.5 sm:flex-wrap sm:gap-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-bold uppercase text-slate-200 hover:bg-[var(--co-bg-elevated)]"
            aria-expanded={!collapsed}
          >
            <Terminal className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
            <span>Run</span>
            {collapsed ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {/* Language + Runtime Version Selector (EC-098) */}
          <select
            aria-label="Execution language"
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value as MvpLanguageId)}
            className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-1 text-xs text-slate-200"
          >
            {languages.length > 0 ? (
              languages.map((lang) => (
                <option key={lang.id} value={lang.id}>
                  {lang.displayName} ({lang.runtimeVersion})
                </option>
              ))
            ) : (
              <option value={selectedLanguage}>{selectedLanguage}</option>
            )}
          </select>
          {selectedRuntime ? (
            <span
              className={`border px-2 py-0.5 text-[10px] font-bold uppercase ${
                executionFeatureEnabled && selectedRuntime.status === 'available'
                  ? 'border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 text-[var(--co-accent)]'
                  : 'border-amber-500/60 bg-amber-950/60 text-amber-300'
              }`}
            >
              {executionFeatureEnabled && selectedRuntime.status === 'available'
                ? 'Sandbox Ready'
                : 'Sandbox Offline'}
            </span>
          ) : null}

          {/* Entrypoint Selector (EC-097) */}
          <select
            aria-label="Entry file"
            value={selectedEntryFile}
            onChange={(e) => setSelectedEntryFile(e.target.value)}
            className="max-w-[140px] border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-1 text-xs text-slate-200 sm:max-w-[200px]"
          >
            {files.map((f) => (
              <option key={f.id} value={f.path}>
                {f.path}
              </option>
            ))}
          </select>

          {!isRunning ? (
            <Button
              variant="primary"
              className="px-2.5 py-1 text-xs"
              disabled={!canRun}
              onClick={() => runMutation.mutate()}
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              <span>{runMutation.isPending ? 'Starting...' : 'Run'}</span>
            </Button>
          ) : (
            <Button
              variant="danger"
              className="px-2.5 py-1 text-xs"
              disabled={cancelMutation.isPending}
              onClick={() => currentJob && cancelMutation.mutate(currentJob.id)}
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              <span>Cancel</span>
            </Button>
          )}
        </div>

        {/* Metrics & Verdict Bar (EC-105) */}
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          {currentJob ? (
            <>
              <span
                className={`px-2 py-0.5 font-bold uppercase ${verdictTone(
                  currentJob.verdict,
                  currentJob.status
                )}`}
              >
                {currentJob.verdict ?? currentJob.status.toUpperCase()}
              </span>
              {currentJob.exitCode !== null ? <span>exit {currentJob.exitCode}</span> : null}
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {currentJob.metrics.runMs}ms
              </span>
            </>
          ) : selectedRuntime ? (
            <span>
              Limits: {selectedRuntime.limits.timeoutSec}s · {selectedRuntime.limits.memoryMb}MB
            </span>
          ) : null}
        </div>
      </div>

      {!collapsed ? (
        <div className="flex flex-1 flex-col overflow-hidden">
          {/* Status Notices */}
          {isWebFrameworkProject && onOpenLivePreview ? (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950/60 px-3 py-1.5 text-sky-200">
              <span>
                Web framework project detected (uses npm/pip packages & dev server). Launch Live
                Preview for hot-reload, or use Run for standalone single-file scripts.
              </span>
              <Button
                variant="secondary"
                className="px-2 py-0.5 text-[11px]"
                onClick={onOpenLivePreview}
              >
                Open Live Preview
              </Button>
            </div>
          ) : null}
          {!executionFeatureEnabled ? (
            <div className="flex items-center gap-2 bg-amber-950/60 px-3 py-1.5 text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Sandbox code runner is disabled. Configure Vercel Firecracker Sandbox or Docker
                runner and enable FEATURE_EXECUTION to execute JavaScript, TypeScript, Python, Java,
                and C++ safely.
              </span>
            </div>
          ) : selectedRuntime?.status === 'unavailable' ? (
            <div className="flex items-center gap-2 bg-amber-950/60 px-3 py-1.5 text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {selectedRuntime.displayName} ({selectedRuntime.runtimeVersion}) is waiting for
                sandbox runtime verification.
              </span>
            </div>
          ) : null}

          {currentJob?.outputTruncated ? (
            <div className="flex items-center gap-2 bg-amber-950/70 px-3 py-1 text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Output exceeded the 64 KB cap and was truncated.</span>
            </div>
          ) : null}

          {/* Sub-tabs */}
          <div className="flex items-center gap-1 border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 uppercase">
            {(
              [
                ['output', 'Output'],
                ['stderr', currentJob?.stderr ? 'Errors (!)' : 'Errors'],
                ['stdin', 'Stdin'],
                ['history', 'History']
              ] as const
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`border-b-2 px-2.5 py-1.5 text-[11px] font-bold ${
                  activeTab === tabKey
                    ? 'border-[var(--co-accent)] text-[var(--co-accent)]'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {tabKey === 'history' ? (
                  <span className="inline-flex items-center gap-1">
                    <History className="h-3 w-3" aria-hidden="true" />
                    {label}
                  </span>
                ) : (
                  label
                )}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="flex-1 overflow-auto p-3.5 font-mono text-sm">
            {activeTab === 'output' ? (
              <pre className="whitespace-pre-wrap break-words text-slate-200">
                {currentJob
                  ? currentJob.stdout ||
                    (isRunning ? 'Running in isolated sandbox...' : '(no stdout output)')
                  : 'Press Run to execute your project inside an isolated sandbox.'}
              </pre>
            ) : null}

            {activeTab === 'stderr' ? (
              <div className="space-y-2">
                <pre className="whitespace-pre-wrap break-words text-red-300">
                  {currentJob?.stderr || '(no compiler or runtime errors)'}
                </pre>
                {currentJob?.stderr &&
                /(ERR_MODULE_NOT_FOUND|Cannot find package|ModuleNotFoundError|Cannot find module)/i.test(
                  currentJob.stderr
                ) ? (
                  <p className="border border-cyan-500/40 bg-cyan-950/30 p-2 font-sans text-cyan-200">
                    Tip: Installed npm/pip packages live inside your Workspace Terminal Firecracker
                    VM. Run your file from <strong>Terminal</strong> or click{' '}
                    <strong>Preview → Install &amp; Start Dev Server</strong>.
                  </p>
                ) : null}
              </div>
            ) : null}

            {activeTab === 'stdin' ? (
              <div className="flex h-full flex-col gap-1 font-sans">
                <label htmlFor="codeorbit-stdin" className="text-[11px] text-slate-400">
                  Standard input (max 64 KB; empty stdin immediately sends EOF to the program):
                </label>
                <textarea
                  id="codeorbit-stdin"
                  value={stdin}
                  onChange={(e) => setStdin(e.target.value)}
                  placeholder="Enter program stdin..."
                  className="flex-1 resize-none border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-2 font-mono text-xs text-slate-100"
                />
              </div>
            ) : null}

            {activeTab === 'history' ? (
              <div className="space-y-1 font-sans">
                {(historyQuery.data?.executions ?? []).length === 0 ? (
                  <p className="text-slate-400">No executions recorded for this project yet.</p>
                ) : (
                  (historyQuery.data?.executions ?? []).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCurrentJob(item);
                        setActiveTab(item.stderr && !item.stdout ? 'stderr' : 'output');
                      }}
                      className="flex w-full items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-1.5 text-left hover:border-[var(--co-accent)]"
                    >
                      <span className="truncate text-slate-200">
                        {item.entryFile} ({item.language})
                      </span>
                      <span className="flex items-center gap-2 text-[11px] text-slate-400">
                        <span
                          className={`px-1.5 py-0.5 font-bold uppercase ${verdictTone(item.verdict, item.status)}`}
                        >
                          {item.verdict ?? item.status}
                        </span>
                        <span>{item.metrics.runMs}ms</span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
