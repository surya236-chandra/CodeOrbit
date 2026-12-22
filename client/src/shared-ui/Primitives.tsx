import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactElement, ReactNode } from 'react';

export function Button({
  variant = 'primary',
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
}): ReactElement {
  const styles = {
    primary: 'co-btn-primary disabled:opacity-45',
    secondary:
      'border border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] font-mono uppercase tracking-[0.06em] text-[var(--co-text-primary)] hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] disabled:opacity-45',
    danger:
      'border border-rose-500 bg-rose-600 font-mono uppercase tracking-[0.06em] text-white hover:bg-rose-500 disabled:opacity-45',
    ghost:
      'border border-transparent font-mono uppercase tracking-[0.05em] text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white disabled:opacity-45'
  };

  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold transition ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Input({
  label,
  id,
  error,
  className = '',
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  id: string;
  error?: string;
}): ReactElement {
  return (
    <div className="space-y-2">
      <label
        htmlFor={id}
        className="block font-mono text-xs font-bold uppercase tracking-[0.1em] text-slate-200"
      >
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...rest}
        className={`w-full border bg-[var(--co-bg-canvas)] px-3.5 py-3 font-mono text-base text-[var(--co-text-primary)] placeholder:text-slate-500 focus:outline-none ${
          error
            ? 'border-rose-500'
            : 'border-[var(--co-border-strong)] focus:border-[var(--co-accent)]'
        } ${className}`}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="font-mono text-sm text-rose-400">
          [ERR] {error}
        </p>
      ) : null}
    </div>
  );
}

export function Card({
  children,
  className = ''
}: {
  children: ReactNode;
  className?: string;
}): ReactElement {
  return (
    <div
      className={`co-surface-card border p-5 transition-colors hover:border-[var(--co-border-strong)] ${className}`}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action
}: {
  title: string;
  description: string;
  action?: ReactNode;
}): ReactElement {
  return (
    <div className="border border-dashed border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)]/70 p-8 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--co-accent)]">
        // NULL_SET
      </p>
      <h3 className="mt-2 font-mono text-base font-bold uppercase tracking-wider text-white">
        {title}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = 'Could not load data',
  message,
  onRetry
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}): ReactElement {
  return (
    <div role="alert" className="border border-rose-500/60 bg-rose-950/30 p-6">
      <p className="font-mono text-xs uppercase tracking-[0.14em] text-rose-400">[SYSTEM_FAULT]</p>
      <h3 className="mt-1 font-mono text-base font-bold uppercase tracking-wide text-rose-200">
        {title}
      </h3>
      <p className="mt-1.5 text-sm text-slate-300">{message}</p>
      {onRetry ? (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          Retry Request
        </Button>
      ) : null}
    </div>
  );
}
