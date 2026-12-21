import {
  type FileRecord,
  type FileRevisionRecord,
  type SearchMatch,
  pathSafe
} from '@codeorbit/shared';
import { FileCode2, FilePlus2, History, Pencil, RotateCcw, Search, Trash2 } from 'lucide-react';
import { type FormEvent, type ReactElement, useState } from 'react';
import { Button } from '../../shared-ui/Primitives';

interface FileExplorerProps {
  files: FileRecord[];
  activeFileId: string | null;
  dirtyMap: Record<string, string>;
  revisions: FileRevisionRecord[];
  searchMatches: SearchMatch[];
  onSelectFile: (fileId: string) => void;
  onCreateFile: (path: string) => void;
  onRenameFile: (fileId: string, newPath: string) => void;
  onDeleteFile: (fileId: string) => void;
  onRestoreRevision: (fileId: string, revisionId: string) => void;
  onSearch: (q: string, isRegex: boolean) => void;
}

export function FileExplorer({
  files,
  activeFileId,
  dirtyMap,
  revisions,
  searchMatches,
  onSelectFile,
  onCreateFile,
  onRenameFile,
  onDeleteFile,
  onRestoreRevision,
  onSearch
}: FileExplorerProps): ReactElement {
  const [tab, setTab] = useState<'files' | 'search' | 'revisions'>('files');
  const [newPath, setNewPath] = useState('');
  const [pathError, setPathError] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRegex, setIsRegex] = useState(false);

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newPath.trim();
    const check = pathSafe(trimmed);
    if (!check.ok) {
      setPathError(check.reason);
      return;
    }
    setPathError('');
    onCreateFile(check.normalized);
    setNewPath('');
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

  return (
    <aside
      aria-label="Workspace Explorer"
      className="flex h-full flex-col border-r border-slate-800 bg-slate-950/95 text-slate-200"
    >
      <div className="flex border-b border-slate-800 text-xs">
        <button
          type="button"
          onClick={() => setTab('files')}
          className={`flex-1 py-2.5 font-medium ${
            tab === 'files'
              ? 'border-b-2 border-sky-400 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Files ({files.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('search')}
          className={`flex-1 py-2.5 font-medium ${
            tab === 'search'
              ? 'border-b-2 border-sky-400 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Search
        </button>
        <button
          type="button"
          onClick={() => setTab('revisions')}
          className={`flex-1 py-2.5 font-medium ${
            tab === 'revisions'
              ? 'border-b-2 border-sky-400 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          History
        </button>
      </div>

      {tab === 'files' ? (
        <div className="flex flex-1 flex-col overflow-hidden p-3">
          <form onSubmit={handleCreate} className="space-y-1.5">
            <div className="flex gap-1.5">
              <input
                aria-label="New file path"
                placeholder="src/utils.ts"
                value={newPath}
                onChange={(e) => {
                  setNewPath(e.target.value);
                  setPathError('');
                }}
                className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
              />
              <Button type="submit" className="px-2.5 py-1.5 text-xs" aria-label="Add file">
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
            {pathError ? (
              <p role="alert" className="text-[11px] text-red-400">
                {pathError}
              </p>
            ) : null}
          </form>

          <ul className="mt-3 flex-1 space-y-1 overflow-y-auto text-xs">
            {files.map((file) => {
              const isSelected = file.id === activeFileId;
              const isDirty = file.id in dirtyMap;

              return (
                <li key={file.id}>
                  {renamingId === file.id ? (
                    <form
                      onSubmit={(e) => handleRenameSubmit(e, file.id)}
                      className="flex items-center gap-1"
                    >
                      <input
                        aria-label="Rename file"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        autoFocus
                        className="min-w-0 flex-1 rounded border border-sky-500 bg-slate-900 px-2 py-1 text-xs text-white"
                      />
                      <button
                        type="submit"
                        className="rounded bg-sky-500 px-2 py-1 text-[11px] font-medium text-slate-950"
                      >
                        OK
                      </button>
                    </form>
                  ) : (
                    <div
                      className={`group flex items-center justify-between rounded-md px-2 py-1.5 ${
                        isSelected
                          ? 'bg-sky-500/20 text-sky-200'
                          : 'text-slate-300 hover:bg-slate-800/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectFile(file.id)}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      >
                        <FileCode2
                          className="h-3.5 w-3.5 shrink-0 text-sky-400"
                          aria-hidden="true"
                        />
                        <span className="truncate">{file.path}</span>
                        {isDirty ? (
                          <span
                            title="Unsaved changes"
                            className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                          />
                        ) : null}
                      </button>
                      <div className="flex shrink-0 items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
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
            })}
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
                className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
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
                    className="w-full rounded-md border border-slate-800 bg-slate-900/70 p-2 text-left hover:border-sky-500/40"
                  >
                    <p className="font-medium text-sky-300">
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
                  className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-900/70 p-2"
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
