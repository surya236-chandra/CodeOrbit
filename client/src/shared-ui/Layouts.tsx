import {
  BarChart3,
  BookOpen,
  Code2,
  FolderKanban,
  LogOut,
  Puzzle,
  Settings,
  Shield,
  Trophy
} from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from './Primitives';
import { ThemeSwitcher } from './ThemeSwitcher';

function LiveSysClock(): ReactElement {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const formatted = now.toTimeString().slice(0, 8);
  return (
    <span className="hidden items-center gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 font-mono text-xs tracking-widest text-slate-300 lg:inline-flex">
      <span className="h-2 w-2 bg-[var(--co-accent)]" aria-hidden="true" />
      <span>SYS {formatted}</span>
    </span>
  );
}

export function AuthLayout({
  title,
  subtitle,
  children
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}): ReactElement {
  return (
    <div className="co-hero-canvas flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="mb-5 flex w-full max-w-lg items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-5 py-3.5">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-base font-bold tracking-wider text-white uppercase"
        >
          <span className="co-brand-pill flex h-9 w-9 items-center justify-center">
            <Code2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="font-mono">CODEORBIT_</span>
        </Link>
        <ThemeSwitcher />
      </div>
      <main className="co-surface-card co-corner-frame w-full max-w-lg border p-8">
        <div className="mb-4 flex items-center justify-between border-b border-[var(--co-border)] pb-2.5 font-mono text-xs tracking-[0.14em] text-slate-400 uppercase">
          <span className="text-[var(--co-accent)]">// AUTH_GATEWAY</span>
          <span>TLS_SECURE</span>
        </div>
        <h1 className="co-font-display text-3xl font-bold uppercase tracking-tight text-white">
          {title}
        </h1>
        <p className="mt-2 font-mono text-sm text-slate-300">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: FolderKanban, color: 'text-[var(--co-accent)]' },
  { to: '/practice', label: 'DSA Arena', icon: Trophy, color: 'text-[var(--co-accent)]' },
  { to: '/docs', label: 'Docs Hub', icon: BookOpen, color: 'text-[var(--co-accent)]' },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, color: 'text-[var(--co-accent)]' },
  { to: '/extensions', label: 'Extensions', icon: Puzzle, color: 'text-[var(--co-accent)]' },
  { to: '/settings', label: 'Settings', icon: Settings, color: 'text-[var(--co-accent)]' }
] as const;

export function AppLayout({
  userName,
  isAdmin = false,
  onLogout,
  children
}: {
  userName?: string;
  isAdmin?: boolean;
  onLogout?: () => void;
  children: ReactNode;
}): ReactElement {
  const { pathname } = useLocation();

  return (
    <div className="co-app-canvas flex min-h-screen flex-col text-[var(--co-text-primary)]">
      <header className="co-header-bar sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              to="/dashboard"
              className="flex items-center gap-2.5 font-mono text-base font-bold tracking-wider text-white uppercase"
            >
              <span className="co-brand-pill flex h-9 w-9 items-center justify-center">
                <Code2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <span>CODEORBIT_</span>
            </Link>
            <LiveSysClock />
          </div>

          <nav aria-label="Primary" className="flex flex-wrap items-center gap-1.5">
            {NAV_ITEMS.map(({ to, label, icon: Icon, color }) => {
              const active = pathname === to || pathname.startsWith(`${to}/`);
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 border px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.06em] transition ${
                    active
                      ? 'co-nav-active'
                      : 'border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 ${active ? color : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </Link>
              );
            })}
            {isAdmin ? (
              <Link
                to="/admin"
                aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
                className={`inline-flex items-center gap-2 border px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.06em] transition ${
                  pathname.startsWith('/admin')
                    ? 'co-nav-active'
                    : 'border-transparent text-[var(--co-accent-secondary)] hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)]'
                }`}
              >
                <Shield className="h-4 w-4" aria-hidden="true" />
                <span>Admin</span>
              </Link>
            ) : null}
          </nav>

          <div className="flex items-center gap-2.5">
            <ThemeSwitcher />
            {userName ? (
              <span className="hidden border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-3 py-1.5 font-mono text-xs font-semibold uppercase tracking-wide text-slate-200 md:inline">
                {userName}
              </span>
            ) : null}
            {onLogout ? (
              <Button
                variant="ghost"
                className="px-3 py-1.5 text-xs"
                onClick={onLogout}
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Exit</span>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">{children}</main>

      <footer className="mt-auto border-t border-[var(--co-border)] bg-[var(--co-bg-surface)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 font-mono text-xs tracking-[0.12em] text-slate-400 uppercase">
          <span className="font-bold text-[var(--co-accent)]">&gt; ACCESS GRANTED_</span>
          <span>CODEORBIT IDE // FIRECRACKER CLOUD WORKBENCH</span>
        </div>
      </footer>
    </div>
  );
}

/**
 * Full-bleed IDE WorkspaceLayout shell respecting the active developer color theme.
 */
export function WorkspaceLayout({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--co-bg-canvas)] text-[var(--co-text-primary)]">
      <main className="flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
