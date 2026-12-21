import type { FileRecord, SearchMatch } from '@codeorbit/shared';
import Editor from '@monaco-editor/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bot,
  Columns2,
  Command,
  Download,
  Eye,
  GitBranch,
  Save,
  TerminalSquare,
  WifiOff,
  X
} from 'lucide-react';
import { type ReactElement, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useParams } from 'react-router-dom';
import {
  type RootState,
  clearDirtyContent,
  closeTab,
  initWorkspaceProject,
  openTab,
  setActiveTab,
  setCommandPaletteOpen,
  setConflict,
  setDirtyContent,
  setExplorerWidth,
  setSaveStatus,
  setSplitTab
} from '../../app/store';
import { useActivityHeartbeat } from '../../hooks/useActivityHeartbeat';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  detectMonacoLanguage,
  hasVeryLongLine,
  setupMonacoEnvironment
} from '../../lib/monaco/setup';
import {
  clampExplorerWidth,
  createWorkspaceChannel,
  deleteOfflineEdit,
  listOfflineEditsForProject,
  putOfflineEdit,
  safeStorageGet,
  safeStorageSet
} from '../../lib/offlineBuffer';
import { ApiClientError } from '../../services/apiClient';
import {
  createProjectFile,
  deleteProjectFile,
  fetchFileRevisions,
  fetchProject,
  fetchProjectFiles,
  getProjectExportUrl,
  renameProjectFile,
  restoreProjectFile,
  searchProjectFiles,
  updateProjectFile
} from '../../services/workspaceApi';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { ErrorBoundary } from '../../shared-ui/ErrorBoundary';
import { WorkspaceLayout } from '../../shared-ui/Layouts';
import { Button, ErrorState } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';
import { AiAssistantPanel } from './AiAssistantPanel';
import { ConflictModal } from './ConflictModal';
import { ExecutionPanel } from './ExecutionPanel';
import { FileExplorer } from './FileExplorer';
import { GitHubSyncModal } from './GitHubSyncModal';
import { PreviewPanel } from './PreviewPanel';
import { TerminalPanel } from './TerminalPanel';

const monacoInit = setupMonacoEnvironment();

const LANGUAGE_LABELS: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  cpp: 'C++',
  c: 'C',
  html: 'HTML / Web',
  css: 'CSS',
  scss: 'SCSS',
  json: 'JSON',
  markdown: 'Markdown',
  yaml: 'YAML',
  xml: 'XML',
  shell: 'Shell',
  sql: 'SQL',
  plaintext: 'Plain Text'
};

function formatLanguageLabel(lang: string): string {
  return LANGUAGE_LABELS[lang.toLowerCase()] ?? lang;
}

