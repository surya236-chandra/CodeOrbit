import {
  BarChart3,
  BookOpen,
  Code2,
  FolderKanban,
  LogOut,
  Menu,
  Puzzle,
  Settings,
  Shield,
  Trophy,
  X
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
    <span className="hidden shrink-0 items-center gap-2 whitespace-nowrap border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 font-mono text-xs tracking-widest text-slate-300 2xl:inline-flex">
      <span className="h-2 w-2 shrink-0 bg-[var(--co-accent)]" aria-hidden="true" />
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
    <div className="co-hero-canvas flex min-h-[100dvh] flex-col items-center justify-center px-3 py-6 sm:px-4 sm:py-10">
      <div className="mb-4 flex w-full max-w-lg items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3.5 py-3 sm:mb-5 sm:px-5 sm:py-3.5">
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2 text-sm font-bold tracking-wider text-white uppercase sm:gap-2.5 sm:text-base"
        >
          <span className="co-brand-pill flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9">
            <Code2 className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
          </span>
          <span className="truncate font-mono">CODEARENA_</span>
        </Link>
        <ThemeSwitcher />
      </div>
      <main className="co-surface-card co-corner-frame w-full max-w-lg border p-5 sm:p-8">
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--co-border)] pb-2.5 font-mono text-[11px] tracking-[0.12em] text-slate-400 uppercase sm:text-xs sm:tracking-[0.14em]">
          <span className="text-[var(--co-accent)]">// AUTH_GATEWAY</span>
          <span>TLS_SECURE</span>
        </div>
        <h1 className="co-font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
          {title}
        </h1>
        <p className="mt-2 font-mono text-xs text-slate-300 sm:text-sm">{subtitle}</p>
        <div className="mt-5 sm:mt-6">{children}</div>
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  return (
    <div className="co-app-canvas flex min-h-[100dvh] flex-col text-[var(--co-text-primary)]">
      <header className="co-header-bar sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            <Link
              to="/dashboard"
              className="flex shrink-0 items-center gap-2 whitespace-nowrap font-mono text-sm font-bold tracking-wider text-white uppercase sm:gap-2.5 sm:text-base"
            >
              <span className="co-brand-pill flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9">
                <Code2 className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </span>
              <span>CODEARENA_</span>
            </Link>
            <LiveSysClock />
          </div>

          {/* Desktop Navigation — strictly single-line with zero overlap across 1024px–4K */}
          <nav aria-label="Primary" className="hidden shrink-0 items-center gap-1 lg:flex">
            {NAV_ITEMS.map(({ to, label, icon: Icon, color }) => {
              const active = pathname === to || pathname.startsWith(`${to}/`);
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.05em] transition xl:px-2.5 xl:text-xs ${
                    active
                      ? 'co-nav-active'
                      : 'border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4 ${active ? color : 'text-slate-400'}`}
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
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.05em] transition xl:px-2.5 xl:text-xs ${
                  pathname.startsWith('/admin')
                    ? 'co-nav-active'
                    : 'border-transparent text-[var(--co-accent-secondary)] hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)]'
                }`}
              >
                <Shield className="h-3.5 w-3.5 shrink-0 xl:h-4 xl:w-4" aria-hidden="true" />
                <span>Admin</span>
              </Link>
            ) : null}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeSwitcher compact />
            {userName ? (
              <span className="hidden max-w-[130px] shrink-0 truncate whitespace-nowrap border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2.5 py-1.5 font-mono text-xs font-semibold uppercase tracking-wide text-slate-200 xl:inline">
                {userName}
              </span>
            ) : null}
            {onLogout ? (
              <Button
                variant="ghost"
                className="shrink-0 whitespace-nowrap px-2.5 py-1.5 text-xs"
                onClick={onLogout}
                aria-label="Sign out"
              >
                <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Exit</span>
              </Button>
            ) : null}
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] text-slate-200 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] lg:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Responsive Mobile & Tablet Navigation Drawer */}
        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-3 lg:hidden"
          >
            {userName ? (
              <div className="mb-2.5 flex items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-2 font-mono text-xs uppercase text-slate-300">
                <span className="text-[var(--co-accent)]">// OPERATOR</span>
                <span className="truncate font-bold text-white">{userName}</span>
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {NAV_ITEMS.map(({ to, label, icon: Icon, color }) => {
                const active = pathname === to || pathname.startsWith(`${to}/`);
                return (
                  <Link
                    key={to}
                    to={to}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2 border px-3 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.06em] transition ${
                      active
                        ? 'co-nav-active'
                        : 'border-[var(--co-border)] bg-[var(--co-bg-surface)] text-slate-200 hover:border-[var(--co-accent)] hover:text-white'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${active ? color : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{label}</span>
                  </Link>
                );
              })}
              {isAdmin ? (
                <Link
                  to="/admin"
                  aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-2 border px-3 py-2.5 font-mono text-xs font-semibold uppercase tracking-[0.06em] transition ${
                    pathname.startsWith('/admin')
                      ? 'co-nav-active'
                      : 'border-[var(--co-border)] bg-[var(--co-bg-surface)] text-[var(--co-accent-secondary)] hover:border-[var(--co-accent)]'
                  }`}
                >
                  <Shield className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Admin</span>
                </Link>
              ) : null}
            </div>
          </nav>
        ) : null}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-4 sm:py-8">{children}</main>

      <footer className="mt-auto border-t border-[var(--co-border)] bg-[var(--co-bg-surface)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-3 font-mono text-[11px] tracking-[0.1em] text-slate-400 uppercase sm:px-4 sm:text-xs sm:tracking-[0.12em]">
          <span className="font-bold text-[var(--co-accent)]">&gt; ACCESS GRANTED_</span>
          <span>CODEARENA IDE // FIRECRACKER CLOUD WORKBENCH</span>
        </div>
      </footer>
    </div>
  );
}

/**
 * Full-bleed IDE WorkspaceLayout shell respecting the active developer color theme and mobile dynamic viewport height.
 */
export function WorkspaceLayout({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--co-bg-canvas)] text-[var(--co-text-primary)]">
      <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
