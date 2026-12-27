import type { FileRecord, SearchMatch, TerminalSessionDto } from '@codeorbit/shared';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  ChevronRight,
  Columns2,
  Command,
  Cpu,
  Download,
  Eye,
  Files,
  GitBranch,
  History,
  Package,
  Palette,
  PanelLeft,
  Puzzle,
  Save,
  Search,
  Sparkles,
  TerminalSquare,
  WifiOff,
  WrapText,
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
  type ActiveExtensionCommand,
  type ActiveExtensionSnippet,
  matchesKeybindingEvent,
  resolveActiveExtensionState,
  useActiveExtensionTheme
} from '../../lib/extensionRuntime';
import {
  detectMonacoLanguage,
  hasVeryLongLine,
  insertTextAtEditorCursor,
  registerExtensionMonacoThemes,
  setupMonacoEnvironment,
  syncMonacoExtensionSnippets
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
import { useTheme } from '../../lib/theme';
import { ApiClientError } from '../../services/apiClient';
import {
  fetchExtensionsCatalog,
  fetchTerminalSessions,
  pushTerminalFiles
} from '../../services/phase7Api';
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
import { LanguageBadge } from '../../shared-ui/LanguageBadge';
import { WorkspaceLayout } from '../../shared-ui/Layouts';
import { Button, ErrorState } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';
import { AiAssistantPanel } from './AiAssistantPanel';
import { ConflictModal } from './ConflictModal';
import { ExecutionPanel } from './ExecutionPanel';
import { type ExplorerTab, FileExplorer } from './FileExplorer';
import { GitHubSyncModal } from './GitHubSyncModal';
import { PackagesPanel } from './PackagesPanel';
import { PreviewPanel } from './PreviewPanel';
import { TerminalPanel } from './TerminalPanel';
import { WorkspaceDocsPanel } from './WorkspaceDocsPanel';
import { WorkspaceExtensionsPanel } from './WorkspaceExtensionsPanel';

const monacoInit = setupMonacoEnvironment();

type SidebarMode = ExplorerTab | 'packages' | 'docs' | 'extensions';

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

function inferDefaultPort(template: string): number | undefined {
  if (
    template === 'react-vite' ||
    template === 'react-ts' ||
    template === 'vue-vite' ||
    template === 'svelte-vite' ||
    template === 'mern-starter'
  ) {
    return 5173;
  }
  if (template === 'nextjs-starter' || template === 'express-api' || template === 'node-ts-api') {
    return 3000;
  }
  if (template === 'python-fastapi' || template === 'python-flask') {
    return 8000;
  }
  return undefined;
}

export default function WorkspacePage(): ReactElement {
  const { projectId = '' } = useParams();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const isOnline = useOnlineStatus();
  const { themeId, theme, monacoTheme, setTheme, themes } = useTheme();

  const workspace = useSelector((state: RootState) => state.workspace);
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [commandFilter, setCommandFilter] = useState('');
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [isCompactDesktop, setIsCompactDesktop] = useState<boolean>(
    typeof window !== 'undefined' ? window.innerWidth < 1280 : false
  );
  const [siblingTabNotice, setSiblingTabNotice] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>('files');
  const [runPanelCollapsed, setRunPanelCollapsed] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [showPreview, setShowPreview] = useState(false);
  const [showGitHubModal, setShowGitHubModal] = useState(false);
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [showTerminal, setShowTerminal] = useState(false);
  const [activeTerminalSession, setActiveTerminalSession] = useState<TerminalSessionDto | null>(
    null
  );
  const [wordWrap, setWordWrap] = useState(true);
  const [fontSize, setFontSize] = useState(15);
  const [cursorPos, setCursorPos] = useState<{ line: number; col: number }>({ line: 1, col: 1 });

  // Editor instance ref for Format Document & cursor tracking
  const monacoEditorRef = useRef<Parameters<OnMount>[0] | null>(null);
  const activeTerminalRef = useRef<TerminalSessionDto | null>(null);
  activeTerminalRef.current = activeTerminalSession;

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

  // Discover any already-running Firecracker terminal session for this project
  const terminalSessionsQuery = useQuery({
    queryKey: ['terminal-sessions'],
    queryFn: fetchTerminalSessions,
    enabled: projectId.length > 0,
    staleTime: 30_000
  });

  // Load user's installed declarative extensions for live Monaco snippets, themes, commands & keybindings
  const extensionsQuery = useQuery({
    queryKey: ['extensions-catalog'],
    queryFn: fetchExtensionsCatalog,
    staleTime: 30_000
  });

  const extensionsCatalog = useMemo(
    () => extensionsQuery.data?.extensions ?? [],
    [extensionsQuery.data?.extensions]
  );
  const extRuntime = useMemo(
    () => resolveActiveExtensionState(extensionsCatalog),
    [extensionsCatalog]
  );
  const { activeExtTheme, selectExtTheme } = useActiveExtensionTheme(
    extRuntime.themes,
    extensionsQuery.isSuccess
  );
  const effectiveMonacoTheme = activeExtTheme ? activeExtTheme.monacoThemeId : monacoTheme;
  const effectiveTabSize = extRuntime.settings.tabSize ?? 2;

  // Register extension Monaco themes & live autocomplete snippets (strictly disposing old providers on change)
  useEffect(() => {
    registerExtensionMonacoThemes(extRuntime.themes);
  }, [extRuntime.themes]);

  useEffect(() => {
    const dispose = syncMonacoExtensionSnippets(extRuntime.snippets);
    return () => dispose();
  }, [extRuntime.snippets]);

  const handleInsertExtensionSnippet = useCallback(
    (snippet: ActiveExtensionSnippet) => {
      const ok = insertTextAtEditorCursor(monacoEditorRef.current, snippet.body);
      if (ok) {
        pushToast(`Inserted snippet "${snippet.prefix}".`, 'success');
      } else {
        pushToast('Open a file in the editor first to insert snippets.', 'info');
      }
    },
    [pushToast]
  );

  const handleRunExtensionCommand = useCallback(
    (cmd: ActiveExtensionCommand) => {
      if (cmd.insertText) {
        const ok = insertTextAtEditorCursor(monacoEditorRef.current, cmd.insertText);
        if (ok) {
          pushToast(`Ran "${cmd.title}".`, 'success');
          return;
        }
      }
      pushToast(`Extension command "${cmd.title}" requires an active editor cursor.`, 'info');
    },
    [pushToast]
  );

  // Reset project-scoped terminal handle & apply smart layout when switching projects
  const layoutInitializedForRef = useRef<string | null>(null);
  useEffect(() => {
    setActiveTerminalSession(null);
  }, [projectId]);

  useEffect(() => {
    const project = projectQuery.data?.project;
    if (!project || layoutInitializedForRef.current === project.id) return;
    layoutInitializedForRef.current = project.id;
    const isFramework = inferDefaultPort(project.template) !== undefined;
    if (isFramework && !isMobileViewport) {
      setRunPanelCollapsed(true);
      setShowPreview(true);
    }
  }, [isMobileViewport, projectQuery.data?.project]);

  useEffect(() => {
    if (activeTerminalSession || !terminalSessionsQuery.data) return;
    const match = terminalSessionsQuery.data.sessions.find((s) => s.projectId === projectId);
    if (match) {
      setActiveTerminalSession(match);
    }
  }, [activeTerminalSession, projectId, terminalSessionsQuery.data]);

  // Active-tab coding heartbeat tracker (EC-043 / EC-141)
  useActivityHeartbeat({
    enabled: Boolean(projectId && projectQuery.data?.project),
    projectId: projectId || undefined,
    language: projectQuery.data?.project.language ?? 'javascript'
  });

  const files = useMemo(() => filesQuery.data?.files ?? [], [filesQuery.data?.files]);
  const filesById = useMemo(() => new Map(files.map((f) => [f.id, f])), [files]);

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

  // Viewport clamping & mobile/tablet detection (EC-086, EC-090)
  useEffect(() => {
    const applyClamp = () => {
      const w = window.innerWidth;
      setIsMobileViewport(w < 768);
      setIsCompactDesktop(w < 1280);
      const savedWidth = Number(safeStorageGet('codeorbit:explorerWidth') ?? '250');
      dispatch(
        setExplorerWidth(clampExplorerWidth(Number.isFinite(savedWidth) ? savedWidth : 250, w))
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
        files.find((f) =>
          /^(src\/|app\/)?(App|page|server|index|main)\.(tsx|jsx|ts|js|py|java|cpp|vue|svelte|html)$/i.test(
            f.path
          )
        ) ??
        files.find((f) => !f.path.toLowerCase().endsWith('.md')) ??
        files[0];
      restoredTabs = [preferredEntry.id];
      restoredActive = preferredEntry.id;
    }

    dispatch(initWorkspaceProject({ projectId, restoredTabs, activeTabId: restoredActive }));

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

  // Serial per-file save pipeline + live hot-reload push to active Firecracker VM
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

            const currentDraft = latestDraftRef.current.get(fileId);
            if (currentDraft === undefined || currentDraft === contentToSend) {
              latestDraftRef.current.delete(fileId);
              dispatch(clearDirtyContent(fileId));
            } else {
              dispatch(setSaveStatus({ fileId, status: 'dirty' }));
            }

            // Live HMR hot-reload: push updated file straight into active Firecracker VM
            const liveTerm = activeTerminalRef.current;
            if (liveTerm && liveTerm.sandboxMode === 'firecracker') {
              void pushTerminalFiles(liveTerm.sessionId, {
                files: [{ path: res.file.path, content: res.file.content }]
              }).catch(() => undefined);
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

  const handleFormatDocument = useCallback(() => {
    const ed = monacoEditorRef.current;
    if (!ed) return;
    const action = ed.getAction('editor.action.formatDocument');
    if (action) {
      void action.run();
      pushToast('Formatted active document.', 'info');
    } else {
      pushToast('Formatter is not available for this file type.', 'info');
    }
  }, [pushToast]);

  // VS Code Keyboard Shortcuts: Ctrl+S, Ctrl+K / Ctrl+P, Ctrl+`, Ctrl+B + safe extension keybindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod) {
        const key = e.key.toLowerCase();
        if (key === 'k' || key === 'p') {
          e.preventDefault();
          dispatch(setCommandPaletteOpen(!workspace.commandPaletteOpen));
          return;
        } else if (key === 's') {
          e.preventDefault();
          if (activeFile) {
            const content = workspace.dirtyByFileId[activeFile.id] ?? activeFile.content;
            void flushSaveFile(activeFile.id, content);
          }
          return;
        } else if (key === 'b') {
          e.preventDefault();
          setSidebarOpen((v) => !v);
          return;
        } else if (e.key === '`') {
          e.preventDefault();
          setShowTerminal((v) => !v);
          return;
        }
      }

      // Check safe non-reserved extension keybindings
      for (const kb of extRuntime.keybindings) {
        if (matchesKeybindingEvent(kb.normalizedKey, e)) {
          const matchedCmd = extRuntime.commands.find((c) => c.id === kb.commandId);
          if (matchedCmd) {
            e.preventDefault();
            handleRunExtensionCommand(matchedCmd);
            return;
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeFile,
    dispatch,
    extRuntime.commands,
    extRuntime.keybindings,
    flushSaveFile,
    handleRunExtensionCommand,
    workspace.commandPaletteOpen,
    workspace.dirtyByFileId
  ]);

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

  const handleEditorMount: OnMount = (editor) => {
    monacoEditorRef.current = editor;
    editor.onDidChangeCursorPosition((ev) => {
      setCursorPos({ line: ev.position.lineNumber, col: ev.position.column });
    });
  };

  const createFileMutation = useMutation({
    mutationFn: (path: string) => createProjectFile(projectId, { path, content: '' }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['project-files', projectId] });
      dispatch(openTab(res.file.id));
      const liveTerm = activeTerminalRef.current;
      if (liveTerm && liveTerm.sandboxMode === 'firecracker') {
        void pushTerminalFiles(liveTerm.sessionId, {
          files: [{ path: res.file.path, content: res.file.content }]
        }).catch(() => undefined);
      }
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

  const openActivitySidebar = (mode: SidebarMode) => {
    if (sidebarOpen && sidebarMode === mode) {
      setSidebarOpen(false);
    } else {
      setSidebarMode(mode);
      setSidebarOpen(true);
      if (isMobileViewport) {
        setShowPreview(false);
        setShowAiPanel(false);
        setShowTerminal(false);
      }
    }
  };

  const togglePreviewPanel = () => {
    setShowPreview((prev) => {
      const next = !prev;
      if (next) {
        if (isCompactDesktop) setShowAiPanel(false);
        if (isMobileViewport) {
          setSidebarOpen(false);
          setShowTerminal(false);
        }
      }
      return next;
    });
  };

  const toggleAiPanel = () => {
    setShowAiPanel((prev) => {
      const next = !prev;
      if (next) {
        if (isCompactDesktop) setShowPreview(false);
        if (isMobileViewport) {
          setSidebarOpen(false);
          setShowTerminal(false);
        }
      }
      return next;
    });
  };

  const toggleTerminalPanel = () => {
    setShowTerminal((prev) => {
      const next = !prev;
      if (next && isMobileViewport) {
        setSidebarOpen(false);
        setShowPreview(false);
        setShowAiPanel(false);
      }
      return next;
    });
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
  const activeLang = activeFile ? detectMonacoLanguage(activeFile.path) : project.language;

  const statusBadgeText: Record<string, string> = {
    saved: 'Saved',
    dirty: 'Unsaved',
    saving: 'Saving...',
    offline: 'Offline: saved locally',
    conflict: 'Conflict — review',
    error: 'Save error'
  };

  const paletteCommands: Array<{ id: string; label: string; shortcut?: string; run: () => void }> =
    [
      {
        id: 'format',
        label: 'Format Document',
        run: handleFormatDocument
      },
      {
        id: 'terminal',
        label: showTerminal ? 'Hide Terminal' : 'Show Live Terminal',
        shortcut: 'Ctrl+`',
        run: () => setShowTerminal((v) => !v)
      },
      {
        id: 'sidebar',
        label: sidebarOpen ? 'Hide Sidebar' : 'Show Sidebar',
        shortcut: 'Ctrl+B',
        run: () => setSidebarOpen((v) => !v)
      },
      {
        id: 'packages',
        label: 'Open Packages Manager (npm / pnpm / pip)',
        run: () => {
          setSidebarMode('packages');
          setSidebarOpen(true);
        }
      },
      {
        id: 'docs',
        label: 'Open Official Documentation Sidebar',
        run: () => {
          setSidebarMode('docs');
          setSidebarOpen(true);
        }
      },
      {
        id: 'extensions',
        label: `Open Extensions Sidebar (${extRuntime.activeExtensions.length} active)`,
        run: () => {
          setSidebarMode('extensions');
          setSidebarOpen(true);
        }
      },
      ...extRuntime.commands.map((cmd) => ({
        id: `ext-cmd-${cmd.id}`,
        label: `Extension: ${cmd.title} (${cmd.extensionName})`,
        run: () => handleRunExtensionCommand(cmd)
      })),
      ...extRuntime.snippets.map((snip) => ({
        id: `ext-snip-${snip.id}`,
        label: `Insert Snippet: ${snip.prefix} [${snip.language}] — ${snip.description}`,
        run: () => handleInsertExtensionSnippet(snip)
      })),
      ...themes.map((t) => ({
        id: `theme-${t.id}`,
        label: `Color Theme: ${t.name}${t.id === themeId && !activeExtTheme ? ' (Active)' : ''}`,
        run: () => {
          selectExtTheme(null);
          setTheme(t.id);
          pushToast(`Switched theme to ${t.name}.`, 'info');
        }
      })),
      {
        id: 'preview',
        label: showPreview ? 'Close Live Preview' : 'Open Live Preview',
        run: () => setShowPreview((v) => !v)
      },
      {
        id: 'split',
        label: workspace.splitTabId ? 'Close Split Editor' : 'Split Editor Right',
        run: () => {
          if (activeFile) dispatch(setSplitTab(workspace.splitTabId ? null : activeFile.id));
        }
      },
      {
        id: 'wrap',
        label: `Toggle Word Wrap (currently ${wordWrap ? 'On' : 'Off'})`,
        run: () => setWordWrap((v) => !v)
      },
      {
        id: 'github',
        label: 'GitHub: Connect, Import & Push',
        run: () => setShowGitHubModal(true)
      },
      {
        id: 'ai',
        label: showAiPanel ? 'Close AI Assistant' : 'Open AI Assistant',
        run: () => setShowAiPanel((v) => !v)
      }
    ];

  const isCommandMode = commandFilter.trim().startsWith('>');
  const cleanCommandNeedle = commandFilter.trim().replace(/^>\s*/, '').toLowerCase();

  return (
    <WorkspaceLayout>
      <div className="flex h-full flex-col">
        {/* Top IDE Bar */}
        <header className="flex flex-col gap-1.5 border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-2.5 py-2 font-mono text-xs md:flex-row md:flex-wrap md:items-center md:justify-between md:gap-2 md:px-3.5">
          <div className="flex min-w-0 items-center justify-between gap-2 md:justify-start md:gap-2.5">
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
              <Link
                to="/dashboard"
                aria-label="Back to Dashboard"
                className="inline-flex shrink-0 items-center gap-1.5 border border-transparent px-2 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-200 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-[var(--co-accent)] sm:px-2.5"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Dashboard</span>
              </Link>
              <button
                type="button"
                aria-label="Toggle sidebar"
                title="Toggle Sidebar (Ctrl+B)"
                onClick={() =>
                  sidebarOpen ? setSidebarOpen(false) : openActivitySidebar(sidebarMode)
                }
                className="shrink-0 border border-transparent p-1.5 text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white"
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="max-w-[130px] truncate text-xs font-bold uppercase tracking-wide text-white sm:max-w-[200px] sm:text-sm md:max-w-none">
                {project.name}
              </span>
              <span className="hidden sm:inline-flex">
                <LanguageBadge
                  language={activeLang}
                  customLabel={formatLanguageLabel(activeLang)}
                />
              </span>
            </div>
            <span
              role="status"
              className={`shrink-0 border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider sm:px-2.5 sm:text-xs ${
                activeStatus === 'offline' || !isOnline
                  ? 'border-amber-500/60 bg-amber-950/60 text-amber-300'
                  : activeStatus === 'conflict' || activeStatus === 'error'
                    ? 'border-rose-500/60 bg-rose-950/60 text-rose-300'
                    : activeStatus === 'saving' || activeStatus === 'dirty'
                      ? 'border-cyan-500/60 bg-cyan-950/60 text-cyan-300'
                      : 'border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 text-[var(--co-accent)]'
              }`}
            >
              {!isOnline ? 'Offline: saved locally' : statusBadgeText[activeStatus]}
            </span>
          </div>

          <div className="co-no-scrollbar flex items-center gap-1 overflow-x-auto md:flex-wrap md:gap-1.5 md:overflow-visible">
            {activeFile ? (
              <>
                <Button
                  variant="ghost"
                  className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
                  onClick={() => void flushSaveFile(activeFile.id, activeContent)}
                  title="Save (Ctrl+S)"
                >
                  <Save className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
                  <span>Save</span>
                </Button>
                <Button
                  variant="ghost"
                  className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
                  onClick={handleFormatDocument}
                  title="Format Document"
                >
                  <Sparkles className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
                  <span>Format</span>
                </Button>
              </>
            ) : null}
            {!isMobileViewport && activeFile ? (
              <Button
                variant="ghost"
                className="shrink-0 px-2.5 py-1.5 text-xs"
                onClick={() => dispatch(setSplitTab(workspace.splitTabId ? null : activeFile.id))}
              >
                <Columns2 className="h-4 w-4" aria-hidden="true" />
                <span>{workspace.splitTabId ? 'Close Split' : 'Split'}</span>
              </Button>
            ) : null}
            <Button
              variant={sidebarOpen && sidebarMode === 'docs' ? 'secondary' : 'ghost'}
              className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
              onClick={() => openActivitySidebar('docs')}
              title="Open Official Documentation for this stack"
            >
              <BookOpen
                className="h-3.5 w-3.5 text-[var(--co-accent)] md:h-4 md:w-4"
                aria-hidden="true"
              />
              <span>Docs</span>
            </Button>
            <Button
              variant={showPreview ? 'secondary' : 'ghost'}
              className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
              onClick={togglePreviewPanel}
            >
              <Eye className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
              <span>Preview</span>
            </Button>
            <Button
              variant="ghost"
              className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
              onClick={() => setShowGitHubModal(true)}
            >
              <GitBranch className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
              <span>GitHub</span>
            </Button>
            <Button
              variant={showAiPanel ? 'secondary' : 'ghost'}
              className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
              onClick={toggleAiPanel}
            >
              <Bot className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
              <span>AI</span>
            </Button>
            <Button
              variant={showTerminal ? 'secondary' : 'ghost'}
              className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
              onClick={toggleTerminalPanel}
              title="Toggle Terminal (Ctrl+`)"
            >
              <TerminalSquare className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
              <span>Terminal</span>
            </Button>
            <Button
              variant="ghost"
              className="shrink-0 px-2 py-1 text-xs md:px-2.5 md:py-1.5"
              onClick={() => dispatch(setCommandPaletteOpen(true))}
              title="Command Palette & Quick Open (Ctrl+K / Ctrl+P)"
            >
              <Command className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Ctrl+K</span>
            </Button>
            <a
              href={getProjectExportUrl(project.id)}
              className="inline-flex shrink-0 items-center gap-1.5 border border-transparent px-2 py-1 text-xs font-semibold uppercase text-slate-200 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white md:px-2.5 md:py-1.5"
            >
              <Download className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
              <span>ZIP</span>
            </a>
          </div>
        </header>

        {/* Resilience Banners */}
        {!isOnline ? (
          <div className="flex items-center gap-2 bg-amber-950/70 px-4 py-1 text-xs text-amber-200">
            <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              You are offline. Edits are safely buffered in IndexedDB and will replay on reconnect.
            </span>
          </div>
        ) : null}
        {siblingTabNotice ? (
          <div className="flex items-center justify-between bg-sky-950/70 px-4 py-1 text-xs text-sky-200">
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

        {/* VS Code Main Workbench Body: Activity Bar + Sidebar + Editor + Panels */}
        <div className="flex flex-1 overflow-hidden">
          {/* VS Code Activity Bar (Left Vertical Rail) */}
          {!isMobileViewport ? (
            <nav
              aria-label="IDE Activity Bar"
              className="flex w-13 shrink-0 flex-col items-center justify-between border-r border-[var(--co-border)] bg-[var(--co-bg-canvas)] py-2.5"
            >
              <div className="flex flex-col items-center gap-2">
                {(
                  [
                    ['files', Files, 'Explorer (Files)'],
                    ['search', Search, 'Search across workspace'],
                    ['packages', Package, 'Packages (npm / pnpm / pip)'],
                    ['extensions', Puzzle, 'Extensions (Snippets, Themes & Shortcuts)'],
                    ['docs', BookOpen, 'Official Docs (Language & Framework)'],
                    ['revisions', History, 'File History']
                  ] as const
                ).map(([mode, Icon, label]) => {
                  const active = sidebarOpen && sidebarMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      title={label}
                      aria-label={label}
                      onClick={() => openActivitySidebar(mode)}
                      className={`relative flex h-10 w-10 items-center justify-center border transition ${
                        active
                          ? 'border-[var(--co-accent)]/50 bg-[var(--co-accent)]/12 text-[var(--co-accent)]'
                          : 'border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white'
                      }`}
                    >
                      {active ? (
                        <span className="absolute left-0 top-0 bottom-0 w-0.5 bg-[var(--co-accent)]" />
                      ) : null}
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </button>
                  );
                })}
                <button
                  type="button"
                  title="GitHub Sync & Import"
                  aria-label="GitHub Sync"
                  onClick={() => setShowGitHubModal(true)}
                  className="flex h-10 w-10 items-center justify-center border border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white"
                >
                  <GitBranch className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  title="Toggle Live Preview"
                  aria-label="Toggle Live Preview"
                  onClick={togglePreviewPanel}
                  className={`flex h-10 w-10 items-center justify-center border ${
                    showPreview
                      ? 'border-[var(--co-accent)]/50 bg-[var(--co-accent)]/12 text-[var(--co-accent)]'
                      : 'border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white'
                  }`}
                >
                  <Eye className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Toggle AI Assistant"
                  aria-label="Toggle AI Assistant"
                  onClick={toggleAiPanel}
                  className={`flex h-10 w-10 items-center justify-center border ${
                    showAiPanel
                      ? 'border-[var(--co-accent)]/50 bg-[var(--co-accent)]/12 text-[var(--co-accent)]'
                      : 'border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white'
                  }`}
                >
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  title="Toggle Live Terminal (Ctrl+`)"
                  aria-label="Toggle Terminal"
                  onClick={toggleTerminalPanel}
                  className={`flex h-10 w-10 items-center justify-center border ${
                    showTerminal
                      ? 'border-[var(--co-accent)]/50 bg-[var(--co-accent)]/12 text-[var(--co-accent)]'
                      : 'border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white'
                  }`}
                >
                  <TerminalSquare className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </nav>
          ) : null}

          {/* Left Sidebar (Desktop docked panel / Mobile slide-over drawer) */}
          {sidebarOpen ? (
            <div
              className={
                isMobileViewport ? 'fixed inset-0 z-40 flex bg-black/75' : 'h-full shrink-0'
              }
              style={isMobileViewport ? undefined : { width: `${workspace.explorerWidth}px` }}
              onClick={isMobileViewport ? () => setSidebarOpen(false) : undefined}
            >
              <div
                className={
                  isMobileViewport
                    ? 'flex h-full w-[min(21rem,90vw)] flex-col border-r border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] shadow-2xl'
                    : 'h-full w-full'
                }
                onClick={isMobileViewport ? (e) => e.stopPropagation() : undefined}
              >
                {isMobileViewport ? (
                  <div className="flex items-center justify-between gap-1 border-b border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-2 font-mono text-[11px]">
                    <div className="co-no-scrollbar flex items-center gap-1 overflow-x-auto">
                      {(
                        [
                          ['files', 'Files'],
                          ['search', 'Search'],
                          ['packages', 'Pkgs'],
                          ['extensions', 'Ext'],
                          ['docs', 'Docs'],
                          ['revisions', 'Hist']
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setSidebarMode(mode)}
                          className={`shrink-0 border px-2 py-1 font-bold uppercase ${
                            sidebarMode === mode
                              ? 'border-[var(--co-accent)] bg-[var(--co-accent)] text-[var(--co-accent-contrast)]'
                              : 'border-[var(--co-border)] text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      aria-label="Close sidebar drawer"
                      onClick={() => setSidebarOpen(false)}
                      className="shrink-0 border border-[var(--co-border-strong)] p-1 text-slate-300 hover:border-[var(--co-accent)] hover:text-white"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
                <div className="min-h-0 flex-1 overflow-hidden">
                  {sidebarMode === 'packages' ? (
                    <ErrorBoundary label="Packages Manager">
                      <PackagesPanel
                        projectId={project.id}
                        files={files}
                        activeSession={activeTerminalSession}
                        onSessionReady={(s) => setActiveTerminalSession(s)}
                      />
                    </ErrorBoundary>
                  ) : sidebarMode === 'docs' ? (
                    <ErrorBoundary label="Official Docs">
                      <WorkspaceDocsPanel
                        projectLanguage={project.language}
                        template={project.template}
                        activeFilePath={activeFile?.path ?? null}
                        files={files}
                      />
                    </ErrorBoundary>
                  ) : sidebarMode === 'extensions' ? (
                    <ErrorBoundary label="Extensions">
                      <WorkspaceExtensionsPanel
                        catalog={extensionsCatalog}
                        runtime={extRuntime}
                        activeLanguage={activeLang}
                        activeExtThemeSlug={activeExtTheme?.extensionSlug ?? null}
                        onSelectExtTheme={selectExtTheme}
                        onInsertSnippet={(s) => {
                          handleInsertExtensionSnippet(s);
                          if (isMobileViewport) setSidebarOpen(false);
                        }}
                        onRunCommand={(c) => {
                          handleRunExtensionCommand(c);
                          if (isMobileViewport) setSidebarOpen(false);
                        }}
                      />
                    </ErrorBoundary>
                  ) : (
                    <ErrorBoundary label="File Explorer">
                      <FileExplorer
                        files={files}
                        activeFileId={workspace.activeTabId}
                        dirtyMap={workspace.dirtyByFileId}
                        revisions={revisionsQuery.data?.revisions ?? []}
                        searchMatches={searchMatches}
                        activeTab={sidebarMode}
                        onTabChange={(t) => setSidebarMode(t)}
                        onSelectFile={(id) => {
                          dispatch(openTab(id));
                          if (isMobileViewport) setSidebarOpen(false);
                        }}
                        onCreateFile={(p) => createFileMutation.mutate(p)}
                        onRenameFile={(id, p) =>
                          renameFileMutation.mutate({ fileId: id, newPath: p })
                        }
                        onDeleteFile={(id) => deleteFileMutation.mutate(id)}
                        onRestoreRevision={(fileId, revisionId) =>
                          restoreRevisionMutation.mutate({ fileId, revisionId })
                        }
                        onSearch={(q, regex) => void handleSearch(q, regex)}
                      />
                    </ErrorBoundary>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* Center Column: Tabs + Breadcrumbs + Monaco + Run + Terminal */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Open Tabs Bar */}
            <div
              role="tablist"
              aria-label="Open files"
              className="flex items-center overflow-x-auto border-b border-[var(--co-border)] bg-[var(--co-bg-surface)] font-mono text-sm"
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
                    className={`flex items-center gap-2 border-r border-[var(--co-border)] px-3.5 py-2 ${
                      selected
                        ? 'border-t-2 border-t-[var(--co-accent)] bg-[#07090b] text-white'
                        : 'text-slate-400 hover:bg-[var(--co-bg-elevated)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => dispatch(setActiveTab(tabId))}
                      className="max-w-[180px] truncate"
                    >
                      {file.path.split('/').pop()}
                    </button>
                    {isDirty ? (
                      <span className="h-2 w-2 bg-[var(--co-accent)]" title="Unsaved" />
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Close ${file.path}`}
                      onClick={() => handleCloseTab(tabId)}
                      className="text-slate-400 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* VS Code Breadcrumb Bar */}
            {activeFile ? (
              <div className="flex items-center justify-between border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3.5 py-1.5 font-mono text-xs text-slate-300">
                <div className="flex items-center gap-1 overflow-x-auto">
                  <span>{project.name}</span>
                  {activeFile.path.split('/').map((seg, i) => (
                    <span key={`${seg}-${i}`} className="inline-flex items-center gap-1">
                      <ChevronRight className="h-3 w-3 text-slate-600" aria-hidden="true" />
                      <span
                        className={
                          i === activeFile.path.split('/').length - 1 ? 'text-slate-200' : ''
                        }
                      >
                        {seg}
                      </span>
                    </span>
                  ))}
                </div>
                {activeTerminalSession?.sandboxMode === 'firecracker' ? (
                  <span className="hidden items-center gap-1 text-[10px] text-emerald-400 sm:inline-flex">
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    <span>Hot-reload sync active</span>
                  </span>
                ) : null}
              </div>
            ) : null}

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
                      theme={effectiveMonacoTheme}
                      path={activeFile.path}
                      language={detectMonacoLanguage(activeFile.path)}
                      value={activeContent}
                      onMount={handleEditorMount}
                      onChange={(val) => handleEditorChange(activeFile.id, val ?? '')}
                      options={{
                        fontSize: extRuntime.settings.fontSize ?? fontSize,
                        minimap: {
                          enabled: !activeIsMinified && (extRuntime.settings.minimap ?? true)
                        },
                        wordWrap: activeIsMinified || !wordWrap ? 'off' : 'on',
                        automaticLayout: true,
                        tabSize: effectiveTabSize,
                        scrollBeyondLastLine: false,
                        bracketPairColorization: { enabled: true },
                        smoothScrolling: true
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
                      theme={effectiveMonacoTheme}
                      path={`split://${splitFile.path}`}
                      language={detectMonacoLanguage(splitFile.path)}
                      value={workspace.dirtyByFileId[splitFile.id] ?? splitFile.content}
                      options={{
                        readOnly: true,
                        fontSize,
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
                onOpenLivePreview={() => {
                  if (isMobileViewport) {
                    setSidebarOpen(false);
                    setShowAiPanel(false);
                    setShowTerminal(false);
                    setShowPreview(true);
                  } else {
                    if (isCompactDesktop) setShowAiPanel(false);
                    setShowPreview(true);
                    setShowTerminal(true);
                  }
                }}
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
                  externalSession={activeTerminalSession}
                  onSessionChange={(s) => setActiveTerminalSession(s)}
                  onClose={() => setShowTerminal(false)}
                />
              </ErrorBoundary>
            ) : null}
          </div>

          {/* Mobile Full-Sheet Overlays for Terminal / Live Preview / AI */}
          {isMobileViewport && showTerminal ? (
            <div className="fixed inset-x-0 top-0 bottom-12 z-30 flex flex-col bg-[var(--co-bg-canvas)]">
              <ErrorBoundary label="Workspace Terminal">
                <TerminalPanel
                  projectId={project.id}
                  files={files}
                  externalSession={activeTerminalSession}
                  onSessionChange={(s) => setActiveTerminalSession(s)}
                  onClose={() => setShowTerminal(false)}
                />
              </ErrorBoundary>
            </div>
          ) : null}

          {showPreview ? (
            <div
              className={
                isMobileViewport
                  ? 'fixed inset-x-0 top-0 bottom-12 z-30 flex flex-col bg-[var(--co-bg-canvas)]'
                  : 'h-full shrink-0'
              }
            >
              <ErrorBoundary label="Live Preview">
                <PreviewPanel
                  projectId={project.id}
                  files={files}
                  activeSession={activeTerminalSession}
                  defaultPort={inferDefaultPort(project.template)}
                  onSessionReady={(s) => setActiveTerminalSession(s)}
                  onClose={() => setShowPreview(false)}
                />
              </ErrorBoundary>
            </div>
          ) : null}

          {showAiPanel ? (
            <div
              className={
                isMobileViewport
                  ? 'fixed inset-x-0 top-0 bottom-12 z-30 flex flex-col bg-[var(--co-bg-canvas)]'
                  : 'h-full shrink-0'
              }
            >
              <ErrorBoundary label="AI Assistant">
                <AiAssistantPanel
                  projectId={project.id}
                  activeFile={
                    activeFile
                      ? {
                          path: activeFile.path,
                          content: activeContent,
                          version: activeFile.version
                        }
                      : null
                  }
                  onClose={() => setShowAiPanel(false)}
                />
              </ErrorBoundary>
            </div>
          ) : null}
        </div>

        {/* Mobile Bottom IDE Switcher Dock (< 768px) */}
        <nav
          aria-label="Mobile workspace navigation"
          className="co-safe-bottom relative z-30 grid h-12 shrink-0 grid-cols-5 border-t border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] font-mono text-[10px] font-bold uppercase md:hidden"
        >
          <button
            type="button"
            onClick={() => openActivitySidebar('files')}
            className={`flex flex-col items-center justify-center gap-0.5 border-r border-[var(--co-border)] ${
              sidebarOpen ? 'bg-[var(--co-accent)]/12 text-[var(--co-accent)]' : 'text-slate-300'
            }`}
          >
            <Files className="h-4 w-4" aria-hidden="true" />
            <span>Files</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setShowTerminal(false);
              setShowPreview(false);
              setShowAiPanel(false);
            }}
            className={`flex flex-col items-center justify-center gap-0.5 border-r border-[var(--co-border)] ${
              !sidebarOpen && !showTerminal && !showPreview && !showAiPanel
                ? 'bg-[var(--co-accent)]/12 text-[var(--co-accent)]'
                : 'text-slate-300'
            }`}
          >
            <Columns2 className="h-4 w-4" aria-hidden="true" />
            <span>Editor</span>
          </button>
          <button
            type="button"
            onClick={toggleTerminalPanel}
            className={`flex flex-col items-center justify-center gap-0.5 border-r border-[var(--co-border)] ${
              showTerminal ? 'bg-[var(--co-accent)]/12 text-[var(--co-accent)]' : 'text-slate-300'
            }`}
          >
            <TerminalSquare className="h-4 w-4" aria-hidden="true" />
            <span>Term</span>
          </button>
          <button
            type="button"
            onClick={togglePreviewPanel}
            className={`flex flex-col items-center justify-center gap-0.5 border-r border-[var(--co-border)] ${
              showPreview ? 'bg-[var(--co-accent)]/12 text-[var(--co-accent)]' : 'text-slate-300'
            }`}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            onClick={toggleAiPanel}
            className={`flex flex-col items-center justify-center gap-0.5 ${
              showAiPanel ? 'bg-[var(--co-accent)]/12 text-[var(--co-accent)]' : 'text-slate-300'
            }`}
          >
            <Bot className="h-4 w-4" aria-hidden="true" />
            <span>AI</span>
          </button>
        </nav>

        {/* VS Code Bottom Status Bar (Tablet & Desktop) */}
        <footer
          aria-label="Editor status bar"
          className="co-no-scrollbar hidden h-8 shrink-0 items-center justify-between gap-4 overflow-x-auto whitespace-nowrap border-t border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3.5 font-mono text-xs text-slate-300 md:flex"
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowGitHubModal(true)}
              className="inline-flex items-center gap-1 hover:text-white"
            >
              <GitBranch className="h-3 w-3 text-sky-400" aria-hidden="true" />
              <span>GitHub</span>
            </button>
            <button
              type="button"
              onClick={() => setShowTerminal(true)}
              className="inline-flex items-center gap-1 hover:text-white"
            >
              <Cpu
                className={`h-3 w-3 ${
                  activeTerminalSession?.sandboxMode === 'firecracker'
                    ? 'text-emerald-400'
                    : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span>
                {activeTerminalSession?.sandboxMode === 'firecracker'
                  ? 'Firecracker VM Active'
                  : 'Start Live VM'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => openActivitySidebar('extensions')}
              className="inline-flex items-center gap-1 hover:text-white"
              title="Open Extensions Sidebar"
            >
              <Puzzle className="h-3 w-3 text-pink-400" aria-hidden="true" />
              <span>{extRuntime.activeExtensions.length} ext</span>
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                selectExtTheme(null);
                const idx = themes.findIndex((t) => t.id === themeId);
                const next = themes[(idx + 1) % themes.length]!;
                setTheme(next.id);
                pushToast(`Theme: ${next.name}`, 'info');
              }}
              className="inline-flex items-center gap-1 hover:text-white"
              title="Click to cycle developer color theme"
            >
              <Palette className="h-3 w-3 text-[var(--co-accent)]" aria-hidden="true" />
              <span className="hidden sm:inline">{activeExtTheme?.name ?? theme.name}</span>
            </button>
            <span>
              Ln {cursorPos.line}, Col {cursorPos.col}
            </span>
            <span className="hidden sm:inline">Spaces: {effectiveTabSize}</span>
            <span className="hidden sm:inline">UTF-8</span>
            <span>{formatLanguageLabel(activeLang)}</span>
            <button
              type="button"
              onClick={() => setWordWrap((v) => !v)}
              className="inline-flex items-center gap-1 hover:text-white"
              title="Toggle Word Wrap"
            >
              <WrapText className="h-3 w-3" aria-hidden="true" />
              <span>{wordWrap ? 'Wrap' : 'No Wrap'}</span>
            </button>
            <div className="hidden items-center gap-1 sm:inline-flex">
              <button
                type="button"
                aria-label="Decrease font size"
                onClick={() => setFontSize((s) => Math.max(11, s - 1))}
                className="border border-transparent px-1 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white"
              >
                -
              </button>
              <span>{fontSize}px</span>
              <button
                type="button"
                aria-label="Increase font size"
                onClick={() => setFontSize((s) => Math.min(22, s + 1))}
                className="border border-transparent px-1 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white"
              >
                +
              </button>
            </div>
          </div>
        </footer>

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

        {/* VS Code Command Palette & Quick File Open (Ctrl+K / Ctrl+P) */}
        {workspace.commandPaletteOpen ? (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 px-3 pt-12 sm:pt-20"
            onClick={() => dispatch(setCommandPaletteOpen(false))}
          >
            <div
              className="co-corner-frame w-full max-w-lg border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                autoFocus
                placeholder='Jump to file or type ">" for IDE commands...'
                value={commandFilter}
                onChange={(e) => setCommandFilter(e.target.value)}
                className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-2 font-mono text-sm text-white focus:border-[var(--co-accent)] focus:outline-none"
              />
              <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto font-mono text-xs">
                {isCommandMode ? (
                  paletteCommands
                    .filter((cmd) => cmd.label.toLowerCase().includes(cleanCommandNeedle))
                    .map((cmd) => (
                      <li key={cmd.id}>
                        <button
                          type="button"
                          onClick={() => {
                            dispatch(setCommandPaletteOpen(false));
                            setCommandFilter('');
                            cmd.run();
                          }}
                          className="flex w-full items-center justify-between border border-transparent px-3 py-2 text-left text-slate-200 hover:border-[var(--co-accent)] hover:bg-[var(--co-accent)]/10 hover:text-[var(--co-accent)]"
                        >
                          <span>{cmd.label}</span>
                          {cmd.shortcut ? (
                            <span className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-1.5 py-0.5 text-[10px] text-slate-400">
                              {cmd.shortcut}
                            </span>
                          ) : null}
                        </button>
                      </li>
                    ))
                ) : (
                  <>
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
                            className="w-full border border-transparent px-3 py-2 text-left text-slate-200 hover:border-[var(--co-accent)] hover:bg-[var(--co-accent)]/10 hover:text-[var(--co-accent)]"
                          >
                            {f.path}
                          </button>
                        </li>
                      ))}
                    {!commandFilter.trim() ? (
                      <li className="border-t border-[var(--co-border)] pt-1">
                        <button
                          type="button"
                          onClick={() => setCommandFilter('> ')}
                          className="w-full px-3 py-2 text-left text-[var(--co-accent)] hover:bg-[var(--co-accent)]/10"
                        >
                          &gt; Show IDE Commands (Format, Terminal, Packages, Preview...)
                        </button>
                      </li>
                    ) : null}
                  </>
                )}
              </ul>
            </div>
          </div>
        ) : null}
      </div>
    </WorkspaceLayout>
  );
}
