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
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-white">Design System &amp; Async States</h1>
            <p className="text-sm text-slate-400">
              Phase 1.1 Gate showcase: loading skeleton, empty state, error/retry, and toasts.
            </p>
          </div>
          <Button onClick={() => pushToast('Accessible status toast triggered.', 'info')}>
            Trigger Toast
          </Button>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <h2 className="mb-3 text-sm font-semibold text-slate-200">
              Loading State (150ms Delayed Skeleton)
            </h2>
            <DelayedSkeleton delayMs={150} lines={4} />
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold text-slate-200">Empty State</h2>
            <EmptyState
              title="Nothing here yet"
              description="Empty views always provide a clear next action instead of fake numbers."
              action={<Button variant="secondary">Primary Action</Button>}
            />
          </Card>

          <Card>
            <h2 className="mb-3 text-sm font-semibold text-slate-200">Error State with Retry</h2>
            <ErrorState
              message="A required service is temporarily unavailable. Please retry shortly."
              onRetry={() => pushToast('Retry triggered.', 'warning')}
            />
          </Card>

          <ErrorBoundary label="Isolated Demo Panel">
            <Card>
              <h2 className="mb-2 text-sm font-semibold text-slate-200">ErrorBoundary Ready</h2>
              <p className="text-sm text-slate-400">
                Every IDE panel is wrapped in a feature-level ErrorBoundary so crashes remain
                isolated.
              </p>
              <Link to="/" className="mt-3 inline-block text-sm text-sky-400 hover:underline">
                Return home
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b1020] px-4 text-center">
      <p className="text-sm font-semibold text-sky-400">404</p>
      <h1 className="mt-2 text-3xl font-bold text-white">Page not found</h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        The resource you requested does not exist or you do not have access to view it.
      </p>
      <Link
        to="/"
        className="mt-6 rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400"
      >
        Back to CodeOrbit
      </Link>
    </div>
  );
}
