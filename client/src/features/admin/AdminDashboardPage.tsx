import type { MvpLanguageId } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Ban,
  CheckCircle2,
  Cpu,
  FileText,
  Puzzle,
  ShieldAlert,
  ShieldCheck,
  Users
} from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/apiClient';
import { fetchLanguages } from '../../services/executionApi';
import {
  fetchAdminAuditLogs,
  fetchAdminQueueOverview,
  fetchAdminUsers,
  moderateAdminExtension,
  restoreAdminUser,
  suspendAdminUser,
  toggleAdminLanguage,
  updateAdminUserRole
} from '../../services/phase8Api';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { AppLayout } from '../../shared-ui/Layouts';
import { Button, Card, ErrorState } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

export default function AdminDashboardPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [extSlug, setExtSlug] = useState('');
  const [extReason, setExtReason] = useState('');

  const isAdmin = user?.role === 'admin';

  const usersQuery = useQuery({
    queryKey: ['admin-users', search],
    queryFn: () => fetchAdminUsers({ search: search.trim() || undefined }),
    enabled: isAdmin
  });

  const queueQuery = useQuery({
    queryKey: ['admin-queue'],
    queryFn: fetchAdminQueueOverview,
    enabled: isAdmin,
    refetchInterval: 15_000
  });

  const languagesQuery = useQuery({
    queryKey: ['languages'],
    queryFn: fetchLanguages,
    enabled: isAdmin
  });

  const auditQuery = useQuery({
    queryKey: ['admin-audit-logs'],
    queryFn: () => fetchAdminAuditLogs(1, 25),
    enabled: isAdmin
  });

  const suspendMutation = useMutation({
    mutationFn: ({ userId, reason }: { userId: string; reason: string }) =>
      suspendAdminUser(userId, reason),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      pushToast(
        `Suspended ${res.user.email} (${res.revokedSessions} session(s) revoked, ${res.cancelledJobs} job(s) cancelled).`,
        'info'
      );
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Suspend failed.', 'error');
    }
  });

  const restoreMutation = useMutation({
    mutationFn: (userId: string) => restoreAdminUser(userId),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      pushToast(`Restored ${res.user.email}.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Restore failed.', 'error');
    }
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: 'user' | 'admin' }) =>
      updateAdminUserRole(userId, role),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      pushToast(`Updated ${res.user.email} role to ${res.user.role}.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Role update failed.', 'error');
    }
  });

  const langToggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: MvpLanguageId; enabled: boolean }) =>
      toggleAdminLanguage(id, enabled),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['languages'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      pushToast(
        `${res.language.displayName} ${res.language.enabled ? 'enabled' : 'disabled'}.`,
        'info'
      );
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Toggle failed.', 'error');
    }
  });

  const moderateExtMutation = useMutation({
    mutationFn: () => moderateAdminExtension(extSlug.trim(), extReason.trim()),
    onSuccess: (res) => {
      setExtSlug('');
      setExtReason('');
      void queryClient.invalidateQueries({ queryKey: ['admin-audit-logs'] });
      pushToast(`Extension removed & force-disabled for ${res.affectedUsers} user(s).`, 'info');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Moderation failed.', 'error');
    }
  });

  return (
    <AppLayout
      userName={user?.name}
      isAdmin={isAdmin}
      onLogout={() => logoutMutation.mutate(false)}
    >
      {!isAdmin ? (
        <Card className="co-corner-frame mx-auto max-w-lg text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" aria-hidden="true" />
          <h1 className="co-font-display mt-3 text-xl font-bold uppercase text-white">
            Administrator Access Required
          </h1>
          <p className="mt-2 font-mono text-xs text-slate-400">
            Admin governance endpoints are strictly protected by backend RBAC middleware. Admin
            accounts can only be provisioned via the CLI seed command (never an HTTP route).
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="co-corner-frame border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 sm:p-6">
            <span className="co-section-tag">/01 ROOT_GOVERNANCE</span>
            <h1 className="co-font-display mt-1 flex items-center gap-2.5 text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
              <ShieldCheck
                className="h-5 w-5 shrink-0 text-[var(--co-accent)] sm:h-6 sm:w-6"
                aria-hidden="true"
              />
              <span>Admin Governance Console</span>
            </h1>
            <p className="mt-1.5 font-mono text-xs text-slate-300 sm:text-sm">
              Every administrative mutation writes an append-only entry to AuditLogs and enforces
              last-admin safety (EC-050).
            </p>
          </div>

          {/* Queue & Runtime Overview */}
          <section className="grid gap-px border border-[var(--co-border-strong)] bg-[var(--co-border)] sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-[var(--co-bg-surface)] p-5">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase text-slate-400">
                <span>QUEUED_JOBS</span>
                <Activity className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
              </div>
              <div className="co-font-display mt-2 text-3xl font-bold text-white">
                {queueQuery.data?.queued ?? 0}
              </div>
            </div>
            <div className="bg-[var(--co-bg-surface)] p-5">
              <div className="font-mono text-[10px] uppercase text-slate-400">RUNNING_JOBS</div>
              <div className="co-font-display mt-2 text-3xl font-bold text-[var(--co-accent)]">
                {queueQuery.data?.running ?? 0}
              </div>
            </div>
            <div className="bg-[var(--co-bg-surface)] p-5">
              <div className="font-mono text-[10px] uppercase text-slate-400">FAILED_24H</div>
              <div className="co-font-display mt-2 text-3xl font-bold text-amber-400">
                {queueQuery.data?.failedLast24h ?? 0}
              </div>
            </div>
            <div className="bg-[var(--co-bg-surface)] p-5">
              <div className="font-mono text-[10px] uppercase text-slate-400">ACTIVE_TERMINALS</div>
              <div className="co-font-display mt-2 text-3xl font-bold text-cyan-400">
                {queueQuery.data?.activeTerminalSessions ?? 0}
              </div>
            </div>
          </section>

          {/* Users Governance */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--co-border)] pb-3">
              <h2 className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-wider text-white">
                <Users className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                <span>/02 Users ({usersQuery.data?.total ?? 0})</span>
              </h2>
              <input
                aria-label="Search users"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="SEARCH NAME OR EMAIL..."
                className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-1.5 font-mono text-xs text-white sm:w-64"
              />
            </div>

            <div className="mt-4 overflow-x-auto">
              {usersQuery.isLoading ? (
                <DelayedSkeleton lines={4} />
              ) : usersQuery.isError ? (
                <ErrorState
                  title="Could not load users"
                  message="Failed to fetch admin user list."
                  onRetry={() => void usersQuery.refetch()}
                />
              ) : (
                <table className="w-full min-w-[600px] text-left font-mono text-xs">
                  <thead className="border-b border-[var(--co-border-strong)] text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">User</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--co-border)]">
                    {(usersQuery.data?.users ?? []).map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-bold text-white">{u.name}</div>
                          <div className="text-slate-400">{u.email}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-0.5 uppercase text-slate-200">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`border px-2 py-0.5 uppercase ${
                              u.status === 'active'
                                ? 'border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 text-[var(--co-accent)]'
                                : 'border-rose-500/60 bg-rose-950/50 text-rose-300'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="ghost"
                              className="px-2 py-1 text-[11px]"
                              disabled={roleMutation.isPending}
                              onClick={() =>
                                roleMutation.mutate({
                                  userId: u.id,
                                  role: u.role === 'admin' ? 'user' : 'admin'
                                })
                              }
                            >
                              {u.role === 'admin' ? 'Demote' : 'Make Admin'}
                            </Button>
                            {u.status === 'active' ? (
                              <Button
                                variant="danger"
                                className="px-2 py-1 text-[11px]"
                                disabled={suspendMutation.isPending}
                                onClick={() => {
                                  const reason = window.prompt(
                                    `Enter suspension reason for ${u.email}:`,
                                    'Policy violation'
                                  );
                                  if (reason && reason.trim().length >= 3) {
                                    suspendMutation.mutate({
                                      userId: u.id,
                                      reason: reason.trim()
                                    });
                                  }
                                }}
                              >
                                <Ban className="h-3 w-3" aria-hidden="true" />
                                <span>Suspend</span>
                              </Button>
                            ) : (
                              <Button
                                variant="secondary"
                                className="px-2 py-1 text-[11px]"
                                disabled={restoreMutation.isPending}
                                onClick={() => restoreMutation.mutate(u.id)}
                              >
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                <span>Restore</span>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Language Availability */}
            <Card>
              <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-xs font-bold uppercase tracking-wider text-white">
                <Cpu className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                <span>/03 Language Availability</span>
              </h2>
              <div className="mt-3 space-y-2 font-mono text-xs">
                {(languagesQuery.data?.languages ?? []).map((lang) => (
                  <div
                    key={lang.id}
                    className="flex items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3 py-2"
                  >
                    <div>
                      <div className="font-bold text-white">{lang.displayName}</div>
                      <div className="text-[11px] text-slate-400">
                        {lang.runtimeVersion} · STATUS: {lang.status.toUpperCase()}
                      </div>
                    </div>
                    <Button
                      variant={lang.enabled ? 'secondary' : 'primary'}
                      className="px-2.5 py-1 text-[11px]"
                      disabled={langToggleMutation.isPending}
                      onClick={() =>
                        langToggleMutation.mutate({ id: lang.id, enabled: !lang.enabled })
                      }
                    >
                      {lang.enabled ? 'Disable' : 'Enable'}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>

            {/* Extension Moderation */}
            <Card>
              <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-xs font-bold uppercase tracking-wider text-white">
                <Puzzle className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                <span>/04 Extension Moderation (EC-139)</span>
              </h2>
              <p className="mt-2 text-xs text-slate-400">
                Removing an extension immediately force-disables every user installation.
              </p>
              <div className="mt-3 space-y-2.5 font-mono text-xs">
                <input
                  value={extSlug}
                  onChange={(e) => setExtSlug(e.target.value)}
                  placeholder="EXTENSION SLUG (e.g. suspicious-snippets)"
                  className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-2 text-white"
                />
                <input
                  value={extReason}
                  onChange={(e) => setExtReason(e.target.value)}
                  placeholder="MODERATION REASON (MIN 3 CHARS)"
                  className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-2 text-white"
                />
                <Button
                  variant="danger"
                  disabled={
                    extSlug.trim().length < 2 ||
                    extReason.trim().length < 3 ||
                    moderateExtMutation.isPending
                  }
                  onClick={() => moderateExtMutation.mutate()}
                >
                  {moderateExtMutation.isPending
                    ? 'MODERATING...'
                    : 'REMOVE & FORCE-DISABLE EXTENSION'}
                </Button>
              </div>
            </Card>
          </div>

          {/* Audit Logs */}
          <Card>
            <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-xs font-bold uppercase tracking-wider text-white">
              <FileText className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
              <span>/05 Recent Security &amp; Admin Audit Logs</span>
            </h2>
            <div className="mt-3 max-h-72 overflow-y-auto font-mono text-xs">
              {(auditQuery.data?.logs ?? []).length === 0 ? (
                <p className="text-slate-400">No audit entries recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {(auditQuery.data?.logs ?? []).map((log) => (
                    <div
                      key={log.id}
                      className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3 py-2"
                    >
                      <span className="text-[var(--co-accent)]">{log.action}</span>{' '}
                      <span className="text-slate-500">
                        · {new Date(log.timestamp).toLocaleString()} · ip:{log.ip}
                      </span>
                      {log.resourceId ? (
                        <span className="text-slate-400"> · resource:{log.resourceId}</span>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      )}
    </AppLayout>
  );
}
