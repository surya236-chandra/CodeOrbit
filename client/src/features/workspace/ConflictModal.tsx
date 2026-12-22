import { DiffEditor } from '@monaco-editor/react';
import type { ReactElement } from 'react';
import type { ConflictRecord } from '../../app/store';
import { detectMonacoLanguage } from '../../lib/monaco/setup';
import { Button } from '../../shared-ui/Primitives';

interface ConflictModalProps {
  conflict: ConflictRecord;
  onKeepMine: () => void;
  onTakeTheirs: () => void;
  onDismiss: () => void;
}

/**
 * 3-Way conflict resolution dialog for 409 VERSION_CONFLICT (EC-003):
 * Shows side-by-side Monaco Diff (Server vs Local) and lets user choose Keep Mine or Take Theirs.
 */
export function ConflictModal({
  conflict,
  onKeepMine,
  onTakeTheirs,
  onDismiss
}: ConflictModalProps): ReactElement {
  const language = detectMonacoLanguage(conflict.serverFile.path);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="co-corner-frame flex h-[80vh] w-full max-w-5xl flex-col border border-amber-500/70 bg-[var(--co-bg-surface)] shadow-2xl">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-5 py-4">
          <div>
            <h2 id="conflict-title" className="text-base font-bold text-amber-300">
              Version conflict on {conflict.serverFile.path}
            </h2>
            <p className="text-xs text-slate-400">
              Server is at version {conflict.serverFile.version}. Compare Server (left) vs Your
              Local Edits (right).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onTakeTheirs}>
              Take Server Copy
            </Button>
            <Button onClick={onKeepMine}>
              Keep Mine (Save over v{conflict.serverFile.version})
            </Button>
            <Button variant="ghost" onClick={onDismiss}>
              Cancel
            </Button>
          </div>
        </header>
        <div className="flex-1 overflow-hidden">
          <DiffEditor
            height="100%"
            theme="vs-dark"
            language={language}
            original={conflict.serverFile.content}
            modified={conflict.localContent}
            options={{
              readOnly: true,
              renderSideBySide: true,
              minimap: { enabled: false },
              fontSize: 13
            }}
          />
        </div>
      </div>
    </div>
  );
}
