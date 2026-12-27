import {
  type MvpLanguageId,
  type SampleRunResultDto,
  type SubmissionDto,
  type Verdict
} from '@codeorbit/shared';
import Editor, { type OnMount } from '@monaco-editor/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  GraduationCap,
  History,
  Lightbulb,
  Play,
  Puzzle,
  RotateCcw,
  Send
} from 'lucide-react';
import {
  type ReactElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import { resolveActiveExtensionState, useActiveExtensionTheme } from '../../lib/extensionRuntime';
import {
  insertTextAtEditorCursor,
  registerExtensionMonacoThemes,
  setupMonacoEnvironment,
  syncMonacoExtensionSnippets
} from '../../lib/monaco/setup';
import { DSA_TOPIC_STUDY_GUIDES } from '../../lib/officialDocs';
import { safeStorageGet, safeStorageSet } from '../../lib/offlineBuffer';
import { useTheme } from '../../lib/theme';
import { ApiClientError } from '../../services/apiClient';
import { fetchFeatureFlags, fetchLanguages } from '../../services/executionApi';
import { fetchExtensionsCatalog } from '../../services/phase7Api';
import {
  fetchPracticeProblem,
  fetchPracticeSubmissions,
  runPracticeSample,
  submitPracticeSolution
} from '../../services/practiceApi';
import { DelayedSkeleton } from '../../shared-ui/DelayedSkeleton';
import { ErrorBoundary } from '../../shared-ui/ErrorBoundary';
import { WorkspaceLayout } from '../../shared-ui/Layouts';
import { Button, ErrorState } from '../../shared-ui/Primitives';
import { type PopoverRect, Select, computePopoverPosition } from '../../shared-ui/Select';
import { ThemeSwitcher } from '../../shared-ui/ThemeSwitcher';
import { useToast } from '../../shared-ui/ToastProvider';

setupMonacoEnvironment();

type LeftTab = 'description' | 'study' | 'hints' | 'editorial' | 'submissions';

const MONACO_LANG_MAP: Record<MvpLanguageId, string> = {
  javascript: 'javascript',
  python: 'python',
  java: 'java',
  cpp: 'cpp'
};

function draftStorageKey(slug: string, lang: MvpLanguageId): string {
  return `codeorbit:dsa-draft:${slug}:${lang}`;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function verdictStyle(verdict: Verdict): string {
  if (verdict === 'ACCEPTED') return 'bg-emerald-950 text-emerald-300';
  if (verdict === 'TIME_LIMIT' || verdict === 'MEMORY_LIMIT' || verdict === 'OUTPUT_LIMIT') {
    return 'bg-amber-950 text-amber-300';
  }
  return 'bg-red-950 text-red-300';
}

function renderInlineCode(text: string): ReactElement {
  const parts = text.split(/(`[^`]+`)/g);
  return (
    <>
      {parts.map((part, idx) =>
        part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
          <code
            key={idx}
            className="border border-[var(--co-border-strong)] bg-[var(--co-bg-elevated)] px-1.5 py-0.5 font-mono text-xs text-[var(--co-accent)]"
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </>
  );
}

export default function ProblemWorkspacePage(): ReactElement {
  const { slug = '' } = useParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { monacoTheme } = useTheme();

  const [language, setLanguage] = useState<MvpLanguageId>('javascript');
  const [code, setCode] = useState<string>('');
  const [leftTab, setLeftTab] = useState<LeftTab>('description');
  const [mobilePane, setMobilePane] = useState<'problem' | 'editor'>('problem');
  const [revealedHintCount, setRevealedHintCount] = useState<number>(0);
  const [lastSampleRun, setLastSampleRun] = useState<SampleRunResultDto | null>(null);
  const [lastSubmission, setLastSubmission] = useState<SubmissionDto | null>(null);
  const [showSnippetsMenu, setShowSnippetsMenu] = useState(false);
  const [snippetsPos, setSnippetsPos] = useState<PopoverRect | null>(null);
  const snippetsTriggerRef = useRef<HTMLDivElement | null>(null);
  const snippetsMenuRef = useRef<HTMLDivElement | null>(null);
  const dsaEditorRef = useRef<Parameters<OnMount>[0] | null>(null);

  const updateSnippetsPos = useCallback(() => {
    const el = snippetsTriggerRef.current;
    if (!el) return;
    setSnippetsPos(
      computePopoverPosition({
        anchor: el.getBoundingClientRect(),
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredWidth: 288,
        estimatedHeight: 260,
        align: 'right',
        fullWidthOnMobile: true
      })
    );
  }, []);

  useLayoutEffect(() => {
    if (!showSnippetsMenu) return;
    updateSnippetsPos();
  }, [showSnippetsMenu, updateSnippetsPos]);

  useEffect(() => {
    if (!showSnippetsMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        snippetsTriggerRef.current?.contains(target) ||
        snippetsMenuRef.current?.contains(target)
      ) {
        return;
      }
      setShowSnippetsMenu(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSnippetsMenu(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updateSnippetsPos);
    window.addEventListener('scroll', updateSnippetsPos, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updateSnippetsPos);
      window.removeEventListener('scroll', updateSnippetsPos, true);
    };
  }, [showSnippetsMenu, updateSnippetsPos]);

  const extensionsQuery = useQuery({
    queryKey: ['extensions-catalog'],
    queryFn: fetchExtensionsCatalog,
    staleTime: 30_000
  });
  const extRuntime = useMemo(
    () => resolveActiveExtensionState(extensionsQuery.data?.extensions ?? []),
    [extensionsQuery.data?.extensions]
  );
  const { activeExtTheme } = useActiveExtensionTheme(extRuntime.themes, extensionsQuery.isSuccess);
  const effectiveMonacoTheme = activeExtTheme ? activeExtTheme.monacoThemeId : monacoTheme;

  useEffect(() => {
    registerExtensionMonacoThemes(extRuntime.themes);
  }, [extRuntime.themes]);

  useEffect(() => {
    const dispose = syncMonacoExtensionSnippets(extRuntime.snippets);
    return () => dispose();
  }, [extRuntime.snippets]);

  const matchingDsaSnippets = useMemo(
    () => extRuntime.snippets.filter((s) => s.language === language || s.language === '*'),
    [extRuntime.snippets, language]
  );

  const problemQuery = useQuery({
    queryKey: ['practice-problem', slug],
    queryFn: () => fetchPracticeProblem(slug),
    enabled: slug.length > 0
  });

  const featuresQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: fetchFeatureFlags,
    staleTime: 60_000
  });

  const languagesQuery = useQuery({
    queryKey: ['languages'],
    queryFn: fetchLanguages,
    staleTime: 30_000
  });

  const submissionsQuery = useQuery({
    queryKey: ['practice-submissions', slug],
    queryFn: () => fetchPracticeSubmissions(slug, 20),
    enabled: slug.length > 0
  });

  const problem = problemQuery.data?.problem ?? null;
  const languages = useMemo(
    () => languagesQuery.data?.languages ?? [],
    [languagesQuery.data?.languages]
  );
  const selectedRuntime = useMemo(
    () => languages.find((l) => l.id === language) ?? null,
    [languages, language]
  );
  const executionEnabled = featuresQuery.data?.FEATURE_EXECUTION ?? false;

  // Hydrate per-language local draft or starter code (Phase 4.3: preserve draft across language switch & refresh)
  useEffect(() => {
    if (!problem) return;
    const saved = safeStorageGet(draftStorageKey(problem.slug, language));
    setCode(saved !== null ? saved : problem.starterCode[language]);
  }, [problem, language]);

  const handleCodeChange = (next: string) => {
    setCode(next);
    if (problem) {
      safeStorageSet(draftStorageKey(problem.slug, language), next);
    }
  };

  const handleResetStarter = () => {
    if (!problem) return;
    const starter = problem.starterCode[language];
    setCode(starter);
    safeStorageSet(draftStorageKey(problem.slug, language), starter);
    pushToast('Reset code to starter template.', 'info');
  };

  const runSampleMutation = useMutation({
    mutationFn: () => runPracticeSample(slug, { language, code }),
    onSuccess: (res) => {
      setLastSampleRun(res);
      setLastSubmission(null);
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Sample run failed.', 'error');
    }
  });

  const submitMutation = useMutation({
    mutationFn: () => submitPracticeSolution(slug, { language, code }, generateIdempotencyKey()),
    onSuccess: (res) => {
      setLastSubmission(res.submission);
      setLastSampleRun(null);
      void queryClient.invalidateQueries({ queryKey: ['practice-submissions', slug] });
      void queryClient.invalidateQueries({ queryKey: ['practice-problem', slug] });
      void queryClient.invalidateQueries({ queryKey: ['practice-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['practice-problems'] });
      pushToast(
        res.submission.verdict === 'ACCEPTED'
          ? 'Accepted! All test cases passed.'
          : `Submission judged: ${res.submission.verdict}`,
        res.submission.verdict === 'ACCEPTED' ? 'success' : 'info'
      );
    },
    onError: (err) => {
      pushToast(err instanceof ApiClientError ? err.message : 'Submission failed.', 'error');
    }
  });

  if (problemQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl p-8">
        <DelayedSkeleton lines={8} />
      </div>
    );
  }

  if (problemQuery.isError || !problem) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        <ErrorState
          title="Could not load problem"
          message={
            problemQuery.error instanceof ApiClientError
              ? problemQuery.error.message
              : 'Problem not found.'
          }
          onRetry={() => void problemQuery.refetch()}
        />
        <Link to="/practice" className="mt-4 inline-block text-sm text-sky-400 hover:underline">
          Back to DSA Practice
        </Link>
      </div>
    );
  }

  const canExecute =
    executionEnabled &&
    selectedRuntime?.status === 'available' &&
    !runSampleMutation.isPending &&
    !submitMutation.isPending;

  const activeResult = lastSubmission ?? lastSampleRun;
  const topicStudyGuide = DSA_TOPIC_STUDY_GUIDES[problem.topic];
  const languageStudyDocs = topicStudyGuide ? topicStudyGuide.languageDocs[language] : [];

  const diffChipClass =
    problem.difficulty === 'easy'
      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
      : problem.difficulty === 'medium'
        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
        : 'border-rose-500/40 bg-rose-500/15 text-rose-300';

  return (
    <WorkspaceLayout>
      <div className="flex h-full flex-col">
        {/* Top Bar */}
        <header className="flex flex-col gap-2 border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3 py-2 font-mono text-sm lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:px-4 lg:py-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <Link
              to="/practice"
              className="inline-flex shrink-0 items-center gap-1.5 border border-transparent px-2 py-1 text-xs uppercase text-slate-200 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-[var(--co-accent)] sm:px-2.5 sm:py-1.5"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Problems</span>
            </Link>
            <h1 className="truncate text-sm font-bold uppercase text-white sm:text-base">
              {problem.title}
            </h1>
            <span
              className={`border px-2 py-0.5 text-[11px] uppercase sm:px-2.5 sm:text-xs ${diffChipClass}`}
            >
              {problem.difficulty}
            </span>
            <span className="hidden border border-violet-500/40 bg-violet-500/15 px-2.5 py-0.5 text-xs uppercase text-violet-200 sm:inline">
              {problem.topic}
            </span>
            {problem.solved ? (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--co-accent)]">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                SOLVED
              </span>
            ) : null}
          </div>

          <div className="co-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:gap-2 lg:overflow-visible lg:pb-0">
            <div ref={snippetsTriggerRef} className="relative shrink-0">
              <Button
                variant="ghost"
                className="px-2 py-1 text-xs"
                onClick={() => setShowSnippetsMenu((v) => !v)}
                title="Insert snippets from installed extensions"
              >
                <Puzzle className="h-3.5 w-3.5 text-pink-400" aria-hidden="true" />
                <span>Snippets ({matchingDsaSnippets.length})</span>
              </Button>
              {showSnippetsMenu && snippetsPos && typeof document !== 'undefined'
                ? createPortal(
                    <div
                      ref={snippetsMenuRef}
                      style={{
                        position: 'fixed',
                        top: `${snippetsPos.top}px`,
                        left: `${snippetsPos.left}px`,
                        width: `${snippetsPos.width}px`,
                        maxHeight: `${snippetsPos.maxHeight}px`
                      }}
                      className="z-[70] overflow-y-auto border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] p-2 shadow-2xl"
                    >
                      <div className="mb-1.5 flex items-center justify-between border-b border-[var(--co-border)] px-1 pb-1 text-[10px] font-bold uppercase text-slate-400">
                        <span>Extension Snippets ({language})</span>
                        <Link to="/extensions" className="text-[var(--co-accent)] hover:underline">
                          Install more ↗
                        </Link>
                      </div>
                      {matchingDsaSnippets.length === 0 ? (
                        <p className="px-1 py-2 text-[11px] text-slate-400">
                          No {language} snippets active. Install{' '}
                          <strong>DSA Competitive Snippets</strong> or{' '}
                          <strong>C++ 17 &amp; Java 21 DSA Snippets</strong> in Extensions!
                        </p>
                      ) : (
                        <div className="max-h-56 space-y-1 overflow-y-auto">
                          {matchingDsaSnippets.map((snip) => (
                            <button
                              key={snip.id}
                              type="button"
                              onClick={() => {
                                insertTextAtEditorCursor(dsaEditorRef.current, snip.body);
                                setShowSnippetsMenu(false);
                                pushToast(`Inserted "${snip.prefix}" snippet.`, 'success');
                              }}
                              className="w-full border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-2.5 py-1.5 text-left hover:border-[var(--co-accent)]"
                            >
                              <div className="font-mono text-[11px] font-bold text-[var(--co-accent)]">
                                {snip.prefix}
                              </div>
                              <div className="text-[10px] text-slate-400">{snip.description}</div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>,
                    document.body
                  )
                : null}
            </div>
            <ThemeSwitcher compact />
            <Select
              ariaLabel="Solution language"
              value={language}
              onChange={(v) => setLanguage(v as MvpLanguageId)}
              className="max-w-[175px] shrink-0 bg-[var(--co-bg-surface)] px-2.5 py-1 text-xs sm:max-w-[230px]"
              menuMinWidth={210}
              align="right"
              options={
                languages.length > 0
                  ? languages.map((l) => ({
                      value: l.id,
                      label: `${l.displayName} (${l.runtimeVersion})`
                    }))
                  : [{ value: language, label: language }]
              }
            />
            <Button variant="ghost" className="px-2 py-1 text-xs" onClick={handleResetStarter}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset</span>
            </Button>
            <Button
              variant="secondary"
              className="shrink-0 px-2.5 py-1 text-xs"
              disabled={!canExecute}
              onClick={() => {
                setMobilePane('editor');
                runSampleMutation.mutate();
              }}
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{runSampleMutation.isPending ? 'Running...' : 'Run Samples'}</span>
            </Button>
            <Button
              variant="primary"
              className="shrink-0 px-2.5 py-1 text-xs"
              disabled={!canExecute}
              onClick={() => {
                setMobilePane('editor');
                submitMutation.mutate();
              }}
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{submitMutation.isPending ? 'Judging...' : 'Submit'}</span>
            </Button>
          </div>
        </header>

        {/* Mobile & Tablet Pane Switcher (< 1024px) */}
        <div
          role="tablist"
          aria-label="Workspace view switcher"
          className="grid shrink-0 grid-cols-2 border-b border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] font-mono text-xs font-bold uppercase lg:hidden"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'problem'}
            onClick={() => setMobilePane('problem')}
            className={`border-r border-[var(--co-border)] py-2.5 ${
              mobilePane === 'problem'
                ? 'border-b-2 border-b-[var(--co-accent)] bg-[var(--co-bg-canvas)] text-[var(--co-accent)]'
                : 'text-slate-400'
            }`}
          >
            Problem &amp; Study Docs
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'editor'}
            onClick={() => setMobilePane('editor')}
            className={`py-2.5 ${
              mobilePane === 'editor'
                ? 'border-b-2 border-b-[var(--co-accent)] bg-[var(--co-bg-canvas)] text-[var(--co-accent)]'
                : 'text-slate-400'
            }`}
          >
            Code Editor &amp; Judge
          </button>
        </div>

        {!executionEnabled || selectedRuntime?.status === 'unavailable' ? (
          <div className="flex items-center gap-2 bg-amber-950/60 px-4 py-1.5 text-xs text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {!executionEnabled
                ? 'Code execution sandbox is currently disabled. Your code drafts auto-save per language while you solve.'
                : `${selectedRuntime?.displayName} is verifying in the isolated sandbox — refresh in a moment.`}
            </span>
          </div>
        ) : null}

        {/* Split Main Content */}
        <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-2">
          {/* Left Panel: Statement / Hints / Editorial / Submissions */}
          <ErrorBoundary label="Problem Description">
            <div
              className={`${
                mobilePane === 'problem' ? 'flex' : 'hidden lg:flex'
              } h-full min-h-0 flex-col overflow-hidden border-r border-[var(--co-border)] bg-[var(--co-bg-surface)]`}
            >
              <div className="co-no-scrollbar flex shrink-0 items-center gap-1 overflow-x-auto whitespace-nowrap border-b border-[var(--co-border)] px-3 font-mono text-xs uppercase">
                {(
                  [
                    ['description', 'Description'],
                    ['study', 'Study Docs'],
                    ['hints', `Hints (${problem.hints.length})`],
                    ['editorial', 'Editorial'],
                    ['submissions', 'Submissions']
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLeftTab(key)}
                    className={`shrink-0 border-b-2 px-3 py-2 font-medium ${
                      leftTab === key
                        ? 'border-[var(--co-accent)] text-white'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto p-4 text-sm leading-relaxed text-slate-200 sm:p-6 sm:text-base">
                {leftTab === 'description' ? (
                  <div className="space-y-5">
                    <p>{renderInlineCode(problem.statement)}</p>

                    <div>
                      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Constraints
                      </h2>
                      <ul className="mt-2 list-disc space-y-1 pl-5 font-mono text-xs text-slate-300">
                        {problem.constraints.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-3">
                      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Sample Tests ({problem.sampleTests.length} visible ·{' '}
                        {problem.hiddenTestCount} hidden)
                      </h2>
                      {problem.sampleTests.map((tc) => (
                        <div
                          key={tc.index}
                          className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-3 font-mono text-xs"
                        >
                          <div className="text-slate-400">Sample #{tc.index + 1} Input</div>
                          <pre className="mt-1 whitespace-pre-wrap text-slate-100">{tc.input}</pre>
                          <div className="mt-2 text-slate-400">Expected Output</div>
                          <pre className="mt-1 whitespace-pre-wrap text-[var(--co-accent)]">
                            {tc.expectedOutput}
                          </pre>
                          {tc.explanation ? (
                            <p className="mt-2 font-sans text-slate-400">{tc.explanation}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>

                    {topicStudyGuide ? (
                      <section
                        aria-label="Topic study suggestions"
                        className="border border-[var(--co-accent)]/40 bg-[var(--co-bg-canvas)] p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wide text-[var(--co-accent)]">
                            <GraduationCap className="h-4 w-4" aria-hidden="true" />
                            <span>
                              Suggested Topics &amp; Official Docs ({topicStudyGuide.label})
                            </span>
                          </h2>
                          <button
                            type="button"
                            onClick={() => setLeftTab('study')}
                            className="font-mono text-xs font-semibold text-[var(--co-accent)] hover:underline"
                          >
                            All Study Links ↗
                          </button>
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {topicStudyGuide.keyConcepts.map((concept) => (
                            <span
                              key={concept}
                              className="border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-2 py-0.5 font-mono text-[11px] text-slate-200"
                            >
                              {concept}
                            </span>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {[...topicStudyGuide.officialGuides, ...languageStudyDocs].map((doc) => (
                            <a
                              key={doc.id}
                              href={doc.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1 border px-2.5 py-1 font-mono text-xs font-medium transition hover:brightness-110 ${doc.accentClass}`}
                            >
                              <span>{doc.title}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          ))}
                        </div>
                      </section>
                    ) : null}

                    <div className="border-t border-slate-800 pt-3 text-xs text-slate-500">
                      Limits: {problem.timeLimitSec}s · {problem.memoryLimitMb} MB · Checker:{' '}
                      {problem.checkerMode} · License: {problem.license}
                    </div>
                  </div>
                ) : null}

                {leftTab === 'study' && topicStudyGuide ? (
                  <div className="space-y-5">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-300">
                        <GraduationCap className="h-4 w-4" aria-hidden="true" />
                        <span>{topicStudyGuide.label}</span>
                      </div>
                      <p className="mt-1.5 text-sm text-slate-300">{topicStudyGuide.summary}</p>
                    </div>

                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Core Concepts to Revise
                      </h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {topicStudyGuide.keyConcepts.map((concept) => (
                          <span
                            key={concept}
                            className="border border-[var(--co-accent)]/40 bg-[var(--co-accent)]/10 px-2.5 py-1 font-mono text-xs font-medium text-[var(--co-accent)]"
                          >
                            {concept}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Official Algorithm &amp; Topic Guides
                      </h3>
                      <div className="mt-2 space-y-2.5">
                        {topicStudyGuide.officialGuides.map((doc) => (
                          <a
                            key={doc.id}
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-3.5 transition hover:border-[var(--co-accent)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-white">
                                <span>{doc.title}</span>
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <span
                                className={`border px-1.5 py-0.5 font-mono text-[10px] font-medium ${doc.accentClass}`}
                              >
                                {doc.source}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-400">{doc.summary}</p>
                          </a>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Official {language.toUpperCase()} Standard Library Docs
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Automatically updates when you switch your coding language above.
                      </p>
                      <div className="mt-2 space-y-2.5">
                        {languageStudyDocs.map((doc) => (
                          <a
                            key={doc.id}
                            href={doc.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-3.5 transition hover:border-[var(--co-accent)]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-[var(--co-accent)]">
                                <span>{doc.title}</span>
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <span
                                className={`border px-1.5 py-0.5 font-mono text-[10px] font-medium ${doc.accentClass}`}
                              >
                                {doc.source}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-400">{doc.summary}</p>
                          </a>
                        ))}
                      </div>
                    </div>

                    <div className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-3 font-mono text-xs text-slate-400">
                      Need more language or framework references?{' '}
                      <Link
                        to="/docs"
                        className="font-bold text-[var(--co-accent)] hover:underline"
                      >
                        Open Full Docs Hub ↗
                      </Link>
                    </div>
                  </div>
                ) : null}

                {leftTab === 'hints' ? (
                  <div className="space-y-3">
                    <p className="text-xs text-slate-400">
                      Hints unlock progressively from a gentle nudge to pseudo-code so you keep full
                      problem-solving ownership.
                    </p>
                    {problem.hints.slice(0, revealedHintCount).map((h) => (
                      <div
                        key={h.level}
                        className="border border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-4"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                          <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Hint {h.level}: {h.title}
                          </span>
                        </div>
                        <p className="mt-2 text-sm text-slate-200">{h.text}</p>
                      </div>
                    ))}
                    {revealedHintCount < problem.hints.length ? (
                      <Button
                        variant="secondary"
                        onClick={() => setRevealedHintCount((n) => n + 1)}
                      >
                        Reveal Hint #{revealedHintCount + 1}
                      </Button>
                    ) : null}
                  </div>
                ) : null}

                {leftTab === 'editorial' ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-sky-400">
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      <span>Editorial Analysis</span>
                    </div>
                    <p className="text-slate-200">{renderInlineCode(problem.editorial)}</p>
                  </div>
                ) : null}

                {leftTab === 'submissions' ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Your Submissions</span>
                    </div>
                    {(submissionsQuery.data?.submissions ?? []).length === 0 ? (
                      <p className="text-xs text-slate-400">No submissions recorded yet.</p>
                    ) : (
                      (submissionsQuery.data?.submissions ?? []).map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => setLastSubmission(sub)}
                          className="flex w-full items-center justify-between border border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3 py-2 text-left font-mono text-xs hover:border-[var(--co-accent)]"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 font-bold uppercase ${verdictStyle(
                                sub.verdict
                              )}`}
                            >
                              {sub.verdict}
                            </span>
                            <span className="text-slate-300">
                              {sub.passedCount}/{sub.totalCount} tests · {sub.language}
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {sub.totalRunMs}ms
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                ) : null}
              </div>
            </div>
          </ErrorBoundary>

          {/* Right Panel: Monaco Editor + Judge Results */}
          <div
            className={`${
              mobilePane === 'editor' ? 'flex' : 'hidden lg:flex'
            } h-full min-h-0 flex-col overflow-hidden`}
          >
            <ErrorBoundary label="Solution Editor">
              <div className="min-h-0 flex-1 overflow-hidden">
                <Editor
                  height="100%"
                  theme={effectiveMonacoTheme}
                  path={`dsa://${problem.slug}/${language}`}
                  language={MONACO_LANG_MAP[language]}
                  value={code}
                  onMount={(ed) => {
                    dsaEditorRef.current = ed;
                  }}
                  onChange={(v) => handleCodeChange(v ?? '')}
                  options={{
                    fontSize: extRuntime.settings.fontSize ?? 14,
                    minimap: { enabled: false },
                    automaticLayout: true,
                    tabSize: extRuntime.settings.tabSize ?? 2,
                    scrollBeyondLastLine: false
                  }}
                />
              </div>
            </ErrorBoundary>

            {/* Judge Verdict & Test Output Panel */}
            <section
              aria-label="Judge output"
              className="h-44 shrink-0 overflow-y-auto border-t border-[var(--co-border)] bg-[var(--co-bg-canvas)] p-3 font-mono text-xs sm:h-56 sm:p-4"
            >
              {!activeResult ? (
                <p className="text-slate-400">
                  Use <strong>Run Samples</strong> to test against visible examples or{' '}
                  <strong>Submit</strong> to evaluate against all visible and hidden test cases.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 font-bold uppercase ${verdictStyle(
                          activeResult.verdict
                        )}`}
                      >
                        {activeResult.verdict}
                      </span>
                      <span className="text-slate-300">
                        {activeResult.passedCount} / {activeResult.totalCount} passed
                      </span>
                    </div>
                    <span className="text-slate-400">{activeResult.totalRunMs} ms total</span>
                  </div>

                  {activeResult.compileOutput ? (
                    <pre className="border border-rose-500/60 bg-rose-950/30 p-2 font-mono text-rose-300">
                      {activeResult.compileOutput}
                    </pre>
                  ) : null}

                  <div className="space-y-2">
                    {activeResult.results.map((r) => (
                      <div
                        key={r.testIndex}
                        className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] p-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-200">
                            {r.hidden
                              ? `Hidden Test #${r.testIndex + 1}`
                              : `Sample Test #${r.testIndex + 1}`}
                          </span>
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-1.5 py-0.5 font-bold uppercase ${verdictStyle(
                                r.verdict
                              )}`}
                            >
                              {r.verdict}
                            </span>
                            <span className="text-slate-400">{r.runMs}ms</span>
                          </div>
                        </div>
                        {!r.hidden && r.verdict !== 'ACCEPTED' ? (
                          <div className="mt-2 grid gap-2 font-mono sm:grid-cols-2">
                            <div>
                              <div className="text-slate-500">Actual</div>
                              <pre className="whitespace-pre-wrap text-red-300">
                                {r.actualOutput ?? '(empty)'}
                              </pre>
                            </div>
                            <div>
                              <div className="text-slate-500">Expected</div>
                              <pre className="whitespace-pre-wrap text-emerald-300">
                                {r.expectedOutput ?? '(empty)'}
                              </pre>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </WorkspaceLayout>
  );
}
