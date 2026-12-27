import type { GitHubRepoSummaryDto, ProjectLanguage, TemplateId } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowUpRight,
  Box,
  Copy,
  Download,
  GitBranch,
  Lock,
  MailCheck,
  Plus,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2
} from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/apiClient';
import { fetchSessions, resendVerificationEmail, revokeUserSession } from '../../services/authApi';
import {
  fetchGitHubConnection,
  fetchGitHubRepos,
  importGitHubRepo,
  startGitHubOAuth
} from '../../services/devtoolsApi';
import {
  createProject,
  deleteProject,
  duplicateProject,
  fetchProjects,
  fetchTemplates,
  getProjectExportUrl,
  updateProject
} from '../../services/workspaceApi';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { ErrorBoundary } from '../../shared-ui/ErrorBoundary';
import { LanguageBadge, getTemplateColorStyle } from '../../shared-ui/LanguageBadge';
import { AppLayout } from '../../shared-ui/Layouts';
import { Button, Card, EmptyState, ErrorState } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';
import { CreateSandboxModal } from './CreateSandboxModal';

const LANGUAGE_LABELS: Record<string, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  python: 'Python',
  java: 'Java',
  cpp: 'C++',
  html: 'HTML / Web'
};

function formatProjectLanguage(lang: string): string {
  return LANGUAGE_LABELS[lang.toLowerCase()] ?? lang;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRelativeTime(isoDate: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function DashboardPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [confirmSelfId, setConfirmSelfId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showGitHubImport, setShowGitHubImport] = useState(false);
  const [importingRepoName, setImportingRepoName] = useState<string | null>(null);
  const [workspaceSearch, setWorkspaceSearch] = useState('');

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: () => fetchProjects(false)
  });

  const templatesQuery = useQuery({
    queryKey: ['templates'],
    queryFn: fetchTemplates,
    staleTime: 5 * 60_000
  });

  const sessionsQuery = useQuery({
    queryKey: ['auth', 'sessions'],
    queryFn: fetchSessions
  });

  const githubConnQuery = useQuery({
    queryKey: ['github-connection'],
    queryFn: fetchGitHubConnection,
    enabled: showGitHubImport
  });

  const githubReposQuery = useQuery({
    queryKey: ['github-repos'],
    queryFn: fetchGitHubRepos,
    enabled: showGitHubImport && Boolean(githubConnQuery.data?.connection.connected),
    staleTime: 60_000
  });

  const templatesById = useMemo(
    () => new Map((templatesQuery.data?.templates ?? []).map((t) => [t.id, t])),
    [templatesQuery.data?.templates]
  );

  const filteredProjects = useMemo(() => {
    const list = projectsQuery.data?.projects ?? [];
    const q = workspaceSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.language.toLowerCase().includes(q) ||
        p.template.toLowerCase().includes(q)
    );
  }, [projectsQuery.data?.projects, workspaceSearch]);

  const importRepoMutation = useMutation({
    mutationFn: (repo: GitHubRepoSummaryDto) => {
      setImportingRepoName(repo.fullName);
      return importGitHubRepo({ owner: repo.owner, repo: repo.name, branch: repo.defaultBranch });
    },
    onSuccess: (res) => {
      setImportingRepoName(null);
      setShowGitHubImport(false);
      pushToast(`Imported "${res.project.name}" (${res.importedCount} files).`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigate(`/workspace/${res.project.id}`);
    },
    onError: (err) => {
      setImportingRepoName(null);
      pushToast(err instanceof ApiClientError ? err.message : 'GitHub import failed.', 'error');
    }
  });

  const createProjectMutation = useMutation({
    mutationFn: createProject,
    onSuccess: (res) => {
      setShowCreateModal(false);
      pushToast(`Sandbox "${res.project.name}" created.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigate(`/workspace/${res.project.id}`);
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not create sandbox.', 'error');
    }
  });

  const duplicateMutation = useMutation({
    mutationFn: duplicateProject,
    onSuccess: (res) => {
      pushToast(`Duplicated as "${res.project.name}".`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Duplicate failed.', 'error');
    }
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => updateProject(id, { archived: true }),
    onSuccess: () => {
      pushToast('Project archived.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Archive failed.', 'error');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: deleteProject,
    onSuccess: () => {
      pushToast('Project deleted and storage quota released.', 'info');
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Delete failed.', 'error');
    }
  });

  const revokeMutation = useMutation({
    mutationFn: ({ id, confirmSelf }: { id: string; confirmSelf: boolean }) =>
      revokeUserSession(id, confirmSelf),
    onSuccess: (res) => {
      setConfirmSelfId(null);
      if (res.revokedCurrent) {
        pushToast('Current session signed out.', 'info');
        navigate('/login', { replace: true });
      } else {
        pushToast('Session revoked.', 'success');
        void queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
      }
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not revoke session.', 'error');
    }
  });

  const handleLogout = async (all = false) => {
    try {
      await logoutMutation.mutateAsync(all);
      pushToast(all ? 'Signed out from all devices.' : 'Signed out.', 'info');
      navigate('/login', { replace: true });
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Sign-out failed.', 'error');
    }
  };

  const handleCreateFromModal = (payload: {
    name: string;
    language: ProjectLanguage;
    template: TemplateId;
    visibility: 'private' | 'public';
  }) => {
    createProjectMutation.mutate(payload);
  };

  const handleResendVerification = async () => {
    if (!user) return;
    try {
      const res = await resendVerificationEmail(user.email);
      pushToast(res.message, 'info');
    } catch (err) {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not resend email.', 'error');
    }
  };

  const usedBytes = projectsQuery.data?.storageUsedBytes ?? 0;
  const limitBytes = projectsQuery.data?.storageLimitBytes ?? 25 * 1024 * 1024;
  const usedPct = Math.min(100, Math.round((usedBytes / Math.max(1, limitBytes)) * 100));

  return (
    <AppLayout
      userName={user?.name}
      isAdmin={user?.role === 'admin'}
      onLogout={() => void handleLogout(false)}
    >
      <div className="space-y-6">
        {/* /01 WORKSPACE CONTROL HEADER */}
        <section className="co-corner-frame border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="co-section-tag">/01 WORKSPACE_CONTROL</span>
                {user?.emailVerified ? (
                  <span className="inline-flex items-center gap-1.5 border border-[var(--co-accent)]/50 bg-[var(--co-accent)]/10 px-2.5 py-0.5 font-mono text-xs font-bold uppercase text-[var(--co-accent)]">
                    <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>VERIFIED</span>
                  </span>
                ) : null}
              </div>
              <h1 className="co-font-display mt-2 break-words text-2xl font-bold uppercase tracking-tight text-white sm:text-4xl">
                WELCOME{user ? `, ${user.name}` : ''}
              </h1>
              <p className="mt-1.5 break-all font-mono text-xs text-slate-300 sm:text-sm">
                {user?.email} · TZ: {user?.timezone ?? 'UTC'}
              </p>
            </div>

            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:gap-2.5">
              <div className="relative w-full sm:w-56 md:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  aria-label="Search in workspace"
                  placeholder="SEARCH_SANDBOXES..."
                  value={workspaceSearch}
                  onChange={(e) => setWorkspaceSearch(e.target.value)}
                  className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] py-2.5 pl-9 pr-3 font-mono text-sm text-white placeholder:text-slate-500 focus:border-[var(--co-accent)] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
                <Button className="w-full sm:w-auto" onClick={() => setShowCreateModal(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>CREATE</span>
                </Button>
                <Button
                  variant="secondary"
                  className="w-full sm:w-auto"
                  onClick={() => setShowGitHubImport((v) => !v)}
                >
                  <GitBranch className="h-4 w-4" aria-hidden="true" />
                  <span>IMPORT GITHUB</span>
                </Button>
                <Button
                  variant="ghost"
                  className="col-span-2 w-full sm:col-span-1 sm:w-auto"
                  onClick={() => void handleLogout(true)}
                >
                  SIGN OUT ALL
                </Button>
              </div>
            </div>
          </div>

          {/* Storage Quota Telemetry Bar */}
          <div className="mt-5 border-t border-[var(--co-border)] pt-3.5">
            <div className="flex items-center justify-between font-mono text-xs uppercase tracking-[0.12em] text-slate-300">
              <span>STORAGE_QUOTA</span>
              <span className="font-semibold text-white">
                {formatBytes(usedBytes)} / {formatBytes(limitBytes)} ({usedPct}%)
              </span>
            </div>
            <div className="mt-2 h-2 w-full border border-[var(--co-border)] bg-[var(--co-bg-canvas)]">
              <div
                className="h-full bg-[var(--co-accent)]"
                style={{ width: `${Math.max(2, usedPct)}%` }}
              />
            </div>
          </div>
        </section>

        {/* /02 QUICK LAUNCH POPULAR FRAMEWORKS MATRIX */}
        {(templatesQuery.data?.templates ?? []).length > 0 ? (
          <section aria-label="Quick create templates">
            <div className="mb-3 flex items-center justify-between">
              <span className="co-section-tag">/02 QUICK_LAUNCH_RUNTIMES</span>
              <button
                type="button"
                onClick={() => setShowCreateModal(true)}
                className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--co-accent)] hover:underline"
              >
                BROWSE ALL {templatesQuery.data?.templates.length} TEMPLATES ↗
              </button>
            </div>
            <div className="grid gap-px border border-[var(--co-border-strong)] bg-[var(--co-border)] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {(templatesQuery.data?.templates ?? [])
                .filter((t) => t.popular)
                .slice(0, 6)
                .map((tpl) => {
                  const tplStyle = getTemplateColorStyle(tpl.id, tpl.language);
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={createProjectMutation.isPending}
                      onClick={() =>
                        handleCreateFromModal({
                          name: `${tpl.id}-app`,
                          language: tpl.language,
                          template: tpl.id,
                          visibility: 'private'
                        })
                      }
                      className="group flex items-center gap-3 bg-[var(--co-bg-surface)] px-3.5 py-3.5 text-left transition hover:bg-[var(--co-bg-elevated)]"
                    >
                      <span
                        className={`border px-2 py-1 font-mono text-xs font-bold uppercase ${tplStyle.badgeClass}`}
                      >
                        {tpl.badge}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-bold text-white group-hover:text-[var(--co-accent)]">
                          {tpl.name}
                        </p>
                        <p className="truncate font-mono text-xs text-slate-400">
                          {tpl.defaultPort ? `PORT :${tpl.defaultPort}` : tpl.runtime.toUpperCase()}
                        </p>
                      </div>
                    </button>
                  );
                })}
            </div>
          </section>
        ) : null}

        {user && !user.emailVerified ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 border border-amber-500/60 bg-amber-950/30 p-4"
          >
            <div className="flex items-center gap-3 font-mono text-xs text-amber-200">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                Your email is not verified yet. Check your inbox for the verification link.
              </span>
            </div>
            <Button variant="secondary" onClick={() => void handleResendVerification()}>
              Resend Link
            </Button>
          </div>
        ) : null}

        {showGitHubImport ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--co-border)] pb-3">
              <h2 className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-white">
                <GitBranch className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                <span>// IMPORT FROM GITHUB</span>
              </h2>
              <Button variant="ghost" onClick={() => setShowGitHubImport(false)}>
                Close
              </Button>
            </div>
            {githubConnQuery.isLoading ? (
              <div className="mt-3">
                <DelayedSkeleton lines={2} />
              </div>
            ) : !githubConnQuery.data?.connection.connected ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-4 text-xs text-slate-300">
                <span>Connect your GitHub account to import any repository into CodeArena.</span>
                <Button
                  onClick={async () => {
                    try {
                      const { authUrl } = await startGitHubOAuth();
                      if (authUrl.includes('client_id=unconfigured')) {
                        pushToast(
                          'Configure GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on the server first.',
                          'info'
                        );
                        return;
                      }
                      window.location.href = authUrl;
                    } catch (err) {
                      pushToast(
                        err instanceof ApiClientError
                          ? err.message
                          : 'Unable to start GitHub OAuth.',
                        'error'
                      );
                    }
                  }}
                >
                  Connect GitHub ↗
                </Button>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <p className="font-mono text-xs text-[var(--co-accent)]">
                  CONNECTED AS @{githubConnQuery.data.connection.username}
                </p>
                {githubReposQuery.isLoading ? (
                  <DelayedSkeleton lines={3} />
                ) : (githubReposQuery.data?.repos.length ?? 0) === 0 ? (
                  <p className="font-mono text-xs text-slate-400">No GitHub repositories found.</p>
                ) : (
                  <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                    {(githubReposQuery.data?.repos ?? []).map((repoItem) => (
                      <div
                        key={repoItem.id}
                        className="flex items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-100">
                            <span className="truncate">{repoItem.fullName}</span>
                            {repoItem.private ? (
                              <Lock className="h-3 w-3 shrink-0 text-amber-400" />
                            ) : null}
                          </div>
                          <p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                            {repoItem.defaultBranch} · {Math.max(1, repoItem.sizeKb)} KB
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          className="shrink-0 px-2.5 py-1 text-[11px]"
                          disabled={importRepoMutation.isPending}
                          onClick={() => importRepoMutation.mutate(repoItem)}
                        >
                          {importingRepoName === repoItem.fullName ? 'Importing...' : 'Import'}
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* /03 RECENT SANDBOXES */}
          <ErrorBoundary label="Projects panel">
            <Card className="min-w-0 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-[var(--co-border)] pb-3.5">
                <div>
                  <span className="co-section-tag">/03 RECENT_SANDBOXES</span>
                  <h2 className="mt-1 font-mono text-base font-bold uppercase tracking-wider text-white">
                    Active Projects
                  </h2>
                </div>
                <span className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-1 font-mono text-xs font-bold uppercase text-slate-200">
                  {filteredProjects.length} ACTIVE
                </span>
              </div>
              <div className="mt-4">
                {projectsQuery.isLoading ? (
                  <DelayedSkeleton lines={4} />
                ) : projectsQuery.isError ? (
                  <ErrorState
                    message={
                      projectsQuery.error instanceof ApiClientError
                        ? projectsQuery.error.message
                        : 'Could not load projects.'
                    }
                    onRetry={() => void projectsQuery.refetch()}
                  />
                ) : filteredProjects.length === 0 ? (
                  <EmptyState
                    title={workspaceSearch ? 'No matching sandboxes' : 'No sandboxes yet'}
                    description={
                      workspaceSearch
                        ? `No project matched "${workspaceSearch}".`
                        : 'Launch React, Next.js, Vue, Express, FastAPI, Python, Java, or C++ in one click.'
                    }
                    action={
                      <Button onClick={() => setShowCreateModal(true)}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>Create Sandbox</span>
                      </Button>
                    }
                  />
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2">
                    {filteredProjects.map((proj) => {
                      const tplMeta = templatesById.get(proj.template);
                      const colorStyle = getTemplateColorStyle(proj.template, proj.language);
                      return (
                        <div
                          key={proj.id}
                          className="relative flex min-w-0 flex-col justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-4 transition hover:border-[var(--co-accent)] sm:p-5"
                        >
                          <span
                            aria-hidden="true"
                            className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${colorStyle.accentBarClass}`}
                          />
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <LanguageBadge
                                  language={proj.language}
                                  templateId={proj.template}
                                  customLabel={
                                    tplMeta?.badge ?? formatProjectLanguage(proj.language)
                                  }
                                />
                                <Link
                                  to={`/workspace/${proj.id}`}
                                  className="truncate font-mono text-base font-bold text-white hover:text-[var(--co-accent)]"
                                >
                                  {proj.name}
                                </Link>
                              </div>
                              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs uppercase text-slate-400">
                                <Box className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>VM</span>
                              </span>
                            </div>
                            <p className="mt-2.5 font-mono text-xs text-slate-400">
                              {tplMeta?.name ?? proj.template} · {formatBytes(proj.storageBytes)} ·{' '}
                              {formatRelativeTime(proj.updatedAt)}
                            </p>
                          </div>

                          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--co-border)] pt-3.5">
                            <Link
                              to={`/workspace/${proj.id}`}
                              className="co-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
                            >
                              <span>OPEN IDE</span>
                              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                            </Link>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                className="px-2.5 py-2 text-xs"
                                aria-label={`Duplicate ${proj.name}`}
                                onClick={() => duplicateMutation.mutate(proj.id)}
                              >
                                <Copy className="h-4 w-4" aria-hidden="true" />
                              </Button>
                              <a
                                href={getProjectExportUrl(proj.id)}
                                className="inline-flex items-center border border-transparent px-2.5 py-2 text-xs text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white"
                                aria-label={`Export ${proj.name} as ZIP`}
                              >
                                <Download className="h-4 w-4" aria-hidden="true" />
                              </a>
                              <Button
                                variant="ghost"
                                className="px-2.5 py-2 text-xs"
                                aria-label={`Archive ${proj.name}`}
                                onClick={() => archiveMutation.mutate(proj.id)}
                              >
                                <Archive className="h-4 w-4" aria-hidden="true" />
                              </Button>
                              <Button
                                variant="ghost"
                                className="px-2.5 py-2 text-xs text-rose-400 hover:text-rose-300"
                                aria-label={`Delete ${proj.name}`}
                                onClick={() => deleteMutation.mutate(proj.id)}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          </ErrorBoundary>

          {/* /04 ACTIVE SESSIONS */}
          <ErrorBoundary label="Active sessions">
            <Card className="min-w-0">
              <div className="flex items-center justify-between border-b border-[var(--co-border)] pb-3.5">
                <div>
                  <span className="co-section-tag">/04 TELEMETRY</span>
                  <h2 className="mt-1 font-mono text-base font-bold uppercase tracking-wider text-white">
                    Active Sessions
                  </h2>
                </div>
                <Smartphone className="h-5 w-5 text-[var(--co-accent)]" aria-hidden="true" />
              </div>
              <div className="mt-4 space-y-3">
                {sessionsQuery.isLoading ? (
                  <DelayedSkeleton lines={3} />
                ) : sessionsQuery.isError ? (
                  <ErrorState
                    message={
                      sessionsQuery.error instanceof ApiClientError
                        ? sessionsQuery.error.message
                        : 'Failed to load sessions.'
                    }
                    onRetry={() => void sessionsQuery.refetch()}
                  />
                ) : (sessionsQuery.data?.sessions.length ?? 0) === 0 ? (
                  <EmptyState
                    title="No active sessions"
                    description="Sign in again to start a session."
                  />
                ) : (
                  sessionsQuery.data?.sessions.map((session) => (
                    <div
                      key={session.id}
                      className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-3.5 font-mono text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-100 uppercase">
                          {session.isCurrent ? 'CURRENT_DEVICE' : 'REMOTE_SESSION'}
                        </span>
                        {session.isCurrent ? (
                          <span className="border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/15 px-2 py-0.5 text-xs font-bold text-[var(--co-accent)]">
                            LIVE
                          </span>
                        ) : null}
                      </div>
                      <p
                        className="mt-1.5 truncate text-xs text-slate-300"
                        title={session.userAgent}
                      >
                        {session.userAgent}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">IP: {session.ip}</p>
                      <div className="mt-2.5">
                        {confirmSelfId === session.id ? (
                          <div className="flex items-center gap-2">
                            <Button
                              variant="danger"
                              className="px-2.5 py-1 text-[11px]"
                              onClick={() =>
                                revokeMutation.mutate({ id: session.id, confirmSelf: true })
                              }
                            >
                              Confirm Exit
                            </Button>
                            <Button
                              variant="ghost"
                              className="px-2.5 py-1 text-[11px]"
                              onClick={() => setConfirmSelfId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            className="px-2 py-1 text-[11px] text-rose-400 hover:text-rose-300"
                            onClick={() => {
                              if (session.isCurrent) {
                                setConfirmSelfId(session.id);
                              } else {
                                revokeMutation.mutate({ id: session.id, confirmSelf: false });
                              }
                            }}
                          >
                            Revoke
                          </Button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </ErrorBoundary>
        </div>
      </div>

      {showCreateModal ? (
        <CreateSandboxModal
          templates={templatesQuery.data?.templates ?? []}
          isSubmitting={createProjectMutation.isPending}
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateFromModal}
        />
      ) : null}
    </AppLayout>
  );
}
