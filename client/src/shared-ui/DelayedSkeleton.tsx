import { useEffect, useState, type ReactElement } from 'react';

interface DelayedSkeletonProps {
  delayMs?: number;
  lines?: number;
  className?: string;
}

/**
 * Delays skeleton rendering by 150ms by default to prevent flicker on fast networks (EC-092).
 */
export function DelayedSkeleton({
  delayMs = 150,
  lines = 3,
  className = ''
}: DelayedSkeletonProps): ReactElement | null {
  const [visible, setVisible] = useState(delayMs === 0);

  useEffect(() => {
    if (delayMs === 0) return;
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-label="Loading"
      className={`animate-pulse space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 ${className}`}
    >
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className={`h-4 rounded bg-slate-800 ${idx === lines - 1 ? 'w-2/3' : 'w-full'}`}
        />
      ))}
    </div>
  );
}
