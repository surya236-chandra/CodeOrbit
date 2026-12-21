import {
  forgotPasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resetPasswordBodySchema
} from '@codeorbit/shared';
import { Code2, ShieldCheck, Terminal } from 'lucide-react';
import { type FormEvent, type ReactElement, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { RootState } from '../../app/store';
import { ApiClientError } from '../../services/apiClient';
import { AuthLayout } from '../../shared-ui/Layouts';
import { Button, Card, Input } from '../../shared-ui/Primitives';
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

export function LandingPage(): ReactElement {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-[#0b1020] text-slate-100">
      <header className="border-b border-slate-800/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-white">
            <Code2 className="h-6 w-6 text-sky-400" aria-hidden="true" />
            <span>CodeOrbit IDE</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link to="/dev/ui" className="text-sm text-slate-400 hover:text-white">
              UI States
            </Link>
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="text-sm text-slate-200 hover:text-white">
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-sky-400"
                >
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-wider text-sky-400 uppercase">
            Phase 1 Foundation · Modular Monolith IDE
          </p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Write, run, and verify code securely in your browser.
          </h1>
          <p className="mt-4 text-base text-slate-300">
            CodeOrbit brings Monaco editing, isolated multi-language execution, DSA practice
            judging, GitHub integration, and timezone-aware coding analytics together in one clean
            workspace.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to={isAuthenticated ? '/dashboard' : '/register'}
              className="rounded-lg bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400"
            >
              {isAuthenticated ? 'Go to Dashboard' : 'Get Started Free'}
            </Link>
            <Link
              to="/login"
              className="rounded-lg border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Sign in
            </Link>
          </div>
        </div>

        <section aria-label="Platform capabilities" className="mt-16 grid gap-4 sm:grid-cols-3">
          <Card>
            <ShieldCheck className="h-5 w-5 text-emerald-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-white">Security First</h2>
            <p className="mt-1 text-sm text-slate-400">
              HttpOnly rotating refresh sessions, CSRF double-submit protection, fail-closed limits,
              and isolated execution containers.
            </p>
          </Card>
          <Card>
            <Code2 className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-white">Offline-Resilient Editor</h2>
            <p className="mt-1 text-sm text-slate-400">
              Versioned file saves with conflict resolution, revisions, and local offline buffering
              arriving in Phase 2.
            </p>
          </Card>
          <Card>
            <Terminal className="h-5 w-5 text-violet-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-white">Real Data Only</h2>
            <p className="mt-1 text-sm text-slate-400">
              Every metric on your dashboard reflects verified database state—never placeholder or
              hardcoded statistics.
            </p>
          </Card>
        </section>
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
  }, [token]);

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
          to="/login"
          className="block w-full rounded-lg bg-sky-500 px-4 py-2 text-center text-sm font-medium text-slate-950 hover:bg-sky-400"
        >
          Go to Sign in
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
