import {
  forgotPasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema
} from '@codeorbit/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BookOpen,
  Bot,
  Code2,
  Cpu,
  GitBranch,
  Globe,
  Menu,
  ShieldCheck,
  Terminal,
  Trophy,
  X
} from 'lucide-react';
import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { RootState } from '../../app/store';
import { useAuth } from '../../hooks/useAuth';
import { ApiClientError } from '../../services/apiClient';
import {
  registerUser,
  requestPasswordReset,
  resetUserPassword,
  verifyEmailToken
} from '../../services/authApi';
import { AuthLayout } from '../../shared-ui/Layouts';
import { Button, Input } from '../../shared-ui/Primitives';
import { ThemeSwitcher } from '../../shared-ui/ThemeSwitcher';
import { useToast } from '../../shared-ui/ToastProvider';

function CookiesBlockedAlert(): ReactElement | null {
  const blocked = useSelector((state: RootState) => state.ui.cookiesBlockedWarning);
  if (!blocked) return null;
  return (
    <div
      role="alert"
      className="mb-4 border border-amber-500/60 bg-amber-950/40 p-3 font-mono text-xs text-amber-200"
    >
      [WARN] Your browser appears to be blocking authentication cookies. Enable cookies for this
      site and reload to sign in.
    </div>
  );
}

const LANDING_STACK_BADGES = [
  'REACT_19',
  'NEXT.JS',
  'VUE_3',
  'SVELTE_5',
  'TYPESCRIPT',
  'EXPRESS_API',
  'FASTAPI_PY',
  'JAVA_21',
  'C++_17'
] as const;

const CORE_PRINCIPLES = [
  {
    code: '01',
    title: 'FIRECRACKER_VMS',
    icon: Cpu,
    desc: 'Isolated Ubuntu microVMs with Node 24, Python 3.14, Java 21, C++ 17, npm, pnpm, and pip.'
  },
  {
    code: '02',
    title: 'LIVE_HMR_PREVIEW',
    icon: Globe,
    desc: 'One-click dev servers for React, Vue, Next.js, Express, and FastAPI with instant Monaco HMR.'
  },
  {
    code: '03',
    title: 'DUAL_AI_ENGINE',
    icon: Bot,
    desc: 'Switch between Google Gemini and Groq with automatic secret redaction before every prompt.'
  },
  {
    code: '04',
    title: 'DSA_JUDGE_36',
    icon: Trophy,
    desc: '36 real-world & algorithmic challenges judged across 8 canonical verdicts with study links.'
  },
  {
    code: '05',
    title: 'GITHUB_SECURITY',
    icon: GitBranch,
    desc: 'Import repositories, scan for leaked keys before push, and keep every token encrypted.'
  },
  {
    code: '06',
    title: 'ZERO_TRUST_SYNC',
    icon: ShieldCheck,
    desc: 'HttpOnly rotating sessions, CSRF guards, IndexedDB offline buffering, and 3-way diff merge.'
  }
] as const;

const SELECTED_STACKS = [
  {
    id: 'REACT_VITE',
    subtitle: 'FRONTEND // PORT :5173',
    tag: 'HOT_RELOAD',
    accent: 'bg-[var(--co-accent)] text-[var(--co-accent-contrast)]',
    codePreview: 'vite dev --host 0.0.0.0\n✓ HMR connected\n✓ 0ms cold boot'
  },
  {
    id: 'EXPRESS_API',
    subtitle: 'BACKEND // PORT :3000',
    tag: 'NODE_24',
    accent: 'bg-cyan-400 text-slate-950',
    codePreview: 'GET /api/health 200\nPOST /api/data 201\n✓ Live REST socket'
  },
  {
    id: 'FASTAPI_PY',
    subtitle: 'PYTHON_3.14 // PORT :8000',
    tag: 'SWAGGER_UI',
    accent: 'bg-emerald-400 text-slate-950',
    codePreview: 'uvicorn main:app\n✓ /docs OpenAPI ready\n✓ pip3 + uv active'
  },
  {
    id: 'DSA_ARENA',
    subtitle: 'JUDGE // 8_VERDICTS',
    tag: '36_PROBLEMS',
    accent: 'bg-amber-400 text-slate-950',
    codePreview: 'ACCEPTED · 14ms\n12/12 hidden tests\n✓ Official study docs'
  }
] as const;

const TELEMETRY_BARS = [
  { label: 'FIRECRACKER_VM', value: 'ONLINE', pct: 100 },
  { label: 'RUNTIMES_READY', value: '6 / 6', pct: 100 },
  { label: 'DUAL_AI_MODELS', value: 'GEMINI + GROQ', pct: 100 },
  { label: 'SECURITY_GATES', value: 'ENFORCED', pct: 100 }
] as const;

