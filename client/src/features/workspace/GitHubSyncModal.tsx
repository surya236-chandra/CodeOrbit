import type { GitHubRepoSummaryDto, SecretFinding } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  GitBranch,
  Lock,
  ShieldAlert,
  Unlink,
  Upload,
  X
} from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiClientError } from '../../services/apiClient';
import {
  commitAndPushProject,
  disconnectGitHub,
  fetchGitHubConnection,
  fetchGitHubRepos,
  importGitHubRepo,
  scanProjectSecrets,
  startGitHubOAuth
} from '../../services/devtoolsApi';
import { fetchFeatureFlags } from '../../services/executionApi';
import { Button } from '../../shared-ui/Primitives';
import { Select } from '../../shared-ui/Select';
import { useToast } from '../../shared-ui/ToastProvider';

type ModalTab = 'push' | 'import';

export function GitHubSyncModal({
  projectId,
  onClose
}: {
  projectId: string;
  onClose: () => void;
}): ReactElement {
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<ModalTab>('push');
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [confirmPush, setConfirmPush] = useState(false);
  const [acknowledgeSecrets, setAcknowledgeSecrets] = useState(false);
  const [findings, setFindings] = useState<SecretFinding[]>([]);
  const [gitignored, setGitignored] = useState<string[]>([]);
  const [lastCommitUrl, setLastCommitUrl] = useState<string | null>(null);
  const [repoFilter, setRepoFilter] = useState('');
  const [importingFullName, setImportingFullName] = useState<string | null>(null);

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });
  const connQuery = useQuery({
    queryKey: ['github-connection'],
    queryFn: fetchGitHubConnection
  });

  const conn = connQuery.data?.connection;
  const oauthConfigured = connQuery.data?.oauthConfigured ?? true;

  const reposQuery = useQuery({
    queryKey: ['github-repos'],
    queryFn: fetchGitHubRepos,
    enabled: Boolean(conn?.connected),
    staleTime: 60_000
  });

  const repos = useMemo<GitHubRepoSummaryDto[]>(
    () => reposQuery.data?.repos ?? [],
    [reposQuery.data?.repos]
  );

  const filteredRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) => r.fullName.toLowerCase().includes(q) || (r.description ?? '').toLowerCase().includes(q)
    );
  }, [repoFilter, repos]);

  const disconnectMutation = useMutation({
    mutationFn: disconnectGitHub,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['github-connection'] });
      void queryClient.invalidateQueries({ queryKey: ['github-repos'] });
      pushToast('Disconnected GitHub account.', 'info');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Disconnect failed.', 'error');
    }
  });

  const scanMutation = useMutation({
    mutationFn: () => scanProjectSecrets(projectId),
    onSuccess: (res) => {
      setFindings(res.findings);
      setGitignored(res.gitignoredFiles);
      pushToast(
        res.findings.length === 0
          ? 'Secret scan passed — zero leaked keys detected.'
          : `Found ${res.findings.length} potential secret(s) in workspace.`,
        res.findings.length === 0 ? 'success' : 'error'
      );
    }
  });

  const pushMutation = useMutation({
    mutationFn: () =>
      commitAndPushProject(projectId, {
        owner: owner.trim(),
        repo: repo.trim(),
        branch: branch.trim() || undefined,
        commitMessage: commitMessage.trim(),
        confirmPush,
        acknowledgeSecrets
      }),
    onSuccess: (res) => {
      setLastCommitUrl(res.htmlUrl);
      pushToast(`Pushed commit ${res.commitSha.slice(0, 7)} to ${res.branch}.`, 'success');
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === 'SECRET_DETECTED') {
        const details = err.details as { findings?: SecretFinding[] } | undefined;
        if (details?.findings) setFindings(details.findings);
      }
      pushToast(err instanceof ApiClientError ? err.message : 'GitHub push failed.', 'error');
    }
  });

  const importMutation = useMutation({
    mutationFn: async (target: GitHubRepoSummaryDto) => {
      setImportingFullName(target.fullName);
      return importGitHubRepo({
        owner: target.owner,
        repo: target.name,
        branch: target.defaultBranch
      });
    },
    onSuccess: (res) => {
      setImportingFullName(null);
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      pushToast(`Imported ${res.importedCount} file(s) into "${res.project.name}".`, 'success');
      onClose();
      navigate(`/workspace/${res.project.id}`);
    },
    onError: (err) => {
      setImportingFullName(null);
      pushToast(err instanceof ApiClientError ? err.message : 'GitHub import failed.', 'error');
    }
  });

  const pushEnabled = featuresQuery.data?.FEATURE_GITHUB_PUSH ?? false;

  const handleSelectPushRepo = (fullName: string) => {
    const picked = repos.find((r) => r.fullName === fullName);
    if (!picked) return;
    setOwner(picked.owner);
    setRepo(picked.name);
    setBranch(picked.defaultBranch);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GitHub Sync"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="co-corner-frame max-h-[92dvh] w-full max-w-xl overflow-y-auto border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 text-sm shadow-2xl sm:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--co-border)] pb-3 font-mono">
          <h2 className="flex items-center gap-2 font-bold uppercase text-white">
            <GitBranch className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
            <span>GitHub Connect, Import &amp; Push</span>
          </h2>
          <button
            type="button"
            aria-label="Close GitHub sync"
            onClick={onClose}
            className="text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Connection Status Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3 py-2.5 font-mono text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`h-2 w-2 ${conn?.connected ? 'bg-[var(--co-accent)]' : 'bg-amber-400'}`}
              />
              <span>
                {conn?.connected
                  ? `Connected as @${conn.username}`
                  : conn?.status === 'needs_reauth'
                    ? 'GitHub token expired — reconnect required'
                    : 'GitHub account not connected'}
              </span>
            </div>
            {conn?.connected ? (
              <Button
                variant="ghost"
                className="px-2.5 py-1 text-xs text-red-300 hover:text-red-200"
                disabled={disconnectMutation.isPending}
                onClick={() => disconnectMutation.mutate()}
              >
                <Unlink className="h-3 w-3" aria-hidden="true" />
                <span>Disconnect</span>
              </Button>
            ) : (
              <Button
                variant="primary"
                className="px-2.5 py-1 text-xs"
                onClick={async () => {
                  try {
                    const { authUrl } = await startGitHubOAuth();
                    if (authUrl.includes('client_id=unconfigured')) {
                      pushToast(
                        'Configure GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET on the server to enable GitHub OAuth.',
                        'info'
                      );
                      return;
                    }
                    window.location.href = authUrl;
                  } catch (err) {
                    pushToast(
                      err instanceof ApiClientError ? err.message : 'Unable to start GitHub OAuth.',
                      'error'
                    );
                  }
                }}
              >
                Connect GitHub
              </Button>
            )}
          </div>

          {!oauthConfigured ? (
            <div className="flex items-center gap-2 border border-amber-500/60 bg-amber-950/50 p-3 font-mono text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                GitHub OAuth app credentials (<code>GITHUB_CLIENT_ID</code> /{' '}
                <code>GITHUB_CLIENT_SECRET</code>) are not configured on the backend yet.
              </span>
            </div>
          ) : null}

          {/* Mode Tabs */}
          <div className="flex items-center gap-1 border-b border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('push')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 font-medium ${
                activeTab === 'push'
                  ? 'border-sky-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Scan & Push</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('import')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 font-medium ${
                activeTab === 'import'
                  ? 'border-sky-400 text-white'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import Repository</span>
            </button>
          </div>

          {activeTab === 'push' ? (
            <div className="space-y-3">
              {/* Pre-Push Secret Scan */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-300">
                  Scan workspace for API keys, tokens, and private keys before pushing:
                </span>
                <Button
                  variant="secondary"
                  className="px-2.5 py-1 text-xs"
                  disabled={scanMutation.isPending}
                  onClick={() => scanMutation.mutate()}
                >
                  {scanMutation.isPending ? 'Scanning...' : 'Scan Secrets'}
                </Button>
              </div>

              {findings.length > 0 ? (
                <div className="border border-rose-500/60 bg-rose-950/40 p-3 text-xs text-rose-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    <span>{findings.length} potential secret(s) detected (masked):</span>
                  </div>
                  <ul className="mt-2 space-y-1 font-mono">
                    {findings.map((f, i) => (
                      <li key={i}>
                        {f.path}:{f.line} — {f.description} ({f.maskedPreview})
                      </li>
                    ))}
                  </ul>
                  <label className="mt-2 flex items-center gap-2 font-sans text-amber-200">
                    <input
                      type="checkbox"
                      checked={acknowledgeSecrets}
                      onChange={(e) => setAcknowledgeSecrets(e.target.checked)}
                    />
                    <span>I acknowledge these masked findings (logged to AuditLogs)</span>
                  </label>
                </div>
              ) : null}

              {gitignored.length > 0 ? (
                <div className="border border-amber-500/50 bg-amber-950/40 p-2 font-mono text-xs text-amber-200">
                  Note: {gitignored.join(', ')} match <code>.gitignore</code>.
                </div>
              ) : null}

              {lastCommitUrl ? (
                <div className="flex items-center justify-between border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 p-2.5 font-mono text-xs text-[var(--co-accent)]">
                  <span>Commit pushed cleanly (non-force).</span>
                  <a
                    href={lastCommitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    <span>View on GitHub</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
              ) : null}

              {!pushEnabled ? (
                <div className="flex items-center gap-2 border border-amber-500/60 bg-amber-950/50 p-3 font-mono text-xs text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    GitHub push is disabled until GitHub OAuth credentials and FEATURE_GITHUB_PUSH
                    are configured on the server.
                  </span>
                </div>
              ) : (
                <div className="space-y-2.5 font-mono text-xs">
                  {conn?.connected && repos.length > 0 ? (
                    <Select
                      ariaLabel="Pick target GitHub repository"
                      value={owner && repo ? `${owner}/${repo}` : ''}
                      onChange={handleSelectPushRepo}
                      placeholder="Select one of your GitHub repositories..."
                      className="w-full py-2 text-white"
                      menuMinWidth={240}
                      options={[
                        { value: '', label: 'Select one of your GitHub repositories...' },
                        ...repos.map((r) => ({
                          value: r.fullName,
                          label: `${r.fullName} (${r.defaultBranch})${r.private ? ' · Private' : ''}`
                        }))
                      ]}
                    />
                  ) : null}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      placeholder="GitHub owner"
                      value={owner}
                      onChange={(e) => setOwner(e.target.value)}
                      className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 text-white"
                    />
                    <input
                      placeholder="Repository name"
                      value={repo}
                      onChange={(e) => setRepo(e.target.value)}
                      className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 text-white"
                    />
                  </div>
                  <input
                    placeholder="Branch (leave blank for default)"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 text-white"
                  />
                  <input
                    placeholder="Commit message (required)"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 text-white"
                  />
                  <label className="flex items-center gap-2 text-slate-300">
                    <input
                      type="checkbox"
                      checked={confirmPush}
                      onChange={(e) => setConfirmPush(e.target.checked)}
                    />
                    <span>Confirm non-force push to remote repository</span>
                  </label>
                  <Button
                    variant="primary"
                    className="w-full"
                    disabled={
                      !conn?.connected ||
                      !owner.trim() ||
                      !repo.trim() ||
                      !commitMessage.trim() ||
                      !confirmPush ||
                      pushMutation.isPending
                    }
                    onClick={() => pushMutation.mutate()}
                  >
                    {pushMutation.isPending ? 'Pushing...' : 'Commit & Push'}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-xs">
              {!conn?.connected ? (
                <p className="text-slate-400">
                  Connect your GitHub account above to browse and import repositories directly into
                  CodeArena.
                </p>
              ) : (
                <>
                  <input
                    placeholder="Filter your GitHub repositories..."
                    value={repoFilter}
                    onChange={(e) => setRepoFilter(e.target.value)}
                    className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2.5 py-1.5 font-mono text-white"
                  />
                  <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                    {reposQuery.isLoading ? (
                      <p className="text-slate-400">Loading your repositories...</p>
                    ) : filteredRepos.length === 0 ? (
                      <p className="text-slate-400">No matching repositories found.</p>
                    ) : (
                      filteredRepos.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-medium text-slate-100">
                              <span className="truncate">{item.fullName}</span>
                              {item.private ? (
                                <Lock className="h-3 w-3 shrink-0 text-amber-400" />
                              ) : null}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-400">
                              {item.description || `Branch: ${item.defaultBranch}`} ·{' '}
                              {Math.max(1, item.sizeKb)} KB
                            </p>
                          </div>
                          <Button
                            variant="secondary"
                            className="shrink-0 px-2.5 py-1 text-xs"
                            disabled={importMutation.isPending}
                            onClick={() => importMutation.mutate(item)}
                          >
                            {importingFullName === item.fullName ? 'Importing...' : 'Import'}
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
