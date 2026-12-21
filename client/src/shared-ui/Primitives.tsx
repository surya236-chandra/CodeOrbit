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
    primary: 'co-btn-primary font-semibold disabled:opacity-50',
    secondary:
      'border border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] text-[var(--co-text-primary)] hover:brightness-110 disabled:opacity-50',
    danger: 'bg-red-600 text-white hover:bg-red-500 disabled:opacity-50',
    ghost: 'text-slate-300 hover:bg-slate-800/80 hover:text-white disabled:opacity-50'
  };

  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${styles[variant]} ${className}`}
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
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-slate-200">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...rest}
        className={`w-full rounded-lg border bg-slate-950/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none ${
          error ? 'border-red-500' : 'border-[var(--co-border)] focus:border-[var(--co-accent)]'
        } ${className}`}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-red-400">
          {error}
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
      className={`co-surface-card rounded-xl border p-5 shadow-sm transition-colors hover:border-[var(--co-border-strong)] ${className}`}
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
    <div className="rounded-xl border border-dashed border-[var(--co-border-strong)] bg-[var(--co-bg-surface)]/60 p-8 text-center">
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">{description}</p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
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
    <div role="alert" className="rounded-xl border border-red-500/40 bg-red-950/30 p-6">
      <h3 className="text-base font-semibold text-red-300">{title}</h3>
      <p className="mt-1 text-sm text-slate-300">{message}</p>
      {onRetry ? (
        <Button variant="secondary" className="mt-4" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
