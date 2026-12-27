import { DiffEditor } from '@monaco-editor/react';
import { type ReactElement, useEffect, useState } from 'react';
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
 * Shows side-by-side Monaco Diff on desktop and inline diff on mobile viewports.
 */
export function ConflictModal({
  conflict,
  onKeepMine,
  onTakeTheirs,
  onDismiss
}: ConflictModalProps): ReactElement {
  const language = detectMonacoLanguage(conflict.serverFile.path);
  const [sideBySide, setSideBySide] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    const onResize = () => setSideBySide(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
    >
      <div className="co-corner-frame flex h-[90dvh] w-full max-w-5xl flex-col border border-amber-500/70 bg-[var(--co-bg-surface)] shadow-2xl sm:h-[80vh]">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-4 py-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <h2
              id="conflict-title"
              className="truncate text-sm font-bold text-amber-300 sm:text-base"
            >
              Version conflict on {conflict.serverFile.path}
            </h2>
            <p className="text-xs text-slate-400">
              Server is at version {conflict.serverFile.version}. Compare Server vs Your Local
              Edits.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" className="text-xs sm:text-sm" onClick={onTakeTheirs}>
              Take Server Copy
            </Button>
            <Button className="text-xs sm:text-sm" onClick={onKeepMine}>
              Keep Mine (v{conflict.serverFile.version})
            </Button>
            <Button variant="ghost" className="text-xs sm:text-sm" onClick={onDismiss}>
              Cancel
            </Button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-hidden">
          <DiffEditor
            height="100%"
            theme="vs-dark"
            language={language}
            original={conflict.serverFile.content}
            modified={conflict.localContent}
            options={{
              readOnly: true,
              renderSideBySide: sideBySide,
              minimap: { enabled: false },
              fontSize: 13
            }}
          />
        </div>
      </div>
    </div>
  );
}
