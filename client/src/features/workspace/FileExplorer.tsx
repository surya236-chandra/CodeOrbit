import {
  type FileRecord,
  type FileRevisionRecord,
  type SearchMatch,
  pathSafe
} from '@codeorbit/shared';
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileJson,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2
} from 'lucide-react';
import { type FormEvent, type ReactElement, useMemo, useState } from 'react';
import { Button } from '../../shared-ui/Primitives';

export type ExplorerTab = 'files' | 'search' | 'revisions';

interface FileExplorerProps {
  files: FileRecord[];
  activeFileId: string | null;
  dirtyMap: Record<string, string>;
  revisions: FileRevisionRecord[];
  searchMatches: SearchMatch[];
  activeTab?: ExplorerTab;
  onTabChange?: (tab: ExplorerTab) => void;
  onSelectFile: (fileId: string) => void;
  onCreateFile: (path: string) => void;
  onRenameFile: (fileId: string, newPath: string) => void;
  onDeleteFile: (fileId: string) => void;
  onRestoreRevision: (fileId: string, revisionId: string) => void;
  onSearch: (q: string, isRegex: boolean) => void;
}

interface TreeFolderNode {
  kind: 'folder';
  name: string;
  fullPath: string;
  children: TreeNode[];
}

interface TreeFileNode {
  kind: 'file';
  name: string;
  file: FileRecord;
}

type TreeNode = TreeFolderNode | TreeFileNode;

function buildFileTree(files: FileRecord[]): TreeNode[] {
  const root: TreeFolderNode = { kind: 'folder', name: '', fullPath: '', children: [] };

  for (const file of files) {
    const parts = file.path.split('/').filter(Boolean);
    let current = root;
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]!;
      const isLast = i === parts.length - 1;
      if (isLast) {
        current.children.push({ kind: 'file', name: part, file });
      } else {
        const folderPath = parts.slice(0, i + 1).join('/');
        let folder = current.children.find(
          (c): c is TreeFolderNode => c.kind === 'folder' && c.name === part
        );
        if (!folder) {
          folder = { kind: 'folder', name: part, fullPath: folderPath, children: [] };
          current.children.push(folder);
        }
        current = folder;
      }
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.kind === 'folder') sortNodes(n.children);
    }
    return nodes;
  };

  return sortNodes(root.children);
}

function renderFileIcon(fileName: string): ReactElement {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.json')) {
    return <FileJson className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />;
  }
  if (lower.endsWith('.md') || lower.endsWith('.txt')) {
    return <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />;
  }
  const colorClass =
    lower.endsWith('.tsx') || lower.endsWith('.ts')
      ? 'text-sky-400'
      : lower.endsWith('.jsx') || lower.endsWith('.js') || lower.endsWith('.mjs')
        ? 'text-yellow-400'
        : lower.endsWith('.py')
          ? 'text-indigo-400'
          : lower.endsWith('.java')
            ? 'text-red-400'
            : lower.endsWith('.cpp') || lower.endsWith('.c')
              ? 'text-purple-400'
              : lower.endsWith('.html')
                ? 'text-orange-400'
                : lower.endsWith('.css') || lower.endsWith('.scss')
                  ? 'text-pink-400'
                  : lower.endsWith('.vue')
                    ? 'text-emerald-400'
                    : 'text-sky-300';
  return <FileCode2 className={`h-4 w-4 shrink-0 ${colorClass}`} aria-hidden="true" />;
}