function HeroClock(): ReactElement {
  const [timeStr, setTimeStr] = useState(() => new Date().toTimeString().slice(0, 8));
  useEffect(() => {
    const id = window.setInterval(() => setTimeStr(new Date().toTimeString().slice(0, 8)), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="hidden shrink-0 items-center gap-3 whitespace-nowrap border-l border-[var(--co-border)] pl-4 font-mono text-xs tracking-[0.12em] text-slate-400 uppercase xl:flex">
      <div>
        <div className="text-[10px] text-slate-500">SYS_TIME</div>
        <div className="text-slate-100">{timeStr}</div>
      </div>
      <div className="flex items-center gap-1.5 text-[var(--co-accent)]">
        <span className="h-2.5 w-2.5 bg-[var(--co-accent)]" aria-hidden="true" />
        <span className="font-bold">LIVE</span>
      </div>
    </div>
  );
}

type HeroPreviewTab = 'react' | 'api' | 'dsa';

function HeroWorkbenchPreview(): ReactElement {
  const [tab, setTab] = useState<HeroPreviewTab>('react');
  const [clicks, setClicks] = useState(3);
  const [hmrFlash, setHmrFlash] = useState(false);

  const handleLiveClick = () => {
    setClicks((c) => c + 1);
    setHmrFlash(true);
    window.setTimeout(() => setHmrFlash(false), 700);
  };

  return (
    <div className="co-scanlines relative flex min-w-0 flex-col justify-between bg-[#07090b] p-3.5 sm:p-5 lg:col-span-6">
      {/* Realistic IDE Window Top Bar + Interactive File Tabs */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--co-border)] pb-2.5 font-mono text-xs">
          <div className="co-no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto">
            <span className="mr-1.5 hidden shrink-0 items-center gap-1 sm:flex" aria-hidden="true">
              <span className="h-2.5 w-2.5 bg-[var(--co-accent)]" />
              <span className="h-2.5 w-2.5 bg-cyan-400" />
              <span className="h-2.5 w-2.5 bg-slate-700" />
            </span>
            {(
              [
                ['react', 'src/App.jsx'],
                ['api', 'server.ts'],
                ['dsa', 'twoSum.py']
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`shrink-0 border px-2 py-1 text-[11px] font-semibold transition sm:px-2.5 ${
                  tab === key
                    ? 'border-[var(--co-accent)] bg-[var(--co-accent)]/12 text-[var(--co-accent)]'
                    : 'border-transparent bg-[var(--co-bg-surface)] text-slate-400 hover:border-[var(--co-border-strong)] hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="shrink-0 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[var(--co-accent)] sm:text-[11px]">
            {tab === 'react' ? 'VITE :5173' : tab === 'api' ? 'NODE :3000' : 'JUDGE 8/8'}
          </span>
        </div>

        {/* Realistic Monaco Code Pane with Line Numbers */}
        <div className="mt-3 border border-[var(--co-border)] bg-[#050607] font-mono text-xs leading-6 sm:text-[13px]">
          {tab === 'react' ? (
            <div className="grid grid-cols-[2.25rem_1fr] py-2.5">
              <div className="select-none border-r border-[var(--co-border)] pr-2 text-right text-slate-600">
                <div>01</div>
                <div>02</div>
                <div>03</div>
                <div>04</div>
                <div className="text-[var(--co-accent)]">05</div>
                <div>06</div>
                <div>07</div>
                <div>08</div>
              </div>
              <pre className="overflow-x-auto px-3 text-slate-200">
                <code>
                  <span className="text-cyan-400">import</span> {'{ useState }'}{' '}
                  <span className="text-cyan-400">from</span>{' '}
                  <span className="text-[var(--co-accent)]">&apos;react&apos;</span>;{'\n'}
                  <span className="text-cyan-400">export default function</span>{' '}
                  <span className="text-white">ArenaCounter</span>() {'{\n'}
                  {'  '}
                  <span className="text-cyan-400">const</span> [runs, setRuns] ={' '}
                  <span className="text-white">useState</span>(
                  <span className="text-amber-300">{clicks}</span>);{'\n'}
                  {'  '}
                  <span className="text-cyan-400">return</span> ({'\n'}
                  {'    '}
                  <span className="bg-[var(--co-accent)]/10 text-cyan-300">&lt;button</span>{' '}
                  <span className="text-slate-400">onClick</span>={'{() => setRuns(r => r + 1)}'}
                  <span className="text-cyan-300">&gt;</span>
                  {'\n      LIVE HMR DEPLOY #{runs}\n    '}
                  <span className="text-cyan-300">&lt;/button&gt;</span>
                  {'\n  );\n}'}
                </code>
              </pre>
            </div>
          ) : tab === 'api' ? (
            <div className="grid grid-cols-[2.25rem_1fr] py-2.5">
              <div className="select-none border-r border-[var(--co-border)] pr-2 text-right text-slate-600">
                <div>01</div>
                <div>02</div>
                <div>03</div>
                <div className="text-[var(--co-accent)]">04</div>
                <div>05</div>
                <div>06</div>
                <div>07</div>
                <div>08</div>
              </div>
              <pre className="overflow-x-auto px-3 text-slate-200">
                <code>
                  <span className="text-cyan-400">import</span> express{' '}
                  <span className="text-cyan-400">from</span>{' '}
                  <span className="text-[var(--co-accent)]">&apos;express&apos;</span>;{'\n'}
                  <span className="text-cyan-400">const</span> app ={' '}
                  <span className="text-white">express</span>();{'\n'}
                  app.<span className="text-white">get</span>(
                  <span className="text-[var(--co-accent)]">&apos;/api/health&apos;</span>, (_req,
                  res) =&gt; {'{\n'}
                  {'  '}res.<span className="text-white">json</span>({'{ '}
                  <span className="text-cyan-300">status</span>:{' '}
                  <span className="text-[var(--co-accent)]">&apos;ok&apos;</span>,{' '}
                  <span className="text-cyan-300">vm</span>:{' '}
                  <span className="text-[var(--co-accent)]">&apos;firecracker&apos;</span>
                  {' });\n'}
                  {'}'});{'\n'}
                  app.<span className="text-white">listen</span>(
                  <span className="text-amber-300">3000</span>, () =&gt;{'\n'}
                  {'  '}console.<span className="text-white">log</span>(
                  <span className="text-[var(--co-accent)]">&apos;API READY :3000&apos;</span>)
                  {'\n'});
                </code>
              </pre>
            </div>
          ) : (
            <div className="grid grid-cols-[2.25rem_1fr] py-2.5">
              <div className="select-none border-r border-[var(--co-border)] pr-2 text-right text-slate-600">
                <div>01</div>
                <div>02</div>
                <div>03</div>
                <div className="text-[var(--co-accent)]">04</div>
                <div>05</div>
                <div>06</div>
                <div>07</div>
                <div>08</div>
              </div>
              <pre className="overflow-x-auto px-3 text-slate-200">
                <code>
                  <span className="text-cyan-400">def</span>{' '}
                  <span className="text-white">two_sum</span>(nums, target):{'\n'}
                  {'    '}seen = {'{}\n'}
                  {'    '}
                  <span className="text-cyan-400">for</span> i, val{' '}
                  <span className="text-cyan-400">in</span>{' '}
                  <span className="text-white">enumerate</span>(nums):{'\n'}
                  {'        '}need = target - val{'\n'}
                  {'        '}
                  <span className="text-cyan-400">if</span> need{' '}
                  <span className="text-cyan-400">in</span> seen:{'\n'}
                  {'            '}
                  <span className="text-cyan-400">return</span> [seen[need], i]{'\n'}
                  {'        '}seen[val] = i{'\n'}
                  {'    '}
                  <span className="text-cyan-400">return</span> []
                </code>
              </pre>
            </div>
          )}
        </div>

        {/* Realistic Interactive Output / Live Preview Strip (Eliminates Empty Void) */}
        <div className="mt-3 border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] p-3 font-mono text-xs">
          {tab === 'react' ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-[0.14em] text-slate-400">
                  LIVE_PREVIEW · https://app-5173.vercel.run
                </div>
                <div className="mt-1 text-slate-200">
                  Interactive sandbox state ·{' '}
                  <span className="font-bold text-[var(--co-accent)]">
                    {hmrFlash ? 'HMR SYNCED IN 18ms' : `DEPLOY #${clicks} ACTIVE`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLiveClick}
                className="co-btn-primary px-3 py-1.5 text-xs"
              >
                RUN HMR +1 ({clicks})
              </button>
            </div>
          ) : tab === 'api' ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-[0.14em] text-slate-400">
                  LIVE_RESPONSE · GET /api/health
                </div>
                <div className="mt-1 text-[var(--co-accent)]">
                  {'{ "status": "ok", "vm": "firecracker", "region": "bom1" }'}
                </div>
              </div>
              <span className="border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/15 px-2.5 py-1 text-xs font-bold text-[var(--co-accent)]">
                200 OK · 14ms
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-[0.14em] text-slate-400">
                  SANDBOX_JUDGE · PYTHON 3.14
                </div>
                <div className="mt-1 text-slate-200">
                  12 / 12 hidden &amp; sample test cases passed · O(n) time
                </div>
              </div>
              <span className="border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/15 px-2.5 py-1 text-xs font-bold text-[var(--co-accent)]">
                ACCEPTED · 11ms
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Terminal Readout */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-[var(--co-border)] bg-[#050607] px-3 py-2 font-mono text-[11px] sm:text-xs">
        <div className="flex min-w-0 items-center gap-2 text-[var(--co-accent)]">
          <Terminal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {tab === 'react'
              ? '$ npm run dev — VITE ready in 280ms'
              : tab === 'api'
                ? '$ npx tsx server.ts — Listening on :3000'
                : '$ pytest — 12 passed in 0.01s'}
          </span>
        </div>
        <span className="shrink-0 text-[10px] text-slate-500 sm:text-[11px]">
          BOM1 · UBUNTU 26.04
        </span>
      </div>
    </div>
  );
}

export function LandingPage(): ReactElement {
  const { isAuthenticated } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="co-hero-canvas min-h-[100dvh] text-[var(--co-text-primary)]">
      {/* Cyber Brutalist Top Telemetry Header */}
      <header className="co-header-bar sticky top-0 z-20 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-4">
          <div className="flex min-w-0 items-center gap-4 lg:gap-6">
            <Link
              to="/"
              className="flex items-center gap-2 font-mono text-sm font-bold tracking-wider text-white uppercase sm:gap-2.5 sm:text-base"
            >
              <span className="co-brand-pill flex h-8 w-8 shrink-0 items-center justify-center">
                <Code2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="truncate">CODEARENA_</span>
            </Link>
            <nav
              aria-label="Landing sections"
              className="hidden shrink-0 items-center gap-5 whitespace-nowrap font-mono text-xs font-semibold tracking-[0.12em] text-slate-300 uppercase lg:flex xl:gap-6"
            >
              <a href="#principles" className="hover:text-[var(--co-accent)]">
                PRINCIPLES
              </a>
              <a href="#stacks" className="hover:text-[var(--co-accent)]">
                STACKS
              </a>
              <a href="#system" className="hover:text-[var(--co-accent)]">
                STATUS
              </a>
              <Link
                to={isAuthenticated ? '/docs' : '/login'}
                className="hover:text-[var(--co-accent)]"
              >
                DOCS_HUB
              </Link>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <HeroClock />
            <ThemeSwitcher compact />
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="co-btn-primary inline-flex items-center gap-1 px-2.5 py-2 text-[11px] sm:gap-1.5 sm:px-4 sm:text-xs"
              >
                <span>WORKSPACE</span>
                <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden border border-[var(--co-border-strong)] px-3.5 py-2 font-mono text-xs font-semibold uppercase tracking-wider text-slate-200 transition hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] sm:inline-flex"
                >
                  SIGN IN
                </Link>
                <Link
                  to="/register"
                  className="co-btn-primary inline-flex items-center gap-1 px-2.5 py-2 text-[11px] sm:gap-1.5 sm:px-4 sm:text-xs"
                >
                  <span className="sm:hidden">START</span>
                  <span className="hidden sm:inline">START PROJECT</span>
                  <ArrowUpRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" />
                </Link>
              </>
            )}
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-8 w-8 items-center justify-center border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] text-slate-200 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] lg:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Landing Nav Drawer */}
        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile landing menu"
            className="border-t border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-3 lg:hidden"
          >
            <div className="grid grid-cols-2 gap-2 font-mono text-xs font-semibold uppercase tracking-wider">
              <a
                href="#principles"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-2.5 text-slate-200 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)]"
              >
                /02 PRINCIPLES
              </a>
              <a
                href="#stacks"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-2.5 text-slate-200 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)]"
              >
                /03 STACKS
              </a>
              <a
                href="#system"
                onClick={() => setMobileMenuOpen(false)}
                className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-2.5 text-slate-200 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)]"
              >
                /05 STATUS
              </a>
              <Link
                to={isAuthenticated ? '/docs' : '/login'}
                onClick={() => setMobileMenuOpen(false)}
                className="border border-[var(--co-border)] bg-[var(--co-bg-surface)] px-3 py-2.5 text-slate-200 hover:border-[var(--co-accent)] hover:text-[var(--co-accent)]"
              >
                DOCS_HUB
              </Link>
              {!isAuthenticated ? (
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="col-span-2 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 px-3 py-2.5 text-center text-[var(--co-accent)]"
                >
                  SIGN IN TO EXISTING ACCOUNT ↗
                </Link>
              ) : null}
            </div>
          </nav>
        ) : null}
      </header>

      <main className="mx-auto max-w-7xl px-3 py-4 sm:px-4 sm:py-6">
        {/* /01 HERO ARCHITECTURAL FRAME — Engineered to fit cleanly on desktop & flow smoothly on mobile */}
        <section className="co-corner-frame relative border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)]/95">
          <div className="co-top-accent-line h-0.5 w-full" aria-hidden="true" />

          {/* Top Coordinate Rail */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--co-border)] bg-[var(--co-bg-canvas)] px-3.5 py-2 font-mono text-[11px] tracking-[0.1em] text-slate-400 uppercase sm:px-5 sm:text-xs sm:tracking-[0.14em]">
            <span className="font-bold text-[var(--co-accent)]">
              // CODEARENA CLOUD IDE ENGINE v2.4
            </span>
            <span>FIRECRACKER_MICROVM · 17_TEMPLATES · DUAL_AI</span>
          </div>

          <div className="grid lg:grid-cols-12">
            {/* Hero Left Manifesto */}
            <div className="flex min-w-0 flex-col justify-between border-b border-[var(--co-border)] p-4 sm:p-7 lg:col-span-6 lg:border-r lg:border-b-0">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h1 className="co-font-display text-3xl leading-[0.98] font-bold tracking-tight text-white uppercase sm:text-5xl xl:text-6xl">
                    BUILD. RUN.
                    <br />
                    <span className="text-[var(--co-accent)]">SHIP</span> IN CLOUD.
                  </h1>
                  <span className="shrink-0 font-mono text-base font-bold text-slate-500 sm:text-lg">
                    /01
                  </span>
                </div>

                <p className="mt-4 border-l-2 border-[var(--co-accent)] pl-3 font-mono text-xs font-bold tracking-[0.06em] text-[var(--co-accent)] uppercase sm:pl-3.5 sm:text-sm sm:tracking-[0.08em]">
                  ZERO LOCAL SETUP. REAL LINUX MICROVMS IN YOUR BROWSER.
                </p>

                <p className="mt-3.5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                  Full VS Code-style Monaco editor, isolated Ubuntu Firecracker VMs, 1-click live
                  dev previews, contextual official docs, GitHub sync, and deterministic DSA judging
                  — ready in seconds.
                </p>

                <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <Link
                    to={isAuthenticated ? '/dashboard' : '/register'}
                    className="co-btn-primary inline-flex w-full items-center justify-center gap-2 px-5 py-3 text-sm sm:w-auto"
                  >
                    <span>{isAuthenticated ? 'LAUNCH WORKSPACE' : 'START CODING FREE'}</span>
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    to={isAuthenticated ? '/practice' : '/login'}
                    className="inline-flex w-full items-center justify-center gap-2 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-5 py-3 font-mono text-sm font-semibold uppercase tracking-[0.08em] text-slate-100 transition hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] sm:w-auto"
                  >
                    <Trophy className="h-4 w-4 text-[var(--co-accent)]" aria-hidden="true" />
                    <span>{isAuthenticated ? 'OPEN DSA ARENA' : 'SIGN IN'}</span>
                  </Link>
                </div>
              </div>

              <div className="mt-5 border-t border-[var(--co-border)] pt-3.5">
                <div className="mb-2 font-mono text-[11px] tracking-[0.14em] text-slate-400 uppercase">
                  SUPPORTED_RUNTIMES
                </div>
                <div className="flex flex-wrap gap-1.5" aria-label="Supported stacks">
                  {LANDING_STACK_BADGES.map((label) => (
                    <span
                      key={label}
                      className="border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-2 py-1 font-mono text-[11px] font-semibold tracking-wider text-slate-200 sm:px-2.5 sm:text-xs"
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Hero Right Interactive Multi-Tab Workbench */}
            <HeroWorkbenchPreview />
          </div>

          {/* Bottom Proof / Telemetry Metrics Strip — Grounds the Hero Frame */}
          <div className="grid grid-cols-2 gap-px border-t border-[var(--co-border)] bg-[var(--co-border)] sm:grid-cols-4">
            <div className="bg-[var(--co-bg-canvas)] px-3 py-2.5 font-mono sm:px-4">
              <div className="text-sm font-bold text-[var(--co-accent)] sm:text-base">
                17 TEMPLATES
              </div>
              <div className="text-[10px] uppercase text-slate-400 sm:text-[11px]">
                React · Next · FastAPI
              </div>
            </div>
            <div className="bg-[var(--co-bg-canvas)] px-3 py-2.5 font-mono sm:px-4">
              <div className="text-sm font-bold text-white sm:text-base">&lt; 300ms HMR</div>
              <div className="text-[10px] uppercase text-slate-400 sm:text-[11px]">
                Live Firecracker Preview
              </div>
            </div>
            <div className="bg-[var(--co-bg-canvas)] px-3 py-2.5 font-mono sm:px-4">
              <div className="text-sm font-bold text-white sm:text-base">36 DSA PROBLEMS</div>
              <div className="text-[10px] uppercase text-slate-400 sm:text-[11px]">
                8 Verdicts · Study Docs
              </div>
            </div>
            <div className="bg-[var(--co-bg-canvas)] px-3 py-2.5 font-mono sm:px-4">
              <div className="text-sm font-bold text-white sm:text-base">GEMINI + GROQ</div>
              <div className="text-[10px] uppercase text-slate-400 sm:text-[11px]">
                Dual AI · Secret Redaction
              </div>
            </div>
          </div>
        </section>

        {/* /02 CORE PRINCIPLES — Exposed Hairline Grid */}
        <section id="principles" aria-label="Core principles" className="mt-10 sm:mt-14">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--co-border)] pb-2.5">
            <span className="co-section-tag">/02 CORE PRINCIPLES</span>
            <span className="font-mono text-xs tracking-[0.14em] text-slate-400 uppercase">
              MODULAR_ARCHITECTURE
            </span>
          </div>

          <div className="grid gap-px border border-[var(--co-border)] bg-[var(--co-border)] sm:grid-cols-2 lg:grid-cols-3">
            {CORE_PRINCIPLES.map(({ code, title, icon: Icon, desc }) => (
              <div
                key={code}
                className="group min-w-0 bg-[var(--co-bg-surface)] p-5 transition hover:bg-[var(--co-bg-elevated)] sm:p-6"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] text-[var(--co-accent)] group-hover:border-[var(--co-accent)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-500">+ {code}</span>
                </div>
                <h2 className="mt-5 font-mono text-base font-bold tracking-[0.06em] text-white uppercase">
                  {title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-300">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* /03 SELECTED STACKS — 4-Column Modular Showcase */}
        <section id="stacks" aria-label="Selected stacks" className="mt-10 sm:mt-14">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--co-border)] pb-2.5">
            <span className="co-section-tag">/03 SELECTED STACKS</span>
            <Link
              to={isAuthenticated ? '/dashboard' : '/register'}
              className="font-mono text-xs font-semibold tracking-[0.12em] text-slate-200 uppercase hover:text-[var(--co-accent)]"
            >
              VIEW ALL 17 TEMPLATES ↗
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SELECTED_STACKS.map((stack) => (
              <Link
                key={stack.id}
                to={isAuthenticated ? '/dashboard' : '/register'}
                className="group flex min-w-0 flex-col justify-between border border-[var(--co-border)] bg-[var(--co-bg-surface)] transition hover:border-[var(--co-accent)]"
              >
                <div className="border-b border-[var(--co-border)] bg-[#060708] p-4 sm:p-5">
                  <div className="flex items-center justify-between">
                    <span
                      className={`px-2.5 py-1 font-mono text-xs font-bold uppercase ${stack.accent}`}
                    >
                      {stack.tag}
                    </span>
                    <span className="font-mono text-sm text-slate-500">+</span>
                  </div>
                  <pre className="mt-4 overflow-x-auto font-mono text-xs leading-relaxed text-slate-300 group-hover:text-white">
                    {stack.codePreview}
                  </pre>
                </div>
                <div className="flex items-center justify-between gap-2 p-4 sm:p-5">
                  <div className="min-w-0">
                    <h3 className="truncate font-mono text-base font-bold text-white uppercase">
                      {stack.id}
                    </h3>
                    <p className="mt-1 truncate font-mono text-xs text-slate-400">
                      {stack.subtitle}
                    </p>
                  </div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-[var(--co-border-strong)] text-slate-200 transition group-hover:border-[var(--co-accent)] group-hover:bg-[var(--co-accent)] group-hover:text-[var(--co-accent-contrast)]">
                    <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* /04 START BUILDING · /05 SYSTEM STATUS · /06 OFFICIAL DOCS */}
        <section
          id="system"
          aria-label="System telemetry and quick actions"
          className="mt-10 grid gap-px border border-[var(--co-border-strong)] bg-[var(--co-border)] sm:mt-14 lg:grid-cols-3"
        >
          {/* /04 CTA Block */}
          <div className="flex min-w-0 flex-col justify-between bg-[var(--co-bg-surface)] p-5 sm:p-7">
            <div>
              <span className="co-section-tag">/04</span>
              <h2 className="co-font-display mt-3 text-3xl leading-none font-bold uppercase text-white sm:text-4xl">
                SHIP YOUR
                <br />
                NEXT BUILD.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                Zero local setup. Zero config drift. Spin up React, Next.js, Express, FastAPI, or
                solve DSA in under 3 seconds.
              </p>
            </div>
            <Link
              to={isAuthenticated ? '/dashboard' : '/register'}
              className="co-btn-primary mt-6 inline-flex w-full items-center justify-center gap-2 px-6 py-3 text-sm sm:w-fit"
            >
              <span>LET&apos;S BUILD</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {/* /05 System Status Telemetry */}
          <div className="min-w-0 bg-[var(--co-bg-surface)] p-5 sm:p-7">
            <span className="co-section-tag">/05</span>
            <h2 className="mt-3 font-mono text-base font-bold tracking-[0.1em] text-white uppercase">
              SYSTEM STATUS
            </h2>
            <div className="mt-5 space-y-3.5 font-mono text-xs">
              {TELEMETRY_BARS.map((bar) => (
                <div key={bar.label}>
                  <div className="flex items-center justify-between gap-2 text-slate-300">
                    <span className="truncate">{bar.label}</span>
                    <span className="shrink-0 font-bold text-[var(--co-accent)]">{bar.value}</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full border border-[var(--co-border)] bg-[var(--co-bg-canvas)]">
                    <div
                      className="h-full bg-[var(--co-accent)]"
                      style={{ width: `${bar.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 inline-flex items-center gap-2 border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 px-3.5 py-2 font-mono text-xs font-bold tracking-[0.1em] text-[var(--co-accent)] uppercase">
              <span className="h-2.5 w-2.5 shrink-0 bg-[var(--co-accent)]" aria-hidden="true" />
              <span>ALL SYSTEMS OPERATIONAL</span>
            </div>
          </div>

          {/* /06 Official Docs Signal */}
          <div className="flex min-w-0 flex-col justify-between bg-[var(--co-bg-surface)] p-5 sm:p-7">
            <div>
              <span className="co-section-tag">/06</span>
              <h2 className="mt-3 flex items-center gap-2 font-mono text-base font-bold tracking-[0.1em] text-white uppercase">
                <BookOpen className="h-5 w-5 shrink-0 text-[var(--co-accent)]" aria-hidden="true" />
                <span>OFFICIAL DOCS SIGNAL</span>
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                Built-in contextual documentation links right beside Monaco and DSA challenges —
                MDN, React, TypeScript, Python 3, OpenJDK 21, cppreference, Express &amp; FastAPI.
              </p>
            </div>
            <Link
              to={isAuthenticated ? '/docs' : '/register'}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-5 py-3 font-mono text-sm font-semibold uppercase tracking-wider text-[var(--co-accent)] transition hover:border-[var(--co-accent)] hover:bg-[var(--co-accent)] hover:text-[var(--co-accent-contrast)] sm:w-fit"
            >
              <span>EXPLORE DOCS HUB</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      {/* Signature Cyber Brutalist Hazard Footer */}
      <footer className="mt-10 border-t border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] sm:mt-12">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-4 font-mono text-[11px] tracking-[0.1em] text-slate-300 uppercase sm:px-4 sm:text-xs sm:tracking-[0.12em]">
          <span className="font-bold text-[var(--co-accent)]">&gt; ACCESS GRANTED_</span>
          <span>CODEARENA IDE // SHARP-EDGE CYBER WORKBENCH</span>
        </div>
        <div className="co-hazard-stripe h-2.5 w-full" aria-hidden="true" />
      </footer>
    </div>
  );
}

export function LoginPage(): ReactElement {
  const { loginMutation } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const parsed = loginBodySchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Please check your credentials.');
      return;
    }

    try {
      await loginMutation.mutateAsync(parsed.data);
      pushToast('Signed in successfully.', 'success');
      const rawNext = searchParams.get('next');
      const safeNext =
        rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/dashboard';
      navigate(safeNext, { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to sign in right now.');
    }
  };

  return (
    <AuthLayout title="Sign in to CodeArena" subtitle="Enter your account credentials to continue.">
      <CookiesBlockedAlert />
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <Input
          id="login-email"
          label="Email address"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          id="login-password"
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          maxLength={128}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {errorMsg ? (
          <p
            role="alert"
            className="border border-rose-500/60 bg-rose-950/50 px-3.5 py-2.5 font-mono text-sm text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}
        <Button type="submit" className="w-full py-3" disabled={loginMutation.isPending}>
          {loginMutation.isPending ? 'AUTHENTICATING...' : 'SIGN IN ↗'}
        </Button>
      </form>
      <div className="mt-5 flex items-center justify-between border-t border-[var(--co-border)] pt-4 font-mono text-sm text-slate-300">
        <Link to="/forgot-password" className="text-[var(--co-accent)] hover:underline">
          Forgot password?
        </Link>
        <Link to="/register" className="text-[var(--co-accent)] hover:underline">
          Create account
        </Link>
      </div>
    </AuthLayout>
  );
}

export function RegisterPage(): ReactElement {
  const { pushToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedMsg, setSubmittedMsg] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const parsed = registerBodySchema.safeParse({ name, email, password, timezone });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Please check the form fields.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerUser(parsed.data);
      setSubmittedMsg(res.message);
      pushToast('Registration submitted. Check your inbox for verification.', 'success');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to register right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Passwords must be 8–128 characters. Disposable email domains are not allowed."
    >
      {submittedMsg ? (
        <div role="status" className="space-y-4">
          <p className="border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 p-4 font-mono text-xs text-[var(--co-accent)]">
            {submittedMsg}
          </p>
          <Link to="/login" className="co-btn-primary block w-full px-4 py-2.5 text-center text-xs">
            PROCEED TO SIGN IN ↗
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            id="reg-name"
            label="Full name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Input
            id="reg-email"
            label="Email address"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            id="reg-password"
            label="Password"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {errorMsg ? (
            <p
              role="alert"
              className="border border-rose-500/60 bg-rose-950/50 px-3 py-2 font-mono text-xs text-rose-200"
            >
              {errorMsg}
            </p>
          ) : null}
          <Button type="submit" className="w-full py-3" disabled={submitting}>
            {submitting ? 'PROVISIONING...' : 'CREATE ACCOUNT ↗'}
          </Button>
          <p className="border-t border-[var(--co-border)] pt-4 text-center font-mono text-sm text-slate-300">
            Already have an account?{' '}
            <Link to="/login" className="text-[var(--co-accent)] hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}

// Deduplicates single-use verification requests across React 19 StrictMode double-mounts
const verifyEmailRequestCache = new Map<string, Promise<unknown>>();

export function VerifyEmailPage(): ReactElement {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useAuth();
  const token = searchParams.get('token') ?? '';
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>(
    token ? 'loading' : 'error'
  );
  const [message, setMessage] = useState(
    token ? 'Verifying your email link...' : 'Missing verification token in URL.'
  );

  useEffect(() => {
    if (!token) return;
    let active = true;
    let pending = verifyEmailRequestCache.get(token);
    if (!pending) {
      pending = verifyEmailToken(token);
      verifyEmailRequestCache.set(token, pending);
    }

    void pending
      .then(() => {
        if (active) {
          setStatus('success');
          setMessage('Your email has been verified! You can now sign in.');
          void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setStatus('error');
          setMessage(
            err instanceof ApiClientError
              ? `${err.message} If you already clicked this link earlier, your account is already verified — try signing in below.`
              : 'Verification link is invalid or has expired.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [queryClient, token]);

  return (
    <AuthLayout title="Email verification" subtitle="Single-use account verification">
      <div role="status" className="space-y-4">
        <p
          className={`border p-4 font-mono text-xs ${
            status === 'success'
              ? 'border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 text-[var(--co-accent)]'
              : status === 'error'
                ? 'border-rose-500/60 bg-rose-950/40 text-rose-200'
                : 'border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] text-slate-200'
          }`}
        >
          {message}
        </p>
        <Link
          to={isAuthenticated ? '/dashboard' : '/login'}
          className="co-btn-primary block w-full px-4 py-2.5 text-center text-xs"
        >
          {isAuthenticated ? 'OPEN DASHBOARD ↗' : 'GO TO SIGN IN ↗'}
        </Link>
      </div>
    </AuthLayout>
  );
}

export function ForgotPasswordPage(): ReactElement {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const parsed = forgotPasswordBodySchema.safeParse({ email });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Enter a valid email.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await requestPasswordReset(parsed.data);
      setResultMsg(res.message);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to send reset link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="We will send a single-use password reset link to your email."
    >
      {resultMsg ? (
        <div role="status" className="space-y-4">
          <p className="border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 p-4 font-mono text-xs text-[var(--co-accent)]">
            {resultMsg}
          </p>
          <Link
            to="/login"
            className="block text-center font-mono text-xs text-[var(--co-accent)] hover:underline"
          >
            Back to Sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            id="forgot-email"
            label="Email address"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {errorMsg ? (
            <p role="alert" className="font-mono text-xs text-rose-400">
              {errorMsg}
            </p>
          ) : null}
          <Button type="submit" className="w-full py-2.5" disabled={submitting}>
            {submitting ? 'SENDING...' : 'SEND RESET LINK ↗'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage(): ReactElement {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const parsed = resetPasswordBodySchema.safeParse({ token, password });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? 'Invalid token or password.');
      return;
    }
    setSubmitting(true);
    try {
      await resetUserPassword(parsed.data);
      setDone(true);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="Resetting your password signs out all active sessions for security."
    >
      {done ? (
        <div role="status" className="space-y-4">
          <p className="border border-[var(--co-accent)]/60 bg-[var(--co-accent)]/10 p-4 font-mono text-xs text-[var(--co-accent)]">
            Password updated and all previous sessions revoked. Please sign in with your new
            password.
          </p>
          <Link to="/login" className="co-btn-primary block w-full px-4 py-2.5 text-center text-xs">
            SIGN IN ↗
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            id="reset-password"
            label="New password (8–128 characters)"
            type="password"
            autoComplete="new-password"
            required
            maxLength={128}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {errorMsg ? (
            <p role="alert" className="font-mono text-xs text-rose-400">
              {errorMsg}
            </p>
          ) : null}
          <Button type="submit" className="w-full py-2.5" disabled={submitting}>
            {submitting ? 'UPDATING...' : 'UPDATE PASSWORD ↗'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
