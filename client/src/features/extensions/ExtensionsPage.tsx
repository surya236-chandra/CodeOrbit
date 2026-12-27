import { validateExtensionManifest } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Puzzle, ShieldCheck, Trash2 } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/apiClient';
import { fetchFeatureFlags } from '../../services/executionApi';
import {
  fetchExtensionsCatalog,
  installExtension,
  publishExtensionManifest,
  reconsentExtension,
  uninstallExtension
} from '../../services/phase7Api';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { AppLayout } from '../../shared-ui/Layouts';
import { Button, ErrorState } from '../../shared-ui/Primitives';
import { useToast } from '../../shared-ui/ToastProvider';

const SAMPLE_MANIFEST_JSON = JSON.stringify(
  {
    apiVersion: '1.0',
    slug: 'my-custom-snippets',
    name: 'My Custom Snippets',
    version: '1.0.0',
    description: 'Declarative coding snippets (zero executable JS in v1).',
    permissions: ['editor.snippets'],
    contributes: {
      snippets: [
        {
          prefix: 'todo',
          language: 'javascript',
          body: '// TODO: implement',
          description: 'Insert a TODO marker'
        }
      ]
    }
  },
  null,
  2
);

export default function ExtensionsPage(): ReactElement {
  const { user, logoutMutation } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [manifestDraft, setManifestDraft] = useState(SAMPLE_MANIFEST_JSON);
  const [builderError, setBuilderError] = useState<string | null>(null);

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });
  const extQuery = useQuery({
    queryKey: ['extensions-catalog'],
    queryFn: fetchExtensionsCatalog
  });

  const installMutation = useMutation({
    mutationFn: (slug: string) => installExtension(slug),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['extensions-catalog'] });
      if (res.conflicts.length > 0) {
        pushToast(
          `Installed with ${res.conflicts.length} contribution conflict(s); check priority.`,
          'info'
        );
      } else {
        pushToast(`Installed ${res.extension.name}.`, 'success');
      }
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Install failed.', 'error');
    }
  });

  const reconsentMutation = useMutation({
    mutationFn: (slug: string) => reconsentExtension(slug),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['extensions-catalog'] });
      pushToast(`Re-consented & enabled ${res.extension.name}.`, 'success');
    }
  });

  const uninstallMutation = useMutation({
    mutationFn: (slug: string) => uninstallExtension(slug),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['extensions-catalog'] });
      pushToast('Extension uninstalled cleanly.', 'info');
    }
  });

  const publishMutation = useMutation({
    mutationFn: (parsed: unknown) => publishExtensionManifest(parsed),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['extensions-catalog'] });
      setBuilderError(null);
      pushToast(`Published private extension "${res.extension.name}".`, 'success');
    },
    onError: (err) => {
      setBuilderError(err instanceof ApiClientError ? err.message : 'Manifest rejected.');
    }
  });

  const handlePublish = () => {
    setBuilderError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(manifestDraft);
    } catch {
      setBuilderError('Invalid JSON syntax in manifest.');
      return;
    }
    const localCheck = validateExtensionManifest(parsed);
    if (!localCheck.ok) {
      setBuilderError(localCheck.reason);
      return;
    }
    publishMutation.mutate(parsed);
  };

  const extEnabled = featuresQuery.data?.FEATURE_EXTENSIONS ?? false;
  const extensions = extQuery.data?.extensions ?? [];

  return (
    <AppLayout userName={user?.name} onLogout={() => logoutMutation.mutate(false)}>
      <div className="space-y-6">
        <div className="co-corner-frame border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-4 sm:p-6">
          <span className="co-section-tag">/01 MODULAR_EXTENSIONS</span>
          <h1 className="co-font-display mt-1 text-2xl font-bold uppercase tracking-tight text-white sm:text-4xl">
            Declarative Extensions
          </h1>
          <p className="mt-1.5 font-mono text-xs text-slate-300 sm:text-sm">
            Safe v1 declarative extensions (snippets, themes, keybindings, settings — strictly zero
            arbitrary JS execution per ADR-007).
          </p>
        </div>

        {!extEnabled ? (
          <div className="flex items-center gap-2 border border-amber-500/60 bg-amber-950/40 p-4 font-mono text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Extensions marketplace mutations are currently disabled in server settings. You can
              browse the catalog and validate manifests below.
            </span>
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Marketplace Catalog */}
          <section className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5 lg:col-span-2">
            <h2 className="flex items-center gap-2 border-b border-[var(--co-border)] pb-3 font-mono text-sm font-bold uppercase tracking-wider text-white">
              <Puzzle className="h-5 w-5 text-[var(--co-accent)]" aria-hidden="true" />
              <span>/02 Available Extensions</span>
            </h2>

            <div className="mt-4">
              {extQuery.isLoading ? (
                <DelayedSkeleton lines={5} />
              ) : extQuery.isError ? (
                <ErrorState
                  title="Could not load extensions"
                  message="Unable to fetch extensions catalog."
                  onRetry={() => void extQuery.refetch()}
                />
              ) : (
                <div className="space-y-3">
                  {extensions.map((ext) => (
                    <article
                      key={ext.id}
                      className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-4 transition hover:border-[var(--co-border-strong)]"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 font-mono">
                            {/* React text escaping keeps EC-135 <script> payloads strictly inert */}
                            <h3 className="text-base font-bold text-white">{ext.name}</h3>
                            <span className="border border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] px-2 py-0.5 text-xs text-slate-200">
                              v{ext.version}
                            </span>
                            <span className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-2 py-0.5 text-xs uppercase text-slate-300">
                              {ext.status}
                            </span>
                          </div>
                          <p className="mt-2 text-sm text-slate-300">{ext.description}</p>
                          <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-xs">
                            <ShieldCheck
                              className="h-4 w-4 text-[var(--co-accent)]"
                              aria-hidden="true"
                            />
                            {ext.permissions.map((perm) => (
                              <span
                                key={perm}
                                className="border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2.5 py-0.5 text-slate-200"
                              >
                                {perm}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {ext.installed ? (
                            <>
                              {ext.installed.needsReconsent ? (
                                <Button
                                  variant="primary"
                                  className="text-[11px]"
                                  disabled={!extEnabled}
                                  onClick={() => reconsentMutation.mutate(ext.slug)}
                                >
                                  Re-consent &amp; Enable
                                </Button>
                              ) : ext.installed.enabled ? (
                                <span className="inline-flex items-center gap-1 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-[var(--co-accent)]">
                                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Installed
                                </span>
                              ) : (
                                <span className="font-mono text-xs text-amber-300">
                                  Disabled ({ext.installed.disabledReason ?? 'inactive'})
                                </span>
                              )}
                              <Button
                                variant="ghost"
                                className="px-2 py-1 text-xs text-rose-400"
                                onClick={() => uninstallMutation.mutate(ext.slug)}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="primary"
                              className="text-[11px]"
                              disabled={!extEnabled || installMutation.isPending}
                              onClick={() => installMutation.mutate(ext.slug)}
                            >
                              Install
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Declarative Manifest Builder */}
          <aside className="min-w-0 border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-4 sm:p-5">
            <span className="co-section-tag">/03 MANIFEST_LAB</span>
            <h2 className="mt-1 font-mono text-sm font-bold uppercase text-white">
              Manifest Builder (v1.0)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Publish a private declarative extension. Executable fields (main, script, eval) are
              automatically rejected.
            </p>
            <textarea
              aria-label="Extension manifest JSON"
              value={manifestDraft}
              onChange={(e) => setManifestDraft(e.target.value)}
              rows={15}
              className="mt-3 w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] p-2.5 font-mono text-xs text-slate-100 focus:border-[var(--co-accent)] focus:outline-none"
            />
            {builderError ? (
              <p className="mt-2 border border-rose-500/60 bg-rose-950/50 p-2 font-mono text-xs text-rose-200">
                {builderError}
              </p>
            ) : null}
            <Button
              variant="primary"
              className="mt-3 w-full"
              disabled={!extEnabled || publishMutation.isPending}
              onClick={handlePublish}
            >
              {publishMutation.isPending ? 'PUBLISHING...' : 'VALIDATE & PUBLISH ↗'}
            </Button>
          </aside>
        </div>
      </div>
    </AppLayout>
  );
}
