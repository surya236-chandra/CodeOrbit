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
import type { ReactElement, ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from './Primitives';
import { ThemeSwitcher } from './ThemeSwitcher';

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
      <div className="mb-6 flex w-full max-w-md items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 text-lg font-bold text-white">
          <span className="co-brand-pill flex h-8 w-8 items-center justify-center rounded-lg shadow">
            <Code2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>CodeOrbit IDE</span>
        </Link>
        <ThemeSwitcher compact />
      </div>
      <main className="co-surface-card w-full max-w-md rounded-2xl border p-7 shadow-2xl backdrop-blur">
        <h1 className="text-xl font-bold text-white">{title}</h1>
        <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: FolderKanban, color: 'text-sky-400' },
  { to: '/practice', label: 'DSA Practice', icon: Trophy, color: 'text-amber-400' },
  { to: '/docs', label: 'Docs Hub', icon: BookOpen, color: 'text-emerald-400' },
  { to: '/analytics', label: 'Analytics', icon: BarChart3, color: 'text-violet-400' },
  { to: '/extensions', label: 'Extensions', icon: Puzzle, color: 'text-pink-400' },
  { to: '/settings', label: 'Settings', icon: Settings, color: 'text-slate-300' }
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
    <div className="co-app-canvas min-h-screen text-[var(--co-text-primary)]">
      <header className="co-header-bar sticky top-0 z-30 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-2.5">
          <Link to="/dashboard" className="flex items-center gap-2.5 font-bold text-white">
            <span className="co-brand-pill flex h-7 w-7 items-center justify-center rounded-lg shadow-sm">
              <Code2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="tracking-tight">CodeOrbit</span>
          </Link>

          <nav aria-label="Primary" className="flex flex-wrap items-center gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon, color }) => {
              const active = pathname === to || pathname.startsWith(`${to}/`);
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'co-nav-active'
                      : 'border-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? color : 'text-slate-400'}`}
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
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  pathname.startsWith('/admin')
                    ? 'co-nav-active'
                    : 'border-transparent text-sky-400 hover:bg-slate-800/60 hover:text-sky-300'
                }`}
              >
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Admin</span>
              </Link>
            ) : null}
          </nav>

          <div className="flex items-center gap-2">
            <ThemeSwitcher compact />
            {userName ? (
              <span className="hidden rounded-full border border-slate-700/80 bg-slate-900/70 px-2.5 py-1 text-xs text-slate-300 md:inline">
                {userName}
              </span>
            ) : null}
            {onLogout ? (
              <Button
                variant="ghost"
                className="px-2.5 py-1.5 text-xs"
                onClick={onLogout}
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            ) : null}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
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
