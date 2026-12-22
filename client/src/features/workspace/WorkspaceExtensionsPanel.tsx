import type { ExtensionCatalogDto } from '@codeorbit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  Code2,
  Download,
  Keyboard,
  Palette,
  Play,
  Puzzle,
  Search,
  ShieldAlert,
  Trash2
} from 'lucide-react';
import { type ReactElement, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  ActiveExtensionCommand,
  ActiveExtensionSnippet,
  ActiveExtensionTheme,
  ResolvedExtensionRuntime
} from '../../lib/extensionRuntime';
import { ApiClientError } from '../../services/apiClient';
import { fetchFeatureFlags } from '../../services/executionApi';
import { installExtension, reconsentExtension, uninstallExtension } from '../../services/phase7Api';
import { useToast } from '../../shared-ui/ToastProvider';

export interface WorkspaceExtensionsPanelProps {
  catalog: ExtensionCatalogDto[];
  runtime: ResolvedExtensionRuntime;
  activeLanguage: string;
  activeExtThemeSlug: string | null;
  onSelectExtTheme: (slug: string | null) => void;
  onInsertSnippet: (snippet: ActiveExtensionSnippet) => void;
  onRunCommand: (command: ActiveExtensionCommand) => void;
}

export function WorkspaceExtensionsPanel({
  catalog,
  runtime,
  activeLanguage,
  activeExtThemeSlug,
  onSelectExtTheme,
  onInsertSnippet,
  onRunCommand
}: WorkspaceExtensionsPanelProps): ReactElement {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [tab, setTab] = useState<'active' | 'browse'>(() =>
    runtime.activeExtensions.length > 0 || runtime.pendingReconsent.length > 0 ? 'active' : 'browse'
  );
  const [search, setSearch] = useState('');

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });
  const extEnabled = featuresQuery.data?.FEATURE_EXTENSIONS ?? false;

  const installMutation = useMutation({
    mutationFn: (slug: string) => installExtension(slug),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['extensions-catalog'] });
      if (res.conflicts.length > 0) {
        pushToast(
          `Installed ${res.extension.name} (${res.conflicts.length} conflict(s) resolved by priority).`,
          'info'
        );
      } else {
        pushToast(`Installed ${res.extension.name} — active now in editor!`, 'success');
      }
      setTab('active');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Install failed.', 'error');
    }
  });

  const uninstallMutation = useMutation({
    mutationFn: (slug: string) => uninstallExtension(slug),
    onSuccess: (_res, slug) => {
      if (activeExtThemeSlug === slug) {
        onSelectExtTheme(null);
      }
      void queryClient.invalidateQueries({ queryKey: ['extensions-catalog'] });
      pushToast('Extension uninstalled and cleaned from editor.', 'info');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Uninstall failed.', 'error');
    }
  });

  const reconsentMutation = useMutation({
    mutationFn: (slug: string) => reconsentExtension(slug),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['extensions-catalog'] });
      pushToast(`Re-consented & enabled ${res.extension.name}.`, 'success');
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Re-consent failed.', 'error');
    }
  });

  const normalizedLang = activeLanguage.toLowerCase();
  const sortedSnippets = useMemo(() => {
    return [...runtime.snippets].sort((a, b) => {
      const aMatch = a.language === normalizedLang || a.language === '*' ? 0 : 1;
      const bMatch = b.language === normalizedLang || b.language === '*' ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.prefix.localeCompare(b.prefix);
    });
  }, [normalizedLang, runtime.snippets]);

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (ext) =>
        ext.name.toLowerCase().includes(q) ||
        ext.description.toLowerCase().includes(q) ||
        ext.slug.toLowerCase().includes(q)
    );
  }, [catalog, search]);

  const keyByCommandId = useMemo(
    () => new Map(runtime.keybindings.map((kb) => [kb.commandId, kb.key])),
    [runtime.keybindings]
  );

  return (
    <aside
      aria-label="IDE Extensions manager"
      className="flex h-full flex-col border-r border-[var(--co-border)] bg-[var(--co-bg-surface)] text-xs"
    >
      <div className="flex items-center justify-between border-b border-[var(--co-border)] px-3 py-2 font-mono">
        <div className="flex items-center gap-1.5 font-bold uppercase text-white">
          <Puzzle className="h-3.5 w-3.5 text-[var(--co-accent)]" aria-hidden="true" />
          <span>Extensions</span>
          <span className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--co-accent)]">
            {runtime.activeExtensions.length}
          </span>
        </div>
        <Link to="/extensions" className="text-[11px] text-[var(--co-accent)] hover:underline">
          Builder ↗
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-2 pt-1 font-mono text-[11px] uppercase">
        <button
          type="button"
          onClick={() => setTab('active')}
          className={`border-b-2 px-2.5 py-1.5 font-medium ${
            tab === 'active'
              ? 'border-[var(--co-accent)] text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Active ({runtime.activeExtensions.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('browse')}
          className={`border-b-2 px-2.5 py-1.5 font-medium ${
            tab === 'browse'
              ? 'border-[var(--co-accent)] text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Marketplace ({catalog.length})
        </button>
      </div>

      {!extEnabled ? (
        <div className="border-b border-amber-900/50 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-200">
          Extensions mutations are disabled by server settings.
        </div>
      ) : null}

      <div className="flex-1 space-y-4 overflow-y-auto p-2.5">
        {tab === 'active' ? (
          <>
            {/* EC-138 Pending Re-consent Alerts */}
            {runtime.pendingReconsent.length > 0 ? (
              <div className="space-y-2">
                {runtime.pendingReconsent.map((ext) => (
                  <div
                    key={ext.slug}
                    className="border border-amber-500/60 bg-amber-950/30 p-2.5 text-[11px] text-amber-200"
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{ext.name} paused (EC-138)</span>
                    </div>
                    <p className="mt-1 text-amber-200/80">
                      Updated permissions require re-consent before activating in editor.
                    </p>
                    <button
                      type="button"
                      disabled={!extEnabled || reconsentMutation.isPending}
                      onClick={() => reconsentMutation.mutate(ext.slug)}
                      className="mt-2 bg-amber-400 px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                    >
                      Re-consent &amp; Enable
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {/* EC-136 Conflict & Reserved Keybinding Notices */}
            {runtime.conflicts.length > 0 || runtime.blockedKeybindings.length > 0 ? (
              <div className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2.5 text-[11px] text-slate-300">
                <div className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Runtime Guardrails</span>
                </div>
                {runtime.conflicts.map((c, idx) => (
                  <p key={`${c.identifier}-${idx}`} className="mt-1 text-slate-400">
                    Conflict on <code className="text-slate-200">{c.identifier}</code>:{' '}
                    <span className="text-emerald-300">{c.winnerSlug}</span> took priority over{' '}
                    {c.loserSlug}.
                  </p>
                ))}
                {runtime.blockedKeybindings.map((b, idx) => (
                  <p key={`${b.key}-${idx}`} className="mt-1 text-slate-400">
                    Blocked shortcut <code className="text-rose-300">{b.key}</code> (
                    {b.extensionSlug}): {b.reason}.
                  </p>
                ))}
              </div>
            ) : null}

            {runtime.activeExtensions.length === 0 ? (
              <div className="border border-dashed border-[var(--co-border-strong)] p-4 text-center">
                <p className="font-mono text-slate-300">No extensions installed yet.</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Install React, Express/FastAPI, DSA snippets, themes, or shortcuts to activate
                  them right inside Monaco.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('browse')}
                  className="co-btn-primary mt-3 px-3 py-1.5 text-xs"
                >
                  Browse Marketplace
                </button>
              </div>
            ) : (
              <>
                {/* 1. Active Snippets (Autocomplete + 1-click insert) */}
                {sortedSnippets.length > 0 ? (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      <span className="flex items-center gap-1">
                        <Code2 className="h-3 w-3 text-sky-400" aria-hidden="true" />
                        Snippets (Type prefix or click Insert)
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {sortedSnippets.map((snip) => {
                        const matchesCurrent =
                          snip.language === normalizedLang || snip.language === '*';
                        return (
                          <div
                            key={snip.id}
                            className={`border p-2 ${
                              matchesCurrent
                                ? 'border-[var(--co-accent)]/50 bg-[var(--co-accent)]/5'
                                : 'border-[var(--co-border)] bg-[var(--co-bg-canvas)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <code className="border border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[var(--co-accent)]">
                                  {snip.prefix}
                                </code>
                                <span className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-1 py-0.5 font-mono text-[10px] text-slate-400">
                                  {snip.language}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onInsertSnippet(snip)}
                                className="shrink-0 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--co-accent)] hover:bg-[var(--co-accent)] hover:text-[var(--co-accent-contrast)]"
                              >
                                Insert
                              </button>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400">{snip.description}</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* 2. Active Theme Extensions */}
                {runtime.themes.length > 0 ? (
                  <div>
                    <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      <Palette className="h-3 w-3 text-violet-400" aria-hidden="true" />
                      <span>Editor Themes</span>
                    </div>
                    <div className="space-y-1.5">
                      {runtime.themes.map((t: ActiveExtensionTheme) => {
                        const isApplied = activeExtThemeSlug === t.extensionSlug;
                        return (
                          <div
                            key={t.extensionSlug}
                            className="flex items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                                <span
                                  className="h-3 w-3 border border-white/25"
                                  style={{ backgroundColor: t.accent }}
                                  aria-hidden="true"
                                />
                                <span className="truncate">{t.name}</span>
                              </div>
                              {t.usedFallback ? (
                                <p className="text-[10px] text-amber-300">
                                  Safe fallback palette applied (EC-088)
                                </p>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectExtTheme(isApplied ? null : t.extensionSlug)}
                              className={`shrink-0 border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                isApplied
                                  ? 'border-[var(--co-accent)] bg-[var(--co-accent)]/15 text-[var(--co-accent)]'
                                  : 'border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] text-slate-200 hover:border-[var(--co-accent)]'
                              }`}
                            >
                              {isApplied ? 'Active (Reset)' : 'Apply'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* 3. Active Commands & Safe Shortcuts */}
                {runtime.commands.length > 0 ? (
                  <div>
                    <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      <Keyboard className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                      <span>Commands &amp; Shortcuts</span>
                    </div>
                    <div className="space-y-1.5">
                      {runtime.commands.map((cmd) => {
                        const shortcut = keyByCommandId.get(cmd.id);
                        return (
                          <div
                            key={cmd.id}
                            className="flex items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-slate-200">{cmd.title}</div>
                              {shortcut ? (
                                <span className="mt-0.5 inline-block border border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--co-accent)]">
                                  {shortcut}
                                </span>
                              ) : null}
                            </div>
                            <button
                              type="button"
                              onClick={() => onRunCommand(cmd)}
                              className="inline-flex shrink-0 items-center gap-1 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--co-accent)] hover:bg-[var(--co-accent)] hover:text-[var(--co-accent-contrast)]"
                            >
                              <Play className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>Run</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* 4. Installed List with Uninstall */}
                <div>
                  <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Installed ({runtime.activeExtensions.length})
                  </div>
                  <div className="space-y-1.5">
                    {runtime.activeExtensions.map((ext) => (
                      <div
                        key={ext.slug}
                        className="flex items-center justify-between gap-2 border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-slate-100">{ext.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            v{ext.version} · {ext.permissions.join(', ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Uninstall ${ext.name}`}
                          disabled={!extEnabled || uninstallMutation.isPending}
                          onClick={() => uninstallMutation.mutate(ext.slug)}
                          className="p-1 text-slate-500 hover:bg-[var(--co-bg-elevated)] hover:text-rose-400 disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </>
        ) : (
          /* Marketplace Browse Tab */
          <div className="space-y-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500"
                aria-hidden="true"
              />
              <input
                aria-label="Search extensions"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="SEARCH REACT, DSA, SNIPPETS..."
                className="w-full border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] py-1.5 pl-8 pr-2.5 font-mono text-xs text-white placeholder:text-slate-600 focus:border-[var(--co-accent)] focus:outline-none"
              />
            </div>

            {filteredCatalog.map((ext) => {
              const isInstalled = Boolean(ext.installed);
              return (
                <div
                  key={ext.slug}
                  className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-bold text-white">{ext.name}</div>
                      <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                        {ext.description}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1">
                      {ext.permissions.map((p) => (
                        <span
                          key={p}
                          className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-slate-400"
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                    {isInstalled ? (
                      <button
                        type="button"
                        disabled={!extEnabled || uninstallMutation.isPending}
                        onClick={() => uninstallMutation.mutate(ext.slug)}
                        className="inline-flex items-center gap-1 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[var(--co-accent)] hover:border-rose-500 hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-50"
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>Installed</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!extEnabled || installMutation.isPending}
                        onClick={() => installMutation.mutate(ext.slug)}
                        className="co-btn-primary inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] disabled:opacity-50"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>Install</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
