import type { SecretFinding } from '@codeorbit/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, GitBranch, ShieldAlert, X } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { ApiClientError } from '../../services/apiClient';
import {
  commitAndPushProject,
  fetchGitHubConnection,
  scanProjectSecrets,
  startGitHubOAuth
} from '../../services/devtoolsApi';
import { fetchFeatureFlags } from '../../services/executionApi';
import { Button } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

export function GitHubSyncModal({
  projectId,
  onClose
}: {
  projectId: string;
  onClose: () => void;
}): ReactElement {
  const { pushToast } = useToast();
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [confirmPush, setConfirmPush] = useState(false);
  const [acknowledgeSecrets, setAcknowledgeSecrets] = useState(false);
  const [findings, setFindings] = useState<SecretFinding[]>([]);
  const [gitignored, setGitignored] = useState<string[]>([]);

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });
  const connQuery = useQuery({
    queryKey: ['github-connection'],
    queryFn: fetchGitHubConnection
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
      pushToast(`Pushed commit ${res.commitSha.slice(0, 7)} to ${res.branch}.`, 'success');
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === 'SECRET_DETECTED') {
        const details = err.details as { findings?: SecretFinding[] } | undefined;
        if (details?.findings) setFindings(details.findings);
      }
      pushToast(err instanceof ApiClientError ? err.message : 'GitHub push failed.', 'error');
    }
  });

  const pushEnabled = featuresQuery.data?.FEATURE_GITHUB_PUSH ?? false;
  const conn = connQuery.data?.connection;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="GitHub Sync"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-5 text-sm shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="flex items-center gap-2 font-semibold text-white">
            <GitBranch className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <span>GitHub Sync & Secret Scanner</span>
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
          {/* Connection Status */}
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs">
            <span>
              {conn?.connected
                ? `Connected as @${conn.username}`
                : conn?.status === 'needs_reauth'
                  ? 'GitHub token expired — reconnect required'
                  : 'GitHub account not connected'}
            </span>
            {!conn?.connected ? (
              <Button
                variant="secondary"
                className="px-2.5 py-1 text-xs"
                onClick={async () => {
                  try {
                    const { authUrl } = await startGitHubOAuth();
                    if (authUrl.includes('client_id=unconfigured')) {
                      pushToast(
                        'Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in .env to enable GitHub OAuth.',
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
            ) : null}
          </div>

          {/* Pre-Push Secret Scan */}
          <div className="flex items-center justify-between">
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
            <div className="rounded-xl border border-red-900 bg-red-950/40 p-3 text-xs text-red-200">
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
            <div className="rounded-lg bg-amber-950/50 p-2 text-xs text-amber-200">
              Note: {gitignored.join(', ')} match <code>.gitignore</code>.
            </div>
          ) : null}

          {!pushEnabled ? (
            <div className="flex items-center gap-2 rounded-lg bg-amber-950/60 p-3 text-xs text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                GitHub push is disabled until GitHub OAuth credentials and FEATURE_GITHUB_PUSH are
                configured on the server.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="GitHub owner"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                />
                <input
                  placeholder="Repository name"
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
                />
              </div>
              <input
                placeholder="Branch (leave blank for default)"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
              />
              <input
                placeholder="Commit message (required)"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white"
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
      </div>
    </div>
  );
}