export default function WorkspacePage(): ReactElement {
  const { projectId = '' } = useParams();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const isOnline = useOnlineStatus();

  const workspace = useSelector((state: RootState) => state.workspace);
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [commandFilter, setCommandFilter] = useState('');
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [siblingTabNotice, setSiblingTabNotice] = useState(false);
  const [runPanelCollapsed, setRunPanelCollapsed] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showGitHubModal, setShowGitHubModal] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [showTerminal, setShowTerminal] = useState(false);

  // Per-file serial save queue, live version/draft refs & debounce timers (Phase 2.4)
  const debounceTimersRef = useRef<Map<string, number>>(new Map());
  const inFlightSaveRef = useRef<Map<string, Promise<void>>>(new Map());
  const latestVersionRef = useRef<Map<string, number>>(new Map());
  const latestDraftRef = useRef<Map<string, string>>(new Map());
  const lastSavedContentRef = useRef<Map<string, string>>(new Map());
  const channelRef = useRef<ReturnType<typeof createWorkspaceChannel> | null>(null);

  const projectQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => fetchProject(projectId),
    enabled: projectId.length > 0
  });

  const filesQuery = useQuery({
    queryKey: ['project-files', projectId],
    queryFn: () => fetchProjectFiles(projectId),
    enabled: projectId.length > 0
  });

  // Active-tab coding heartbeat tracker (EC-043 / EC-141)
  useActivityHeartbeat({
    enabled: Boolean(projectId && projectQuery.data?.project),
    projectId: projectId || undefined,
    language: projectQuery.data?.project.language ?? 'javascript'
  });

  const files = useMemo(() => filesQuery.data?.files ?? [], [filesQuery.data?.files]);
  const filesById = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);

  // Keep live version ref synchronized with fetched server records (prevents stale-closure 409s while typing)
  useEffect(() => {
    for (const f of files) {
      const known = latestVersionRef.current.get(f.id) ?? 0;
      if (f.version >= known) {
        latestVersionRef.current.set(f.id, f.version);
        lastSavedContentRef.current.set(f.id, f.content);
      }
    }
  }, [files]);

  const activeFile: FileRecord | null = workspace.activeTabId
    ? (filesById.get(workspace.activeTabId) ?? null)
    : null;
  const splitFile: FileRecord | null = workspace.splitTabId
    ? (filesById.get(workspace.splitTabId) ?? null)
    : null;

  const revisionsQuery = useQuery({
    queryKey: ['file-revisions', projectId, workspace.activeTabId],
    queryFn: () => fetchFileRevisions(projectId, workspace.activeTabId ?? ''),
    enabled: Boolean(projectId && workspace.activeTabId)
  });

  // Viewport clamping & mobile detection (EC-086, EC-090)
  useEffect(() => {
    const applyClamp = () => {
      const w = window.innerWidth;
      setIsMobileViewport(w < 768);
      const savedWidth = Number(safeStorageGet('codeorbit:explorerWidth') ?? '260');
      dispatch(
        setExplorerWidth(clampExplorerWidth(Number.isFinite(savedWidth) ? savedWidth : 260, w))
      );
    };
    applyClamp();
    window.addEventListener('resize', applyClamp);
    return () => window.removeEventListener('resize', applyClamp);
  }, [dispatch]);

  // Restore saved tabs on load & validate files still exist (EC-002 / EC-009)
  const initializedProjectRef = useRef<string | null>(null);
  useEffect(() => {
    if (!projectId || filesQuery.isLoading || !filesQuery.data) return;
    if (initializedProjectRef.current === projectId) return;
    initializedProjectRef.current = projectId;

    const rawSaved = safeStorageGet(`codeorbit:tabs:${projectId}`);
    let restoredTabs: string[] = [];
    let restoredActive: string | null = null;
    if (rawSaved) {
      try {
        const parsed = JSON.parse(rawSaved) as { tabs?: string[]; active?: string | null };
        const validIds = new Set(files.map((f) => f.id));
        const rawTabs = parsed.tabs ?? [];
        restoredTabs = rawTabs.filter((id) => validIds.has(id));
        if (rawTabs.length > restoredTabs.length) {
          pushToast(
            'Some previously open tabs were removed because the files no longer exist.',
            'info'
          );
        }
        restoredActive = parsed.active && validIds.has(parsed.active) ? parsed.active : null;
      } catch {
        restoredTabs = [];
      }
    }
    if (restoredTabs.length === 0 && files[0]) {
      const preferredEntry =
        files.find((f) => /^(src\/)?(index|main)\.(js|ts|py|java|cpp|html)$/i.test(f.path)) ??
        files.find((f) => !f.path.toLowerCase().endsWith('.md')) ??
        files[0];
      restoredTabs = [preferredEntry.id];
      restoredActive = preferredEntry.id;
    }

    dispatch(initWorkspaceProject({ projectId, restoredTabs, activeTabId: restoredActive }));

    // Hydrate any pending offline edits from IndexedDB (EC-001)
    void listOfflineEditsForProject(projectId).then((pending) => {
      for (const entry of pending) {
        if (files.some((f) => f.id === entry.fileId)) {
          dispatch(setDirtyContent({ fileId: entry.fileId, content: entry.content }));
          dispatch(setSaveStatus({ fileId: entry.fileId, status: isOnline ? 'dirty' : 'offline' }));
        }
      }
    });
  }, [dispatch, files, filesQuery.data, filesQuery.isLoading, isOnline, projectId, pushToast]);

  // Persist open tab layout cleanly (EC-002 / EC-089)
  useEffect(() => {
    if (!projectId || workspace.activeProjectId !== projectId) return;
    safeStorageSet(
      `codeorbit:tabs:${projectId}`,
      JSON.stringify({ tabs: workspace.openTabIds, active: workspace.activeTabId })
    );
  }, [projectId, workspace.activeProjectId, workspace.activeTabId, workspace.openTabIds]);

  // BroadcastChannel multi-tab sync (EC-049)
  useEffect(() => {
    const channel = createWorkspaceChannel((msg) => {
      if (msg.projectId === projectId) {
        setSiblingTabNotice(true);
        void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      }
    });
    channelRef.current = channel;
    return () => channel.close();
  }, [projectId, queryClient]);

  // Warn before closing browser window with unsaved dirty buffers (EC-084)
  const hasDirtyFiles = Object.keys(workspace.dirtyByFileId).length > 0;
  useEffect(() => {
    if (!hasDirtyFiles) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasDirtyFiles]);

  // Command palette shortcut Ctrl+K (avoids browser Ctrl+W/T/N clashes — EC-085)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        dispatch(setCommandPaletteOpen(!workspace.commandPaletteOpen));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch, workspace.commandPaletteOpen]);

  // Serial per-file save pipeline (Phase 2.4): reads latest version & draft INSIDE the chain so typing never causes false 409s
  const flushSaveFile = useCallback(
    async (fileId: string, content: string, explicitBaseVersion?: number): Promise<void> => {
      if (!navigator.onLine) {
        const offlineVersion = explicitBaseVersion ?? latestVersionRef.current.get(fileId) ?? 1;
        await putOfflineEdit({
          fileId,
          projectId,
          content,
          baseVersion: offlineVersion,
          updatedAt: Date.now()
        });
        dispatch(setSaveStatus({ fileId, status: 'offline' }));
        return;
      }

      const previous = inFlightSaveRef.current.get(fileId) ?? Promise.resolve();
      const nextRun = previous
        .catch(() => {})
        .then(async () => {
          const contentToSend =
            explicitBaseVersion !== undefined
              ? content
              : (latestDraftRef.current.get(fileId) ?? content);
          const baseVersion = explicitBaseVersion ?? latestVersionRef.current.get(fileId) ?? 1;

          // Skip redundant PATCH if an earlier queued save already persisted this exact content
          if (
            explicitBaseVersion === undefined &&
            lastSavedContentRef.current.get(fileId) === contentToSend
          ) {
            if (latestDraftRef.current.get(fileId) === contentToSend) {
              latestDraftRef.current.delete(fileId);
              dispatch(clearDirtyContent(fileId));
            }
            return;
          }

          dispatch(setSaveStatus({ fileId, status: 'saving' }));
          try {
            const res = await updateProjectFile(projectId, fileId, {
              content: contentToSend,
              baseVersion
            });
            latestVersionRef.current.set(fileId, res.file.version);
            lastSavedContentRef.current.set(fileId, res.file.content);
            await deleteOfflineEdit(fileId);

            queryClient.setQueryData<{ files: FileRecord[] }>(
              ['project-files', projectId],
              (old) =>
                old ? { files: old.files.map((f) => (f.id === fileId ? res.file : f)) } : old
            );

            // Only clear dirty buffer if the user has not typed newer characters while this save was in flight
            const currentDraft = latestDraftRef.current.get(fileId);
            if (currentDraft === undefined || currentDraft === contentToSend) {
              latestDraftRef.current.delete(fileId);
              dispatch(clearDirtyContent(fileId));
            } else {
              dispatch(setSaveStatus({ fileId, status: 'dirty' }));
            }

            channelRef.current?.post({
              type: 'FILE_UPDATED',
              projectId,
              fileId,
              version: res.file.version
            });
            void queryClient.invalidateQueries({ queryKey: ['file-revisions', projectId, fileId] });
          } catch (err) {
            if (err instanceof ApiClientError && err.code === 'VERSION_CONFLICT') {
              const details = err.details as { serverFile?: FileRecord } | undefined;
              if (details?.serverFile) {
                latestVersionRef.current.set(fileId, details.serverFile.version);
                dispatch(
                  setConflict({
                    fileId,
                    localContent: contentToSend,
                    serverFile: details.serverFile
                  })
                );
                return;
              }
            }
            if (!navigator.onLine) {
              await putOfflineEdit({
                fileId,
                projectId,
                content: contentToSend,
                baseVersion,
                updatedAt: Date.now()
              });
              dispatch(setSaveStatus({ fileId, status: 'offline' }));
            } else {
              dispatch(setSaveStatus({ fileId, status: 'error' }));
              pushToast(
                err instanceof ApiClientError
                  ? err.message
                  : 'Save failed. Changes remain in buffer.',
                'error'
              );
            }
          }
        });

      inFlightSaveRef.current.set(fileId, nextRun);
      await nextRun;
    },
    [dispatch, projectId, pushToast, queryClient]
  );

  // Replay queued IndexedDB offline edits serially on reconnect (EC-001)
  useEffect(() => {
    if (!isOnline || !projectId) return;
    void listOfflineEditsForProject(projectId).then(async (entries) => {
      for (const entry of entries) {
        await flushSaveFile(entry.fileId, entry.content, entry.baseVersion);
      }
    });
  }, [flushSaveFile, isOnline, projectId]);

  const handleEditorChange = (fileId: string, nextValue: string) => {
    latestDraftRef.current.set(fileId, nextValue);
    dispatch(setDirtyContent({ fileId, content: nextValue }));
    const existingTimer = debounceTimersRef.current.get(fileId);
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    const timer = window.setTimeout(() => {
      debounceTimersRef.current.delete(fileId);
      void flushSaveFile(fileId, nextValue);
    }, 1200);
    debounceTimersRef.current.set(fileId, timer);
  };

  const createFileMutation = useMutation({
    mutationFn: (path: string) => createProjectFile(projectId, { path, content: '' }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      dispatch(openTab(res.file.id));
      channelRef.current?.post({ type: 'FILE_CREATED', projectId, fileId: res.file.id });
      pushToast(`Created ${res.file.path}.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not create file.', 'error');
    }
  });

  const renameFileMutation = useMutation({
    mutationFn: ({ fileId, newPath }: { fileId: string; newPath: string }) =>
      renameProjectFile(projectId, fileId, newPath),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      pushToast(`Renamed to ${res.file.path}.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Rename failed.', 'error');
    }
  });

  const deleteFileMutation = useMutation({
    mutationFn: (fileId: string) => deleteProjectFile(projectId, fileId),
    onSuccess: (_res, fileId) => {
      dispatch(closeTab(fileId));
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      channelRef.current?.post({ type: 'FILE_DELETED', projectId, fileId });
      pushToast('File deleted (recoverable via Restore).', 'info');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Delete failed.', 'error');
    }
  });

  const restoreRevisionMutation = useMutation({
    mutationFn: ({ fileId, revisionId }: { fileId: string; revisionId: string }) =>
      restoreProjectFile(projectId, fileId, revisionId),
    onSuccess: (res) => {
      latestVersionRef.current.set(res.file.id, res.file.version);
      lastSavedContentRef.current.set(res.file.id, res.file.content);
      latestDraftRef.current.delete(res.file.id);
      dispatch(clearDirtyContent(res.file.id));
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      void queryClient.invalidateQueries({ queryKey: ['file-revisions', projectId, res.file.id] });
      pushToast(`Restored ${res.file.path} to v${res.file.version}.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Restore failed.', 'error');
    }
  });

  const handleCloseTab = (fileId: string) => {
    if (fileId in workspace.dirtyByFileId) {
      const ok = window.confirm('This tab has unsaved changes. Close without saving?');
      if (!ok) return;
    }
    dispatch(closeTab(fileId));
  };

  const handleSearch = async (q: string, isRegex: boolean) => {
    try {
      const res = await searchProjectFiles(projectId, q, isRegex);
      setSearchMatches(res.matches);
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Search failed.', 'error');
    }
  };

  if (projectQuery.isLoading || filesQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <DelayedSkeleton lines={8} />
      </div>
    );
  }

  if (projectQuery.isError || !projectQuery.data) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <ErrorState
          title="Could not open project"
          message={
            projectQuery.error instanceof ApiClientError
              ? projectQuery.error.message
              : 'Project not found or unavailable.'
          }
          onRetry={() => void projectQuery.refetch()}
        />
        <Link to="/dashboard" className="mt-4 inline-block text-sm text-sky-400 hover:underline">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const project = projectQuery.data.project;
  const activeStatus = activeFile
    ? (workspace.saveStatusByFileId[activeFile.id] ?? 'saved')
    : 'saved';
  const activeContent = activeFile
    ? (workspace.dirtyByFileId[activeFile.id] ?? activeFile.content)
    : '';
  const activeIsMinified = activeFile ? hasVeryLongLine(activeContent) : false;

  const statusBadgeText: Record<string, string> = {
    saved: 'Saved',
    dirty: 'Unsaved',
    saving: 'Saving...',
    offline: 'Offline: saved locally',
    conflict: 'Conflict — review',
    error: 'Save error'
  };

  return (
    <WorkspaceLayout>
      <div className="flex h-full flex-col">
        {/* Top IDE Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2 text-xs">
          <div className="flex items-center gap-3">
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dashboard</span>
            </Link>
            <span className="font-semibold text-white">{project.name}</span>
            <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-sky-300">
              {formatLanguageLabel(
                activeFile ? detectMonacoLanguage(activeFile.path) : project.language
              )}
            </span>
            <span
              role="status"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                activeStatus === 'offline' || !isOnline
                  ? 'bg-amber-950 text-amber-300'
                  : activeStatus === 'conflict' || activeStatus === 'error'
                    ? 'bg-red-950 text-red-300'
                    : activeStatus === 'saving' || activeStatus === 'dirty'
                      ? 'bg-sky-950 text-sky-300'
                      : 'bg-emerald-950 text-emerald-300'
              }`}
            >
              {!isOnline ? 'Offline: changes saved locally' : statusBadgeText[activeStatus]}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeFile ? (
              <Button
                variant="ghost"
                className="px-2 py-1 text-xs"
                onClick={() => void flushSaveFile(activeFile.id, activeContent)}
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save</span>
              </Button>
            ) : null}
            {!isMobileViewport && activeFile ? (
              <Button
                variant="ghost"
                className="px-2 py-1 text-xs"
                onClick={() => dispatch(setSplitTab(workspace.splitTabId ? null : activeFile.id))}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{workspace.splitTabId ? 'Close Split' : 'Split'}</span>
              </Button>
            ) : null}
            <Button
              variant="ghost"
              className="px-2 py-1 text-xs"
              onClick={() => setShowPreview((p) => !p)}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Preview</span>
            </Button>
            <Button
              variant="ghost"
              className="px-2 py-1 text-xs"
              onClick={() => setShowGitHubModal(true)}
            >
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              <span>GitHub</span>
            </Button>
            <Button
              variant="ghost"
              className="px-2 py-1 text-xs"
              onClick={() => setShowAiPanel((p) => !p)}
            >
              <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI</span>
            </Button>
            {!isMobileViewport ? (
              <Button
                variant="ghost"
                className="px-2 py-1 text-xs"
                onClick={() => setShowTerminal((p) => !p)}
              >
                <TerminalSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Terminal</span>
              </Button>
            ) : null}
            <Button
              variant="ghost"
              className="px-2 py-1 text-xs"
              onClick={() => dispatch(setCommandPaletteOpen(true))}
            >
              <Command className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ctrl+K</span>
            </Button>
            <a
              href={getProjectExportUrl(project.id)}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>ZIP</span>
            </a>
          </div>
        </header>

        {/* Resilience Banners (Offline, Multi-Tab, Worker Fallback, Minified File, Tab Cap) */}
        {!isOnline ? (
          <div className="flex items-center gap-2 bg-amber-950/70 px-4 py-1.5 text-xs text-amber-200">
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              You are offline. Edits are safely buffered in IndexedDB and will replay on reconnect.
            </span>
          </div>
        ) : null}
        {siblingTabNotice ? (
          <div className="flex items-center justify-between bg-sky-950/70 px-4 py-1.5 text-xs text-sky-200">
            <span>This project was updated in another browser tab.</span>
            <button type="button" className="underline" onClick={() => setSiblingTabNotice(false)}>
              Dismiss
            </button>
          </div>
        ) : null}
        {monacoInit.workerFallback ? (
          <div className="bg-amber-950/60 px-4 py-1 text-xs text-amber-200">
            Editor web worker fell back to main thread. Editing remains fully available.
          </div>
        ) : null}
        {workspace.tabCapWarning ? (
          <div className="bg-amber-950/60 px-4 py-1 text-xs text-amber-200">
            Open tab limit (20) reached. Close an open tab to open another file.
          </div>
        ) : null}

        {/* Main Split Body: Explorer + Editor */}
        <div className="flex flex-1 overflow-hidden">
          <div
            style={{ width: isMobileViewport ? '100%' : `${workspace.explorerWidth}px` }}
            className={isMobileViewport && activeFile ? 'hidden' : 'h-full shrink-0'}
          >
            <ErrorBoundary label="File Explorer">
              <FileExplorer
                files={files}
                activeFileId={workspace.activeTabId}
                dirtyMap={workspace.dirtyByFileId}
                revisions={revisionsQuery.data?.revisions ?? []}
                searchMatches={searchMatches}
                onSelectFile={(id) => dispatch(openTab(id))}
                onCreateFile={(p) => createFileMutation.mutate(p)}
                onRenameFile={(id, p) => renameFileMutation.mutate({ fileId: id, newPath: p })}
                onDeleteFile={(id) => deleteFileMutation.mutate(id)}
                onRestoreRevision={(fileId, revisionId) =>
                  restoreRevisionMutation.mutate({ fileId, revisionId })
                }
                onSearch={(q, regex) => void handleSearch(q, regex)}
              />
            </ErrorBoundary>
          </div>

          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Open Tabs Bar */}
            <div
              role="tablist"
              aria-label="Open files"
              className="flex items-center overflow-x-auto border-b border-slate-800 bg-slate-900/90 text-xs"
            >
              {workspace.openTabIds.map((tabId) => {
                const file = filesById.get(tabId);
                if (!file) return null;
                const selected = tabId === workspace.activeTabId;
                const isDirty = tabId in workspace.dirtyByFileId;

                return (
                  <div
                    key={tabId}
                    role="tab"
                    aria-selected={selected}
                    className={`flex items-center gap-2 border-r border-slate-800 px-3 py-2 ${
                      selected ? 'bg-[#1e1e1e] text-white' : 'text-slate-400 hover:bg-slate-800/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => dispatch(setActiveTab(tabId))}
                      className="max-w-[160px] truncate"
                    >
                      {file.path}
                    </button>
                    {isDirty ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="Unsaved" />
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Close ${file.path}`}
                      onClick={() => handleCloseTab(tabId)}
                      className="text-slate-500 hover:text-white"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>

            {activeIsMinified ? (
              <div className="bg-amber-950/60 px-4 py-1 text-xs text-amber-200">
                Very long single line detected (minified file). Minimap and word-wrap optimizations
                applied (EC-073).
              </div>
            ) : null}

            {/* Monaco Editor Area */}
            <ErrorBoundary label="Monaco Editor">
              <div className="flex flex-1 overflow-hidden">
                {activeFile ? (
                  <div className="h-full min-w-0 flex-1">
                    <Editor
                      height="100%"
                      theme="vs-dark"
                      path={activeFile.path}
                      language={detectMonacoLanguage(activeFile.path)}
                      value={activeContent}
                      onChange={(val) => handleEditorChange(activeFile.id, val ?? '')}
                      options={{
                        fontSize: 14,
                        minimap: { enabled: !activeIsMinified },
                        wordWrap: activeIsMinified ? 'off' : 'on',
                        automaticLayout: true,
                        tabSize: 2,
                        scrollBeyondLastLine: false
                      }}
                    />
                  </div>
                ) : (
                  <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
                    Select or create a file from the explorer to start coding.
                  </div>
                )}

                {!isMobileViewport && splitFile ? (
                  <div className="h-full min-w-0 flex-1 border-l border-slate-800">
                    <Editor
                      height="100%"
                      theme="vs-dark"
                      path={`split://${splitFile.path}`}
                      language={detectMonacoLanguage(splitFile.path)}
                      value={workspace.dirtyByFileId[splitFile.id] ?? splitFile.content}
                      options={{
                        readOnly: true,
                        fontSize: 14,
                        minimap: { enabled: false },
                        automaticLayout: true
                      }}
                    />
                  </div>
                ) : null}
              </div>
            </ErrorBoundary>

            {/* Phase 3.4 Isolated Code Execution Panel */}
            <ErrorBoundary label="Execution Panel">
              <ExecutionPanel
                projectId={project.id}
                projectLanguage={project.language}
                files={files}
                activeFilePath={activeFile?.path ?? null}
                collapsed={runPanelCollapsed}
                onToggleCollapse={() => setRunPanelCollapsed((prev) => !prev)}
                onBeforeRun={async () => {
                  if (activeFile && activeFile.id in workspace.dirtyByFileId) {
                    await flushSaveFile(
                      activeFile.id,
                      workspace.dirtyByFileId[activeFile.id] ?? ''
                    );
                  }
                }}
              />
            </ErrorBoundary>

            {!isMobileViewport && showTerminal ? (
              <ErrorBoundary label="Workspace Terminal">
                <TerminalPanel
                  projectId={project.id}
                  files={files}
                  onClose={() => setShowTerminal(false)}
                />
              </ErrorBoundary>
            ) : null}
          </div>

          {!isMobileViewport && showPreview ? (
            <ErrorBoundary label="Live Preview">
              <PreviewPanel projectId={project.id} onClose={() => setShowPreview(false)} />
            </ErrorBoundary>
          ) : null}

          {!isMobileViewport && showAiPanel ? (
            <ErrorBoundary label="AI Assistant">
              <AiAssistantPanel
                projectId={project.id}
                activeFile={
                  activeFile
                    ? { path: activeFile.path, content: activeContent, version: activeFile.version }
                    : null
                }
                onClose={() => setShowAiPanel(false)}
              />
            </ErrorBoundary>
          ) : null}
        </div>

        {showGitHubModal ? (
          <GitHubSyncModal projectId={project.id} onClose={() => setShowGitHubModal(false)} />
        ) : null}

        {/* 3-Way Version Conflict Modal (EC-003) */}
        {workspace.conflict ? (
          <ConflictModal
            conflict={workspace.conflict}
            onKeepMine={() => {
              const c = workspace.conflict;
              if (!c) return;
              dispatch(setConflict(null));
              void flushSaveFile(c.fileId, c.localContent, c.serverFile.version);
            }}
            onTakeTheirs={() => {
              const c = workspace.conflict;
              if (!c) return;
              latestVersionRef.current.set(c.fileId, c.serverFile.version);
              lastSavedContentRef.current.set(c.fileId, c.serverFile.content);
              latestDraftRef.current.delete(c.fileId);
              void deleteOfflineEdit(c.fileId);
              dispatch(clearDirtyContent(c.fileId));
              dispatch(setConflict(null));
              queryClient.setQueryData<{ files: FileRecord[] }>(
                ['project-files', projectId],
                (old) =>
                  old
                    ? { files: old.files.map((f) => (f.id === c.fileId ? c.serverFile : f)) }
                    : old
              );
              pushToast('Loaded latest server copy.', 'info');
            }}
            onDismiss={() => dispatch(setConflict(null))}
          />
        ) : null}

        {/* Command Palette (Ctrl+K) */}
        {workspace.commandPaletteOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-24"
            onClick={() => dispatch(setCommandPaletteOpen(false))}
          >
            <div
              className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                autoFocus
                placeholder="Jump to file..."
                value={commandFilter}
                onChange={(e) => setCommandFilter(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-xs">
                {files
                  .filter((f) => f.path.toLowerCase().includes(commandFilter.toLowerCase()))
                  .map((f) => (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => {
                          dispatch(openTab(f.id));
                          dispatch(setCommandPaletteOpen(false));
                          setCommandFilter('');
                        }}
                        className="w-full rounded px-3 py-2 text-left text-slate-200 hover:bg-sky-500/20"
                      >
                        {f.path}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          </div>
        ) : null}
      </div>
    </WorkspaceLayout>
  );
}
