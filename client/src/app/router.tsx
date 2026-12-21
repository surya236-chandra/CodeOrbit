import { type ReactElement, Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import {
  ForgotPasswordPage,
  LandingPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage
} from '../features/auth/AuthPages';
import { ProtectedRoute } from '../features/auth/ProtectedRoute';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { DelayedSkeleton } from '../shared-ui/DelayedSkeleton';
import { DevUiPage, NotFoundPage } from '../shared-ui/DevUiPage';

// Heavy Monaco IDE & Practice bundles are lazy-loaded (PROJECT_PLAN.md §8 rule 3)
const LazyWorkspacePage = lazy(() => import('../features/workspace/WorkspacePage'));
const LazyPracticeDashboardPage = lazy(() => import('../features/practice/PracticeDashboardPage'));
const LazyProblemWorkspacePage = lazy(() => import('../features/practice/ProblemWorkspacePage'));
const LazyDocsHubPage = lazy(() => import('../features/docs-hub/DocsHubPage'));
const LazyGoalsAnalyticsPage = lazy(() => import('../features/goals/GoalsAnalyticsPage'));
const LazyExtensionsPage = lazy(() => import('../features/extensions/ExtensionsPage'));
const LazyAdminDashboardPage = lazy(() => import('../features/admin/AdminDashboardPage'));
const LazyAccountSettingsPage = lazy(() => import('../features/settings/AccountSettingsPage'));
const LazyGitHubCallbackPage = lazy(() => import('../features/workspace/GitHubCallbackPage'));

export function AppRouter(): ReactElement {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/dev/ui" element={<DevUiPage />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/workspace/:projectId"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={8} />
                  </div>
                }
              >
                <LazyWorkspacePage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/practice"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={8} />
                  </div>
                }
              >
                <LazyPracticeDashboardPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/practice/:slug"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={8} />
                  </div>
                }
              >
                <LazyProblemWorkspacePage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/docs"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={6} />
                  </div>
                }
              >
                <LazyDocsHubPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={6} />
                  </div>
                }
              >
                <LazyGoalsAnalyticsPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/extensions"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={6} />
                  </div>
                }
              >
                <LazyExtensionsPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/settings"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={6} />
                  </div>
                }
              >
                <LazyAccountSettingsPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={6} />
                  </div>
                }
              >
                <LazyAdminDashboardPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route
          path="/github/callback"
          element={
            <ProtectedRoute>
              <Suspense
                fallback={
                  <div className="mx-auto max-w-5xl p-8">
                    <DelayedSkeleton lines={4} />
                  </div>
                }
              >
                <LazyGitHubCallbackPage />
              </Suspense>
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
