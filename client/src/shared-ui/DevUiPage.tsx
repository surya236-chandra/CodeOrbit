import type { ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { DelayedSkeleton } from './DelayedSkeleton';
import { ErrorBoundary } from './ErrorBoundary';
import { AppLayout } from './Layouts';
import { Button, Card, EmptyState, ErrorState } from './Primitives';
import { useToast } from './ToastProvider';

/**
 * Phase 1.1 Gate showcase route (`/dev/ui`): demonstrates loading (150ms delay),
 * empty, error/retry, and toast states cleanly without mocking backend data.
 */
export function DevUiPage(): ReactElement {
  const { pushToast } = useToast();

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--co-border)] pb-4">
          <div>
            <p className="co-section-tag">// UI_SPECIMEN</p>
            <h1 className="co-font-display mt-1 text-2xl font-bold uppercase tracking-tight text-white">
              Design System &amp; Async States
            </h1>
            <p className="mt-1 font-mono text-xs text-slate-400">
              Cyber Brutalist sharp-edge primitives: 150ms delayed skeleton, empty, error/retry, and
              toasts.
            </p>
          </div>
          <Button onClick={() => pushToast('Accessible status toast triggered.', 'info')}>
            Trigger Toast
          </Button>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <h2 className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--co-accent)]">
              /01 Loading State (150ms Delay)
            </h2>
            <DelayedSkeleton delayMs={150} lines={4} />
          </Card>

          <Card>
            <h2 className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--co-accent)]">
              /02 Empty State
            </h2>
            <EmptyState
              title="Nothing here yet"
              description="Empty views always provide a clear next action instead of fake numbers."
              action={<Button variant="secondary">Primary Action</Button>}
            />
          </Card>

          <Card>
            <h2 className="mb-3 font-mono text-xs font-bold uppercase tracking-wider text-[var(--co-accent)]">
              /03 Error State with Retry
            </h2>
            <ErrorState
              message="A required service is temporarily unavailable. Please retry shortly."
              onRetry={() => pushToast('Retry triggered.', 'warning')}
            />
          </Card>

          <ErrorBoundary label="Isolated Demo Panel">
            <Card>
              <h2 className="mb-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--co-accent)]">
                /04 ErrorBoundary Ready
              </h2>
              <p className="text-sm text-slate-400">
                Every IDE panel is wrapped in a feature-level ErrorBoundary so crashes remain
                isolated.
              </p>
              <Link
                to="/"
                className="mt-3 inline-block font-mono text-xs uppercase text-[var(--co-accent)] hover:underline"
              >
                Return Home -&gt;
              </Link>
            </Card>
          </ErrorBoundary>
        </div>
      </div>
    </AppLayout>
  );
}

export function NotFoundPage(): ReactElement {
  return (
    <div className="co-hero-canvas flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <div className="co-surface-card co-corner-frame max-w-md border p-8">
        <p className="font-mono text-xs font-bold tracking-[0.2em] text-[var(--co-accent)] uppercase">
          // ERR_404
        </p>
        <h1 className="co-font-display mt-2 text-4xl font-bold uppercase tracking-tight text-white">
          SIGNAL LOST
        </h1>
        <p className="mt-3 font-mono text-xs text-slate-400">
          The route you requested does not exist or you do not have access to view it.
        </p>
        <Link to="/" className="co-btn-primary mt-6 inline-flex items-center px-5 py-2.5 text-xs">
          Back to CodeArena ↗
        </Link>
      </div>
    </div>
  );
}