export function FileExplorer({
  files,
  activeFileId,
  dirtyMap,
  revisions,
  searchMatches,
  activeTab,
  onTabChange,
  onSelectFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onRestoreRevision,
  onSearch
}: FileExplorerProps): ReactElement {
  const [internalTab, setInternalTab] = useState<ExplorerTab>('files');
  const tab = activeTab ?? internalTab;
  const setTab = (next: ExplorerTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  const [newPath, setNewPath] = useState('');
  const [newFolderMode, setNewFolderMode] = useState(false);
  const [pathError, setPathError] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(() => new Set());
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRegex, setIsRegex] = useState(false);

  const tree = useMemo(() => buildFileTree(files), [files]);

  const toggleFolder = (folderPath: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newPath.trim().replace(/^\/+|\/+$/g, '');
    const candidate = newFolderMode ? `${trimmed}/.gitkeep` : trimmed;
    const check = pathSafe(candidate);
    if (!check.ok) {
      setPathError(check.reason);
      return;
    }
    setPathError('');
    onCreateFile(check.normalized);
    setNewPath('');
    setNewFolderMode(false);
  };

  const handleRenameSubmit = (e: FormEvent, fileId: string) => {
    e.preventDefault();
    const check = pathSafe(renameValue.trim());
    if (!check.ok) {
      setPathError(check.reason);
      return;
    }
    setPathError('');
    onRenameFile(fileId, check.normalized);
    setRenamingId(null);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length > 0) {
      onSearch(searchQuery.trim(), isRegex);
    }
  };

  const renderTreeNodes = (nodes: TreeNode[], depth = 0): ReactElement[] =>
    nodes.map((node) => {
      const padLeft = 8 + depth * 14;
      if (node.kind === 'folder') {
        const isCollapsed = collapsedFolders.has(node.fullPath);
        return (
          <li key={`dir:${node.fullPath}`}>
            <div
              style={{ paddingLeft: `${padLeft}px` }}
              className="group flex items-center justify-between py-1 pr-1.5 text-slate-300 hover:bg-[var(--co-bg-elevated)]"
            >
              <button
                type="button"
                onClick={() => toggleFolder(node.fullPath)}
                className="flex min-w-0 flex-1 items-center gap-1 text-left"
              >
                {isCollapsed ? (
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                )}
                {isCollapsed ? (
                  <Folder className="h-4 w-4 shrink-0 text-sky-400/80" aria-hidden="true" />
                ) : (
                  <FolderOpen className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
                )}
                <span className="truncate font-medium">{node.name}</span>
              </button>
              <button
                type="button"
                title={`New file inside ${node.fullPath}/`}
                aria-label={`New file in ${node.fullPath}`}
                onClick={() => {
                  setNewFolderMode(false);
                  setNewPath(`${node.fullPath}/`);
                }}
                className="p-0.5 text-slate-400 opacity-0 hover:text-white group-hover:opacity-100 focus:opacity-100"
              >
                <Plus className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
            {!isCollapsed ? (
              <ul className="space-y-0.5">{renderTreeNodes(node.children, depth + 1)}</ul>
            ) : null}
          </li>
        );
      }

      const file = node.file;
      const isSelected = file.id === activeFileId;
      const isDirty = file.id in dirtyMap;

      return (
        <li key={file.id}>
          {renamingId === file.id ? (
            <form
              onSubmit={(e) => handleRenameSubmit(e, file.id)}
              style={{ paddingLeft: `${padLeft}px` }}
              className="flex items-center gap-1 pr-1"
            >
              <input
                aria-label="Rename file"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                autoFocus
                className="min-w-0 flex-1 border border-[var(--co-accent)] bg-[var(--co-bg-canvas)] px-2 py-1 font-mono text-xs text-white"
              />
              <button type="submit" className="co-btn-primary px-2 py-1 text-[11px]">
                OK
              </button>
            </form>
          ) : (
            <div
              style={{ paddingLeft: `${padLeft + 12}px` }}
              className={`group flex items-center justify-between py-1 pr-1.5 ${
                isSelected
                  ? 'border-l-2 border-l-[var(--co-accent)] bg-[var(--co-accent)]/12 text-[var(--co-accent)]'
                  : 'text-slate-300 hover:bg-[var(--co-bg-elevated)]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectFile(file.id)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
              >
                {renderFileIcon(node.name)}
                <span className="truncate font-mono">{node.name}</span>
                {isDirty ? (
                  <span
                    title="Unsaved changes"
                    className="h-1.5 w-1.5 shrink-0 bg-[var(--co-accent)]"
                  />
                ) : null}
              </button>
              <div className="flex shrink-0 items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                <button
                  type="button"
                  aria-label={`Rename ${file.path}`}
                  onClick={() => {
                    setRenamingId(file.id);
                    setRenameValue(file.path);
                  }}
                  className="p-0.5 text-slate-400 hover:text-white"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${file.path}`}
                  onClick={() => onDeleteFile(file.id)}
                  className="p-0.5 text-slate-400 hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </li>
      );
    });

  return (
    <aside
      aria-label="Workspace Explorer"
      className="flex h-full flex-col border-r border-[var(--co-border)] bg-[var(--co-bg-surface)] text-slate-200"
    >
      <div className="flex border-b border-[var(--co-border)] font-mono text-xs uppercase">
        <button
          type="button"
          onClick={() => setTab('files')}
          className={`flex-1 py-2.5 font-bold ${
            tab === 'files'
              ? 'border-b-2 border-[var(--co-accent)] text-[var(--co-accent)]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Files ({files.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('search')}
          className={`flex-1 py-2.5 font-bold ${
            tab === 'search'
              ? 'border-b-2 border-[var(--co-accent)] text-[var(--co-accent)]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Search
        </button>
        <button
          type="button"
          onClick={() => setTab('revisions')}
          className={`flex-1 py-2.5 font-bold ${
            tab === 'revisions'
              ? 'border-b-2 border-[var(--co-accent)] text-[var(--co-accent)]'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          History
        </button>
      </div>

      {tab === 'files' ? (
        <div className="flex flex-1 flex-col overflow-hidden p-2.5">
          <form onSubmit={handleCreate} className="space-y-1.5">
            <div className="flex gap-1">
              <input
                aria-label={newFolderMode ? 'New folder path' : 'New file path'}
                placeholder={newFolderMode ? 'src/components' : 'src/utils.ts'}
                value={newPath}
                onChange={(e) => {
                  setNewPath(e.target.value);
                  setPathError('');
                }}
                className="min-w-0 flex-1 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-1 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-[var(--co-accent)] focus:outline-none"
              />
              <Button
                type="submit"
                className="px-2 py-1 text-xs"
                aria-label={newFolderMode ? 'Create folder' : 'Add file'}
                title={newFolderMode ? 'Create folder' : 'Create file'}
              >
                {newFolderMode ? (
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </Button>
              <button
                type="button"
                aria-label="Toggle folder mode"
                title={newFolderMode ? 'Switch to New File' : 'Switch to New Folder'}
                onClick={() => setNewFolderMode((v) => !v)}
                className={`border px-2 py-1 text-xs ${
                  newFolderMode
                    ? 'border-[var(--co-accent)] bg-[var(--co-accent)]/15 text-[var(--co-accent)]'
                    : 'border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] text-slate-400 hover:text-white'
                }`}
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            {pathError ? (
              <p role="alert" className="text-[11px] text-red-400">
                {pathError}
              </p>
            ) : null}
          </form>

          <ul className="mt-3 flex-1 space-y-1 overflow-y-auto text-sm">
            {renderTreeNodes(tree, 0)}
          </ul>
        </div>
      ) : tab === 'search' ? (
        <div className="flex flex-1 flex-col overflow-hidden p-3 text-xs">
          <form onSubmit={handleSearchSubmit} className="space-y-2">
            <div className="flex gap-1.5">
              <input
                aria-label="Search files"
                placeholder="Search project..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="min-w-0 flex-1 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-slate-100"
              />
              <Button type="submit" className="px-2.5 py-1.5 text-xs" aria-label="Run search">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-slate-400">
              <input
                type="checkbox"
                checked={isRegex}
                onChange={(e) => setIsRegex(e.target.checked)}
              />
              <span>Safe Regex mode</span>
            </label>
          </form>
          <ul className="mt-3 flex-1 space-y-1.5 overflow-y-auto">
            {searchMatches.length === 0 ? (
              <li className="text-slate-500">Enter a query to search across project files.</li>
            ) : (
              searchMatches.map((m, idx) => (
                <li key={`${m.fileId}-${m.line}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => onSelectFile(m.fileId)}
                    className="w-full border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2 text-left hover:border-[var(--co-accent)]"
                  >
                    <p className="font-mono font-bold text-[var(--co-accent)]">
                      {m.path}:{m.line}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                      {m.preview}
                    </p>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden p-3 text-xs">
          <div className="flex items-center gap-1.5 text-slate-400">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Revisions for active file</span>
          </div>
          <ul className="mt-3 flex-1 space-y-2 overflow-y-auto">
            {!activeFileId ? (
              <li className="text-slate-500">Select a file to inspect revision snapshots.</li>
            ) : revisions.length === 0 ? (
              <li className="text-slate-500">No revisions recorded yet.</li>
            ) : (
              revisions.map((rev) => (
                <li
                  key={rev.id}
                  className="flex items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2"
                >
                  <div>
                    <p className="font-semibold text-slate-200">v{rev.version}</p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(rev.createdAt).toLocaleTimeString()} · {rev.size} B
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    className="px-2 py-1 text-[11px]"
                    onClick={() => onRestoreRevision(activeFileId, rev.id)}
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Restore</span>
                  </Button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </aside>
  );
}
