import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  Download,
  Palette,
  Save,
  Settings,
  Trash2,
  User
} from 'lucide-react';
import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../lib/theme';
import { ApiClientError } from '../../services/apiClient';
import {
  fetchUserDataExport,
  fetchUserProfileAndSettings,
  requestAccountDeletion,
  updateUserProfile,
  updateUserSettings
} from '../../services/phase8Api';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { AppLayout } from '../../shared-ui/Layouts';
import { Button, Card, ErrorState, Input } from '../../shared-ui/Primitives';
import { Select } from '../../shared-ui/Select';
import { useToast } from '../../shared-ui/ToastProvider';

export default function AccountSettingsPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const { themeId, setTheme, themes } = useTheme();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [fontSize, setFontSize] = useState(14);
  const [tabSize, setTabSize] = useState(2);
  const [wordWrap, setWordWrap] = useState<'on' | 'off'>('on');
  const [minimap, setMinimap] = useState(true);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [deleteReason, setDeleteReason] = useState('');

  const profileQuery = useQuery({
    queryKey: ['user-profile-settings'],
    queryFn: fetchUserProfileAndSettings
  });

  useEffect(() => {
    if (!profileQuery.data) return;
    setName(profileQuery.data.user.name);
    setTimezone(profileQuery.data.user.timezone);
    setFontSize(profileQuery.data.settings.editorPreferences.fontSize);
    setTabSize(profileQuery.data.settings.editorPreferences.tabSize);
    setWordWrap(profileQuery.data.settings.editorPreferences.wordWrap);
    setMinimap(profileQuery.data.settings.editorPreferences.minimap);
  }, [profileQuery.data]);

  const saveProfileMutation = useMutation({
    mutationFn: () => updateUserProfile({ name: name.trim(), timezone: timezone.trim() }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['user-profile-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
      pushToast(res.timezoneNotice ?? 'Profile updated.', 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Profile update failed.', 'error');
    }
  });

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      updateUserSettings({
        editorPreferences: { fontSize, tabSize, wordWrap, minimap }
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['user-profile-settings'] });
      pushToast('Editor preferences saved.', 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Could not save settings.', 'error');
    }
  });

  const exportMutation = useMutation({
    mutationFn: fetchUserDataExport,
    onSuccess: (bundle) => {
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `codearena-export-${bundle.user.id.slice(-6)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast(`Exported ${bundle.projects.length} project(s) and account metadata.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Export failed.', 'error');
    }
  });

  const deleteMutation = useMutation({
    mutationFn: () => requestAccountDeletion(confirmEmail.trim(), deleteReason.trim() || undefined),
    onSuccess: () => {
      pushToast(
        'Account scheduled for deletion (7-day grace window). All sessions signed out.',
        'info'
      );
      navigate('/login', { replace: true });
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Deletion request failed.', 'error');
    }
  });

  const handleProfileSubmit = (e: FormEvent) => {
    e.preventDefault();
    saveProfileMutation.mutate();
  };

  return (
    <AppLayout
      userName={user?.name}
      isAdmin={user?.role === 'admin'}
      onLogout={() => logoutMutation.mutate(false)}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="co-corner-frame border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 sm:p-6">
          <span className="co-section-tag">/01 USER_CONFIGURATION</span>
          <h1 className="co-font-display mt-1 flex items-center gap-2.5 text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
            <Settings
              className="h-5 w-5 shrink-0 text-[var(--co-accent)] sm:h-6 sm:w-6"
              aria-hidden="true"
            />
            <span>Account &amp; Privacy Settings</span>
          </h1>
          <p className="mt-1.5 font-mono text-xs text-slate-300 sm:text-sm">
            Manage profile, IANA timezone, color theme, editor preferences, GDPR export, and account
            deletion.
          </p>
        </div>

        {profileQuery.isLoading ? (
          <DelayedSkeleton lines={6} />
        ) : profileQuery.isError ? (
          <ErrorState
            title="Could not load account settings"
            message="Please retry loading your account profile."
            onRetry={() => void profileQuery.refetch()}
          />
        ) : (
          <>
            {/* Profile & Timezone */}
            <Card>
              <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-sm font-bold uppercase tracking-wider text-white">
                <User className="h-5 w-5 text-[var(--co-accent)]" aria-hidden="true" />
                <span>/02 Profile &amp; Timezone</span>
              </h2>
              <form onSubmit={handleProfileSubmit} className="mt-4 space-y-4">
                <Input
                  id="settings-name"
                  label="Full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
                <Input
                  id="settings-timezone"
                  label="IANA Timezone (e.g. Asia/Kolkata, America/New_York, UTC)"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  required
                />
                <p className="font-mono text-[11px] text-slate-400">
                  Changing timezone updates future daily goals and streak windows while keeping past
                  DailyStats intact (EC-040).
                </p>
                <Button type="submit" disabled={saveProfileMutation.isPending}>
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{saveProfileMutation.isPending ? 'SAVING...' : 'SAVE PROFILE'}</span>
                </Button>
              </form>
            </Card>

            {/* Appearance & Developer Theme */}
            <Card>
              <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-sm font-bold uppercase tracking-wider text-white">
                <Palette className="h-5 w-5 text-[var(--co-accent)]" aria-hidden="true" />
                <span>/03 Appearance &amp; Editor Color Theme</span>
              </h2>
              <p className="mt-2 font-mono text-xs text-slate-300">
                Applies instantly across the dashboard, workspace panels, and Monaco code editor.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {themes.map((item) => {
                  const active = item.id === themeId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTheme(item.id);
                        pushToast(`Theme switched to ${item.name}.`, 'success');
                      }}
                      className={`flex items-start justify-between gap-2 border p-4 text-left transition ${
                        active
                          ? 'border-[var(--co-accent)] bg-[var(--co-bg-elevated)]'
                          : 'border-[var(--co-border)] bg-[var(--co-bg-canvas)] hover:border-[var(--co-border-strong)]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5 font-mono text-sm font-bold uppercase text-white">
                          <span>{item.name}</span>
                          {active ? (
                            <Check className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm text-slate-300">{item.tagline}</p>
                      </div>
                      <span className="flex shrink-0 items-center gap-1 pt-0.5" aria-hidden="true">
                        {item.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-3.5 w-3.5 border border-white/20"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* Editor Preferences */}
            <Card>
              <h2 className="border-b border-[var(--co-border)] pb-3 font-mono text-sm font-bold uppercase tracking-wider text-white">
                /04 Editor Preferences
              </h2>
              <div className="mt-4 grid gap-4 font-mono text-sm sm:grid-cols-2">
                <label className="space-y-1.5 text-slate-300">
                  <span className="uppercase">Font Size (px)</span>
                  <input
                    type="number"
                    min={10}
                    max={28}
                    value={fontSize}
                    onChange={(e) => setFontSize(Number(e.target.value))}
                    className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-2 text-white"
                  />
                </label>
                <label className="space-y-1.5 text-slate-300">
                  <span className="uppercase">Tab Size</span>
                  <input
                    type="number"
                    min={2}
                    max={8}
                    value={tabSize}
                    onChange={(e) => setTabSize(Number(e.target.value))}
                    className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-2 text-white"
                  />
                </label>
                <div className="space-y-1.5 text-slate-300">
                  <span className="block uppercase">Word Wrap</span>
                  <Select
                    ariaLabel="Word wrap"
                    value={wordWrap}
                    onChange={(v) => setWordWrap(v as 'on' | 'off')}
                    className="w-full py-2 text-sm text-white"
                    menuMinWidth={160}
                    options={[
                      { value: 'on', label: 'On' },
                      { value: 'off', label: 'Off' }
                    ]}
                  />
                </div>
                <label className="flex items-center gap-2 pt-2 text-slate-300 sm:pt-6">
                  <input
                    type="checkbox"
                    checked={minimap}
                    onChange={(e) => setMinimap(e.target.checked)}
                  />
                  <span className="uppercase">Show Editor Minimap</span>
                </label>
              </div>
              <Button
                variant="secondary"
                className="mt-4"
                disabled={saveSettingsMutation.isPending}
                onClick={() => saveSettingsMutation.mutate()}
              >
                {saveSettingsMutation.isPending ? 'SAVING...' : 'SAVE EDITOR PREFERENCES'}
              </Button>
            </Card>

            {/* GDPR Data Export */}
            <Card>
              <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-xs font-bold uppercase tracking-wider text-white">
                <Download className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                <span>/05 Export Your Data (GDPR)</span>
              </h2>
              <p className="mt-2 text-xs text-slate-400">
                Download a complete JSON archive of your profile, settings, and all projects &amp;
                source files (sensitive tokens and password hashes are strictly excluded).
              </p>
              <Button
                variant="secondary"
                className="mt-4"
                disabled={exportMutation.isPending}
                onClick={() => exportMutation.mutate()}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {exportMutation.isPending ? 'PREPARING EXPORT...' : 'DOWNLOAD DATA EXPORT'}
                </span>
              </Button>
            </Card>

            {/* Danger Zone: Account Deletion */}
            <Card className="border-rose-500/60">
              <h2 className="flex items-center gap-2 border-b border-rose-500/30 pb-3 font-mono text-xs font-bold uppercase tracking-wider text-rose-300">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                <span>/06 Delete Account (7-Day Grace Window)</span>
              </h2>
              <p className="mt-2 text-xs text-slate-400">
                Requesting deletion immediately revokes all active sessions, cancels running jobs,
                and schedules a permanent cascade purge after 7 days (anonymized security audit logs
                are retained per EC-025).
              </p>
              <div className="mt-4 space-y-3">
                <Input
                  id="delete-confirm-email"
                  label={`Type your email (${profileQuery.data?.user.email ?? ''}) to confirm`}
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={profileQuery.data?.user.email ?? 'you@example.com'}
                />
                <Input
                  id="delete-reason"
                  label="Optional reason"
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Optional feedback"
                />
                <Button
                  variant="danger"
                  disabled={
                    confirmEmail.trim().toLowerCase() !==
                      (profileQuery.data?.user.email ?? '').toLowerCase() ||
                    deleteMutation.isPending
                  }
                  onClick={() => deleteMutation.mutate()}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {deleteMutation.isPending
                      ? 'SCHEDULING DELETION...'
                      : 'SCHEDULE ACCOUNT DELETION'}
                  </span>
                </Button>
              </div>
            </Card>
          </>
        )}
      </div>
    </AppLayout>
  );
}
