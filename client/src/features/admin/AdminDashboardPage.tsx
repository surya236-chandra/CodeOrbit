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
        <Card className="mx-auto max-w-lg text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-400" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-bold text-white">Administrator Access Required</h1>
          <p className="mt-2 text-sm text-slate-400">
            Admin governance endpoints are strictly protected by backend RBAC middleware. Admin
            accounts can only be provisioned via the CLI seed command (never an HTTP route).
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
              <ShieldCheck className="h-6 w-6 text-sky-400" aria-hidden="true" />
              <span>Admin Governance Console</span>
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Every administrative mutation writes an append-only entry to AuditLogs and enforces
              last-admin safety (EC-050).
            </p>
          </div>

          {/* Queue & Runtime Overview */}
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Queued Jobs</span>
                <Activity className="h-4 w-4 text-sky-400" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-white">
                {queueQuery.data?.queued ?? 0}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-400">Running Jobs</div>
              <div className="mt-2 text-2xl font-bold text-emerald-400">
                {queueQuery.data?.running ?? 0}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-400">Failed (24h)</div>
              <div className="mt-2 text-2xl font-bold text-amber-400">
                {queueQuery.data?.failedLast24h ?? 0}
              </div>
            </Card>
            <Card>
              <div className="text-xs text-slate-400">Active Terminals</div>
              <div className="mt-2 text-2xl font-bold text-sky-300">
                {queueQuery.data?.activeTerminalSessions ?? 0}
              </div>
            </Card>
          </section>

          {/* Users Governance */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Users className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span>Users ({usersQuery.data?.total ?? 0})</span>
              </h2>
              <input
                aria-label="Search users"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or email..."
                className="w-64 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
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
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">User</th>
                      <th className="py-2 pr-3">Role</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {(usersQuery.data?.users ?? []).map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-white">{u.name}</div>
                          <div className="text-slate-400">{u.email}</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="rounded bg-slate-800 px-2 py-0.5 uppercase text-slate-200">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`rounded-full px-2 py-0.5 capitalize ${
                              u.status === 'active'
                                ? 'bg-emerald-950 text-emerald-300'
                                : 'bg-red-950 text-red-300'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="ghost"
                              className="px-2 py-1 text-xs"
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
                                className="px-2 py-1 text-xs"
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
                                className="px-2 py-1 text-xs"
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
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Cpu className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span>Language Availability</span>
              </h2>
              <div className="mt-3 space-y-2 text-xs">
                {(languagesQuery.data?.languages ?? []).map((lang) => (
                  <div
                    key={lang.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2"
                  >
                    <div>
                      <div className="font-medium text-white">{lang.displayName}</div>
                      <div className="text-slate-400">
                        {lang.runtimeVersion} · Status: {lang.status}
                      </div>
                    </div>
                    <Button
                      variant={lang.enabled ? 'secondary' : 'primary'}
                      className="px-2.5 py-1 text-xs"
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
              <h2 className="flex items-center gap-2 text-base font-semibold text-white">
                <Puzzle className="h-4 w-4 text-sky-400" aria-hidden="true" />
                <span>Extension Moderation (EC-139)</span>
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Removing an extension immediately force-disables every user installation.
              </p>
              <div className="mt-3 space-y-2.5 text-xs">
                <input
                  value={extSlug}
                  onChange={(e) => setExtSlug(e.target.value)}
                  placeholder="Extension slug (e.g. suspicious-snippets)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
                <input
                  value={extReason}
                  onChange={(e) => setExtReason(e.target.value)}
                  placeholder="Moderation reason (min 3 characters)"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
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
                    ? 'Moderating...'
                    : 'Remove & Force-Disable Extension'}
                </Button>
              </div>
            </Card>
          </div>

          {/* Audit Logs */}
          <Card>
            <h2 className="flex items-center gap-2 text-base font-semibold text-white">
              <FileText className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Recent Security & Admin Audit Logs</span>
            </h2>
            <div className="mt-3 max-h-72 overflow-y-auto font-mono text-xs">
              {(auditQuery.data?.logs ?? []).length === 0 ? (
                <p className="font-sans text-slate-400">No audit entries recorded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {(auditQuery.data?.logs ?? []).map((log) => (
                    <div
                      key={log.id}
                      className="rounded border border-slate-800 bg-slate-950/70 px-3 py-2"
                    >
                      <span className="text-sky-400">{log.action}</span>{' '}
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
