import type { GitHubRepoSummaryDto, ProjectLanguage, TemplateId } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  GitBranch,
  Lock,
  MailCheck,
  ShieldAlert,
  Smartphone,
  Trash2
} from 'lucide-react';
import { type FormEvent, type ReactElement, useState } from 'react';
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
import { AppLayout } from '../../shared-ui/Layouts';
import { Button, Card, EmptyState, ErrorState, Input } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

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

export function DashboardPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [confirmSelfId, setConfirmSelfId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showGitHubImport, setShowGitHubImport] = useState(false);
  const [importingRepoName, setImportingRepoName] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateId>('node-starter');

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
      setProjectName('');
      setShowCreateForm(false);
      pushToast(`Project "${res.project.name}" created.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigate(`/workspace/${res.project.id}`);
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not create project.', 'error');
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

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    const tpl = templatesQuery.data?.templates.find((t) => t.id === selectedTemplate);
    const language: ProjectLanguage = tpl?.language ?? 'javascript';
    createProjectMutation.mutate({
      name: projectName.trim() || 'Untitled Project',
      language,
      template: selectedTemplate,
      visibility: 'private'
    });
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
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-white">Welcome{user ? `, ${user.name}` : ''}</h1>
            <p className="mt-1 text-sm text-slate-400">
              {user?.email} · Timezone: {user?.timezone ?? 'UTC'} · Source storage:{' '}
              <span className="text-slate-200">
                {formatBytes(usedBytes)} / {formatBytes(limitBytes)} ({usedPct}%)
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setShowCreateForm((v) => !v)}>
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
              <span>New Project</span>
            </Button>
            <Button variant="secondary" onClick={() => setShowGitHubImport((v) => !v)}>
              <GitBranch className="h-4 w-4" aria-hidden="true" />
              <span>Import from GitHub</span>
            </Button>
            <Button variant="secondary" onClick={() => void handleLogout(true)}>
              Sign out all devices
            </Button>
          </div>
        </section>

        {user && !user.emailVerified ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-4"
          >
            <div className="flex items-center gap-3 text-sm text-amber-200">
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                Your email is not verified yet. Check your inbox for the verification link.
              </span>
            </div>
            <Button variant="secondary" onClick={() => void handleResendVerification()}>
              Resend link
            </Button>
          </div>
        ) : user ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-950/40 px-3 py-1 text-xs font-medium text-emerald-300">
            <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Email verified</span>
          </div>
        ) : null}

        {showGitHubImport ? (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <GitBranch className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span>Import from GitHub</span>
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
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-sm text-slate-300">
                <span>Connect your GitHub account to import any repository into CodeOrbit.</span>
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
                  Connect GitHub
                </Button>
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-emerald-300">
                  Connected as @{githubConnQuery.data.connection.username}
                </p>
                {githubReposQuery.isLoading ? (
                  <DelayedSkeleton lines={3} />
                ) : (githubReposQuery.data?.repos.length ?? 0) === 0 ? (
                  <p className="text-xs text-slate-400">No GitHub repositories found.</p>
                ) : (
                  <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                    {(githubReposQuery.data?.repos ?? []).map((repoItem) => (
                      <div
                        key={repoItem.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                            <span className="truncate">{repoItem.fullName}</span>
                            {repoItem.private ? (
                              <Lock className="h-3 w-3 shrink-0 text-amber-400" />
                            ) : null}
                          </div>
                          <p className="mt-0.5 truncate text-slate-400">
                            {repoItem.defaultBranch} · {Math.max(1, repoItem.sizeKb)} KB
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          className="shrink-0 px-2.5 py-1 text-xs"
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

        {showCreateForm ? (
          <Card>
            <h2 className="text-base font-semibold text-white">Create New Project</h2>
            <form onSubmit={handleCreateSubmit} className="mt-4 grid gap-4 sm:grid-cols-3">
              <Input
                id="new-project-name"
                label="Project name"
                placeholder="e.g. Two Sum Playground"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
              />
              <div className="space-y-1.5">
                <label
                  htmlFor="new-project-template"
                  className="block text-sm font-medium text-slate-200"
                >
                  Starter template
                </label>
                <select
                  id="new-project-template"
                  value={selectedTemplate}
                  onChange={(e) => setSelectedTemplate(e.target.value as TemplateId)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  {(templatesQuery.data?.templates ?? []).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({formatProjectLanguage(tpl.language)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <Button type="submit" disabled={createProjectMutation.isPending}>
                  {createProjectMutation.isPending ? 'Creating...' : 'Create & Open'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setShowCreateForm(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </Card>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-3">
          <ErrorBoundary label="Projects panel">
            <Card className="lg:col-span-2">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">Your Projects</h2>
                <span className="text-xs text-slate-400">
                  {projectsQuery.data?.projects.length ?? 0} active
                </span>
              </div>
              <div className="mt-4 space-y-3">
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
                ) : (projectsQuery.data?.projects.length ?? 0) === 0 ? (
                  <EmptyState
                    title="No projects yet"
                    description="Create your first project from a starter template to launch the Monaco workspace."
                    action={
                      <Button onClick={() => setShowCreateForm(true)}>
                        <FolderPlus className="h-4 w-4" aria-hidden="true" />
                        <span>Create Project</span>
                      </Button>
                    }
                  />
                ) : (
                  projectsQuery.data?.projects.map((proj) => (
                    <div
                      key={proj.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
                    >
                      <div>
                        <Link
                          to={`/workspace/${proj.id}`}
                          className="text-sm font-semibold text-sky-300 hover:underline"
                        >
                          {proj.name}
                        </Link>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {formatProjectLanguage(proj.language)} · {proj.template} ·{' '}
                          {formatBytes(proj.storageBytes)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          to={`/workspace/${proj.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-medium text-slate-950 hover:bg-sky-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Open IDE</span>
                        </Link>
                        <Button
                          variant="ghost"
                          className="px-2 py-1.5 text-xs"
                          aria-label={`Duplicate ${proj.name}`}
                          onClick={() => duplicateMutation.mutate(proj.id)}
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <a
                          href={getProjectExportUrl(proj.id)}
                          className="inline-flex items-center rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
                          aria-label={`Export ${proj.name} as ZIP`}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                        <Button
                          variant="ghost"
                          className="px-2 py-1.5 text-xs"
                          aria-label={`Archive ${proj.name}`}
                          onClick={() => archiveMutation.mutate(proj.id)}
                        >
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          className="px-2 py-1.5 text-xs text-red-400 hover:text-red-300"
                          aria-label={`Delete ${proj.name}`}
                          onClick={() => deleteMutation.mutate(proj.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </ErrorBoundary>

          <ErrorBoundary label="Active sessions">
            <Card>
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">Active Sessions</h2>
                <Smartphone className="h-4 w-4 text-sky-400" aria-hidden="true" />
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
                      className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-200">
                          {session.isCurrent ? 'Current device' : 'Other session'}
                        </span>
                        {session.isCurrent ? (
                          <span className="rounded bg-sky-500/20 px-2 py-0.5 text-[11px] text-sky-300">
                            Active
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 truncate text-slate-400" title={session.userAgent}>
                        {session.userAgent}
                      </p>
                      <p className="mt-0.5 text-slate-500">IP: {session.ip}</p>
                      <div className="mt-2">
                        {confirmSelfId === session.id ? (
                          <div className="flex items-center gap-2">
                            <Button
                              variant="danger"
                              className="px-2.5 py-1 text-xs"
                              onClick={() =>
                                revokeMutation.mutate({ id: session.id, confirmSelf: true })
                              }
                            >
                              Confirm sign out
                            </Button>
                            <Button
                              variant="ghost"
                              className="px-2.5 py-1 text-xs"
                              onClick={() => setConfirmSelfId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            className="px-2 py-1 text-xs text-red-300 hover:text-red-200"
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
    </AppLayout>
  );
}
