import { Code2, LogOut } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from './Primitives';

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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0b1020] px-4 py-10">
      <Link to="/" className="mb-6 flex items-center gap-2 text-lg font-bold text-slate-100">
        <Code2 className="h-6 w-6 text-sky-400" aria-hidden="true" />
        <span>CodeOrbit IDE</span>
      </Link>
      <main className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-xl">
        <h1 className="text-xl font-bold text-slate-100">{title}</h1>
        <p className="mt-1 text-sm text-slate-400">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}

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
  return (
    <div className="min-h-screen bg-[#0b1020] text-slate-100">
      <header className="border-b border-slate-800 bg-slate-950/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/dashboard" className="flex items-center gap-2 font-bold text-slate-100">
            <Code2 className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <span>CodeOrbit</span>
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-3">
            <Link to="/dashboard" className="text-sm text-slate-300 hover:text-white">
              Dashboard
            </Link>
            <Link to="/practice" className="text-sm text-slate-300 hover:text-white">
              DSA Practice
            </Link>
            <Link to="/docs" className="text-sm text-slate-300 hover:text-white">
              Docs Hub
            </Link>
            <Link to="/analytics" className="text-sm text-slate-300 hover:text-white">
              Analytics
            </Link>
            <Link to="/extensions" className="text-sm text-slate-300 hover:text-white">
              Extensions
            </Link>
            <Link to="/settings" className="text-sm text-slate-300 hover:text-white">
              Settings
            </Link>
            {isAdmin ? (
              <Link to="/admin" className="text-sm font-medium text-sky-400 hover:text-sky-300">
                Admin
              </Link>
            ) : null}
            {userName ? <span className="text-sm text-slate-400">{userName}</span> : null}
            {onLogout ? (
              <Button variant="ghost" onClick={onLogout} aria-label="Sign out">
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </Button>
            ) : null}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </div>
  );
}

/**
 * Empty WorkspaceLayout shell ready for Phase 2 Monaco IDE & Explorer plug-in.
 */
export function WorkspaceLayout({ children }: { children: ReactNode }): ReactElement {
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0b1020] text-slate-100">
      <main className="flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
