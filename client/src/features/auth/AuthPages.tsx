import {
  forgotPasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema
} from '@codeorbit/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  Bot,
  Code2,
  Cpu,
  GitBranch,
  Globe,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trophy
} from 'lucide-react';
import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { RootState } from '../../app/store';
import { ApiClientError } from '../../services/apiClient';
import { AuthLayout } from '../../shared-ui/Layouts';
import { Button, Card, Input } from '../../shared-ui/Primitives';
import { ThemeSwitcher } from '../../shared-ui/ThemeSwitcher';
import { useToast } from '../../shared-ui/ToastProvider';
import { useAuth } from '../../hooks/useAuth';
import {
  registerUser,
  requestPasswordReset,
  resetUserPassword,
  verifyEmailToken
} from '../../services/authApi';

function CookiesBlockedAlert(): ReactElement | null {
  const blocked = useSelector((state: RootState) => state.ui.cookiesBlockedWarning);
  if (!blocked) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-lg border border-amber-500/40 bg-amber-950/40 p-3 text-xs text-amber-200"
    >
      Your browser appears to be blocking authentication cookies. Enable cookies for this site and
      reload to sign in.
    </div>
  );
}

const LANDING_STACK_BADGES = [
  { label: 'React 19', cls: 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200' },
  { label: 'Next.js', cls: 'border-violet-400/35 bg-violet-500/15 text-violet-200' },
  { label: 'Vue 3', cls: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200' },
  { label: 'Svelte 5', cls: 'border-orange-400/35 bg-orange-500/15 text-orange-200' },
  { label: 'TypeScript', cls: 'border-sky-400/35 bg-sky-500/15 text-sky-200' },
  { label: 'Express API', cls: 'border-lime-400/35 bg-lime-500/15 text-lime-200' },
  { label: 'Python FastAPI', cls: 'border-teal-400/35 bg-teal-500/15 text-teal-200' },
  { label: 'Java 21', cls: 'border-rose-400/35 bg-rose-500/15 text-rose-200' },
  { label: 'C++ 17', cls: 'border-purple-400/35 bg-purple-500/15 text-purple-200' }
] as const;

export function LandingPage(): ReactElement {
  const { isAuthenticated } = useAuth();

  return (
    <div className="co-hero-canvas min-h-screen text-[var(--co-text-primary)]">
      <header className="co-header-bar sticky top-0 z-20 border-b backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
          <Link to="/" className="flex items-center gap-2.5 text-lg font-bold text-white">
            <span className="co-brand-pill flex h-8 w-8 items-center justify-center rounded-lg shadow">
              <Code2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>CodeOrbit IDE</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <ThemeSwitcher compact />
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="co-btn-primary rounded-lg px-4 py-2 text-sm font-semibold transition"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-slate-800/70 hover:text-white"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="co-btn-primary rounded-lg px-4 py-2 text-sm font-semibold transition"
                >
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
              <Sparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
              <span>Cloud Firecracker VMs · 17 Starter Templates · Dual AI</span>
            </div>

            <h1 className="mt-5 text-4xl font-bold tracking-tight text-white sm:text-5xl">
              Build, run, and debug{' '}
              <span className="bg-gradient-to-r from-[var(--co-accent)] via-[var(--co-accent-secondary)] to-[var(--co-accent-tertiary)] bg-clip-text text-transparent">
                full-stack apps &amp; DSA
              </span>{' '}
              in your browser.
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
              CodeOrbit combines a VS Code-style Monaco workbench, live Ubuntu Firecracker
              sandboxes, 1-click live dev previews, contextual official documentation, GitHub sync,
              and deterministic DSA judging — ready in seconds with zero local setup.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to={isAuthenticated ? '/dashboard' : '/register'}
                className="co-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition"
              >
                <Cpu className="h-4 w-4" aria-hidden="true" />
                <span>{isAuthenticated ? 'Launch Workspace' : 'Start Coding Free'}</span>
              </Link>
              <Link
                to={isAuthenticated ? '/practice' : '/login'}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:brightness-110"
              >
                <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span>{isAuthenticated ? 'Practice DSA' : 'Sign in'}</span>
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap gap-1.5" aria-label="Supported stacks">
              {LANDING_STACK_BADGES.map((item) => (
                <span
                  key={item.label}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium ${item.cls}`}
                >
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          {/* Authentic Dark IDE Window Preview */}
          <div className="lg:col-span-5">
            <div className="overflow-hidden rounded-2xl border border-[var(--co-border-strong)] bg-[#0b1122] shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/90 px-3.5 py-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                  <span className="ml-2 font-mono text-slate-300">src/App.jsx</span>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Vite :5173 Live
                </span>
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-200">
                <code>
                  <span className="text-violet-400">import</span>{' '}
                  <span className="text-sky-300">{'{ useState }'}</span>{' '}
                  <span className="text-violet-400">from</span>{' '}
                  <span className="text-emerald-300">&apos;react&apos;</span>;{'\n\n'}
                  <span className="text-violet-400">export default function</span>{' '}
                  <span className="text-sky-300">App</span>() {'{\n'}
                  {'  '}
                  <span className="text-violet-400">const</span> [runs, setRuns] ={' '}
                  <span className="text-sky-300">useState</span>(
                  <span className="text-amber-300">1</span>);{'\n'}
                  {'  '}
                  <span className="text-violet-400">return</span> (
                  <span className="text-cyan-300">&lt;button</span>{' '}
                  <span className="text-violet-300">onClick</span>={'{() => setRuns(r => r + 1)}'}
                  <span className="text-cyan-300">&gt;</span>
                  {'\n    Live HMR Runs: {runs}\n  '}
                  <span className="text-cyan-300">&lt;/button&gt;</span>);{'\n'}
                  {'}'}
                </code>
              </pre>
              <div className="border-t border-slate-800 bg-slate-950/90 px-4 py-2.5 font-mono text-[11px]">
                <div className="flex items-center gap-1.5 text-emerald-400">
                  <Terminal className="h-3 w-3" aria-hidden="true" />
                  <span>/vercel/workspace $ npm run dev</span>
                </div>
                <div className="mt-1 text-slate-400">
                  VITE ready in 280 ms · Hot-reload synced from Monaco
                </div>
              </div>
            </div>
          </div>
        </div>

        <section
          aria-label="Platform capabilities"
          className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <Card>
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300">
              <Cpu className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-white">Firecracker Cloud Sandboxes</h2>
            <p className="mt-1 text-sm text-slate-400">
              Isolated Ubuntu microVMs with Node 24, Python 3.14, Java 21, C++ 17, npm/pnpm/pip, and
              instant live port previews.
            </p>
          </Card>

          <Card>
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-300">
              <Globe className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-white">
              1-Click Live Preview &amp; HMR
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Boot React, Next.js, Vue, Svelte, Express, or FastAPI with one click — edits in Monaco
              hot-reload directly inside your VM.
            </p>
          </Card>

          <Card>
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300">
              <Bot className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-white">Dual AI Assistant</h2>
            <p className="mt-1 text-sm text-slate-400">
              Switch between Google Gemini and Groq models for workspace-aware explanations and
              debugging with automatic secret redaction.
            </p>
          </Card>

          <Card>
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
              <Trophy className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-white">
              DSA Practice &amp; Study Docs
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              36 original challenges judged across 8 canonical verdicts, paired with topic study
              suggestions and official reference links.
            </p>
          </Card>

          <Card>
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-300">
              <GitBranch className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-white">
              GitHub Sync &amp; Official Docs
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Import repositories, scan for leaked secrets before every push, and browse official
              framework docs directly inside the IDE sidebar.
            </p>
          </Card>

          <Card>
            <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-base font-semibold text-white">
              Security &amp; Offline Resilience
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              HttpOnly rotating sessions, CSRF protection, IndexedDB offline buffering, 3-way
              conflict resolution, and versioned file history.
            </p>
          </Card>
        </section>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--co-border)] bg-[var(--co-bg-surface)]/80 px-5 py-4 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span>
              Official docs built right in — MDN, React, TypeScript, Python, OpenJDK 21,
              cppreference, Express &amp; FastAPI.
            </span>
          </div>
          <Link
            to={isAuthenticated ? '/docs' : '/register'}
            className="font-semibold text-[var(--co-accent)] hover:underline"
          >
            Explore Docs Hub →
          </Link>
        </div>
      </main>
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
    <AuthLayout title="Sign in to CodeOrbit" subtitle="Enter your account credentials to continue.">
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
          <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">
            {errorMsg}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
          {loginMutation.isPending ? 'Signing in...' : 'Sign in'}
        </Button>
      </form>
      <div className="mt-5 flex items-center justify-between text-xs text-slate-400">
        <Link to="/forgot-password" className="text-sky-400 hover:underline">
          Forgot password?
        </Link>
        <Link to="/register" className="text-sky-400 hover:underline">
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
      title="Create your CodeOrbit account"
      subtitle="Passwords must be 8–128 characters. Disposable email domains are not allowed."
    >
      {submittedMsg ? (
        <div role="status" className="space-y-4">
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-4 text-sm text-emerald-200">
            {submittedMsg}
          </p>
          <Link
            to="/login"
            className="block w-full rounded-lg bg-sky-500 px-4 py-2 text-center text-sm font-medium text-slate-950 hover:bg-sky-400"
          >
            Proceed to Sign in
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
            <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-300">
              {errorMsg}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Creating account...' : 'Create account'}
          </Button>
          <p className="text-center text-xs text-slate-400">
            Already have an account?{' '}
            <Link to="/login" className="text-sky-400 hover:underline">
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
          className={`rounded-lg border p-4 text-sm ${
            status === 'success'
              ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
              : status === 'error'
                ? 'border-red-500/40 bg-red-950/40 text-red-200'
                : 'border-slate-700 bg-slate-800/60 text-slate-200'
          }`}
        >
          {message}
        </p>
        <Link
          to={isAuthenticated ? '/dashboard' : '/login'}
          className="co-btn-primary block w-full rounded-lg px-4 py-2 text-center text-sm font-semibold transition"
        >
          {isAuthenticated ? 'Open Dashboard' : 'Go to Sign in'}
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
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-4 text-sm text-emerald-200">
            {resultMsg}
          </p>
          <Link to="/login" className="block text-center text-sm text-sky-400 hover:underline">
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
            <p role="alert" className="text-sm text-red-400">
              {errorMsg}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Sending...' : 'Send reset link'}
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
          <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-4 text-sm text-emerald-200">
            Password updated and all previous sessions revoked. Please sign in with your new
            password.
          </p>
          <Link
            to="/login"
            className="block w-full rounded-lg bg-sky-500 px-4 py-2 text-center text-sm font-medium text-slate-950 hover:bg-sky-400"
          >
            Sign in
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
            <p role="alert" className="text-sm text-red-400">
              {errorMsg}
            </p>
          ) : null}
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? 'Updating...' : 'Update password'}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
