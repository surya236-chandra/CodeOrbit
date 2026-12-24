# CodeArena IDE — Complete Codebase Map (Frontend ↔ API ↔ Backend)

> **Start here whenever you want to find any file in 5 seconds.**
> This guide maps every folder, every screen, every API bridge, every backend module, and every external cloud service in `c:\CodeOrbit`.

---

## 1. The 5 Root Folders (Plain English)

| Folder                  | What It Is                                                                                                                       | Where It Runs in Production                                     |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| **`client/`**           | **Frontend** (React 19 + Vite 7 + TypeScript + Tailwind v4 + Monaco Editor)                                                      | **Vercel** (`https://codeorbit-ide.vercel.app`)                 |
| **`server/`**           | **Backend API** (Node.js 24 + Express 4 + Mongoose 9 + Socket.IO + Redis)                                                        | **Railway** (`https://codeorbit-api-production.up.railway.app`) |
| **`shared/`**           | **Shared Contract** (Zod request schemas, TypeScript DTOs, error codes, security helpers used by _both_ `client/` and `server/`) | Built into both `client/` and `server/`                         |
| **`runner/`**           | Optional local Docker code-execution microservice (cloud uses Vercel Firecracker microVMs)                                       | Local Docker (optional)                                         |
| **`terminal-service/`** | Optional local Docker PTY terminal microservice (cloud uses Vercel Firecracker microVMs)                                         | Local Docker (optional)                                         |
| **`docs/`**             | Architecture, security rules, graphical diagrams, anti-hallucination rules, OpenAPI spec, and memory logs                        | Documentation                                                   |

---

## 2. How Every Request Flows (Frontend ↔ Backend Link)

```mermaid
flowchart LR
  UI["Frontend Page\nclient/src/features/..."] --> SVC["Frontend API Client\nclient/src/services/..."]
  SVC --> HTTP["apiClient.ts\nfetch('/api/v1/...')"]
  HTTP --> PROXY["Vercel Rewrite\nvercel.json /api/*"]
  PROXY --> ROUTER["Backend Route Hub\nserver/src/routes/v1/index.ts"]
  ROUTER --> MOD["Backend Module\nserver/src/modules/<feature>/"]
  MOD --> DB["MongoDB Atlas\n& Railway Redis"]
  MOD --> CLOUD["Cloud Services\nFirecracker VM · Brevo · Gemini/Groq · GitHub"]
  SHARED["shared/src/schemas/\nShared Zod & Types"] -. validates both .-> SVC
  SHARED -. validates both .-> MOD
```

**Only 3 "Master Switchboard" files connect the entire app:**

1. **Frontend Pages / URLs:** `client/src/app/router.tsx`
2. **Frontend HTTP Bridge (cookies + CSRF + auto-refresh):** `client/src/services/apiClient.ts`
3. **Backend API Route Hub (mounts all 17 backend modules):** `server/src/routes/v1/index.ts`

---

## 3. Feature-by-Feature Map (Find Anything in 5 Seconds)

| Feature                                                  | Browser URL                                                                        | Frontend UI (`client/src/features/`)                                                       | Frontend API (`client/src/services/`)                 | Backend Module (`server/src/modules/`)                                            | Shared Schema (`shared/src/schemas/`)  |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------- |
| **Landing, Login, Signup, Verify Email, Reset Password** | `/`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password` | `auth/AuthPages.tsx`, `auth/ProtectedRoute.tsx`                                            | `authApi.ts`                                          | `auth/` (`routes.ts`, `controller.ts`, `service.ts`, `repository.ts`, `model.ts`) | `auth.ts`                              |
| **Dashboard & 17-Template Gallery**                      | `/dashboard`                                                                       | `dashboard/DashboardPage.tsx`, `dashboard/CreateSandboxModal.tsx`                          | `workspaceApi.ts`                                     | `projects/` + `server/src/seeds/templates.ts`                                     | `workspace.ts`                         |
| **IDE Editor, Tabs, File Tree & History**                | `/workspace/:projectId`                                                            | `workspace/WorkspacePage.tsx`, `workspace/FileExplorer.tsx`, `workspace/ConflictModal.tsx` | `workspaceApi.ts`                                     | `files/` + `workspace-sync/`                                                      | `workspace.ts`                         |
| **Run Code (JS, TS, Python, Java, C++)**                 | Inside `/workspace/:projectId`                                                     | `workspace/ExecutionPanel.tsx`                                                             | `executionApi.ts`, `socketClient.ts`                  | `executions/` (`vercelSandboxClient.ts`), `languages/`                            | `execution.ts`                         |
| **Live Linux Terminal, Auto Dev Server & Packages**      | Inside `/workspace/:projectId`                                                     | `workspace/TerminalPanel.tsx`, `workspace/PackagesPanel.tsx`                               | `phase7Api.ts` _(Terminal & Extensions API)_          | `terminal/` (`vercelTerminalSandbox.ts`, `service.ts`, `index.ts`)                | `terminalExtensions.ts`                |
| **Live Preview (Dev Server + Static HTML)**              | Inside `/workspace/:projectId`                                                     | `workspace/PreviewPanel.tsx`                                                               | `devtoolsApi.ts`, `phase7Api.ts`                      | `preview/`, `terminal/`                                                           | `devtools.ts`, `terminalExtensions.ts` |
| **AI Assistant (Gemini + Groq)**                         | Inside `/workspace/:projectId`                                                     | `workspace/AiAssistantPanel.tsx`                                                           | `goalsAiApi.ts`                                       | `ai/` (`provider.ts`, `service.ts`, `index.ts`)                                   | `goalsAi.ts`                           |
| **GitHub Connect, Import & Push**                        | `/github/callback` & Workspace                                                     | `workspace/GitHubSyncModal.tsx`, `workspace/GitHubCallbackPage.tsx`                        | `devtoolsApi.ts`                                      | `github/` (`client.ts`, `service.ts`, `index.ts`)                                 | `devtools.ts`                          |
| **Official Docs Sidebar & Docs Hub**                     | `/docs` & Workspace Sidebar                                                        | `docs-hub/DocsHubPage.tsx`, `workspace/WorkspaceDocsPanel.tsx`                             | `devtoolsApi.ts` + `client/src/lib/officialDocs.ts`   | `docs-hub/` + `server/src/seeds/docsCatalog.ts`                                   | `devtools.ts`                          |
| **DSA Practice Arena, Judge & Study Links**              | `/practice`, `/practice/:slug`                                                     | `practice/PracticeDashboardPage.tsx`, `practice/ProblemWorkspacePage.tsx`                  | `practiceApi.ts` + `client/src/lib/officialDocs.ts`   | `practice/` (`judge.ts`, `service.ts`) + `server/src/seeds/problems/`             | `practice.ts`                          |
| **Extensions Marketplace & Live IDE Runtime**            | `/extensions` & Workspace Sidebar                                                  | `extensions/ExtensionsPage.tsx`, `workspace/WorkspaceExtensionsPanel.tsx`                  | `phase7Api.ts` + `client/src/lib/extensionRuntime.ts` | `extensions/` (`service.ts`, `model.ts`, `index.ts`)                              | `terminalExtensions.ts`                |
| **Coding Streaks, Goals & Analytics**                    | `/analytics`                                                                       | `goals/GoalsAnalyticsPage.tsx` + `hooks/useActivityHeartbeat.ts`                           | `goalsAiApi.ts`                                       | `goals/`                                                                          | `goalsAi.ts`                           |
| **Profile, Appearance & Account Settings**               | `/settings`                                                                        | `settings/AccountSettingsPage.tsx`                                                         | `phase8Api.ts` _(Users & Admin API)_                  | `users/`                                                                          | `adminUsers.ts`                        |
| **Admin Console**                                        | `/admin`                                                                           | `admin/AdminDashboardPage.tsx`                                                             | `phase8Api.ts` _(Users & Admin API)_                  | `admin/`                                                                          | `adminUsers.ts`                        |
| **Health & Feature Flags**                               | `/api/v1/healthz`, `/readyz`, `/config/features`                                   | `executionApi.ts` (`fetchFeatureFlags`)                                                    | `executionApi.ts`                                     | `health/` + `server/src/config/features.ts`                                       | `api.ts`                               |

> **Quick naming note:** `client/src/services/phase7Api.ts` holds **Terminal + Extensions** API calls, and `client/src/services/phase8Api.ts` holds **User Settings + Admin** API calls.

---

## 4. "I Want to Edit X — Which File Do I Open?"

| Goal                                                                           | Open This File                                                                                                      |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Change colors, gradients, or the 4 developer themes                            | `client/src/styles/tokens.css`, `client/src/lib/theme.ts`, `client/src/lib/monaco/setup.ts`                         |
| Change the top navbar, brand logo, or page shell                               | `client/src/shared-ui/Layouts.tsx`, `client/src/shared-ui/Primitives.tsx`, `client/src/shared-ui/ThemeSwitcher.tsx` |
| Change the Landing Page, Login, Signup, or Verify Email screen                 | `client/src/features/auth/AuthPages.tsx`                                                                            |
| Add or modify a starter project template (React, Next, Vue, FastAPI...)        | `server/src/seeds/templates.ts` + `shared/src/schemas/workspace.ts` (`TEMPLATE_IDS`)                                |
| Add or modify a DSA practice problem                                           | `server/src/seeds/problems/catalog.ts` or `server/src/seeds/problems/beginnerCatalog.ts`                            |
| Add an official docs link or DSA topic study link                              | `client/src/lib/officialDocs.ts` and `server/src/seeds/docsCatalog.ts`                                              |
| Add a built-in declarative extension (snippets, theme, commands)               | `server/src/modules/extensions/service.ts` (`STARTER_EXTENSIONS`)                                                   |
| Edit email templates (Verify Email, Reset Password) or Brevo/SMTP sending      | `server/src/core/mail/templates.ts` and `server/src/core/mail/mailer.ts`                                            |
| Edit Firecracker sandbox VM behavior (`start-dev`, ports, `npm`/`pip` install) | `server/src/modules/terminal/vercelTerminalSandbox.ts` and `server/src/core/sandbox/vercelSandboxBase.ts`           |
| Edit AI providers (Gemini / Groq / Ollama) or prompt safety                    | `server/src/modules/ai/provider.ts` and `server/src/modules/ai/service.ts`                                          |
| Change environment variables or default limits                                 | `server/src/config/env.ts`, `server/src/config/limits.ts`, `.env` (local), Railway Variables (cloud)                |
| Change Vercel `/api/*` same-origin proxy or HTTP headers                       | `vercel.json` and `client/vercel.json`                                                                              |

---

## 5. Inside `server/src/` — How Backend Folders Are Layered

```text
server/src/
├── server.ts            # Process entry point: loads .env, connects Mongo + Redis, boots HTTP + Socket.IO
├── app.ts               # Express app factory (Helmet, CORS, Cookies, NoSQL sanitize, mounts /api/v1)
├── config/              # Zod env validation (env.ts), feature flags (features.ts), limits, Pino redacting logger
├── core/                # Shared infrastructure (NEVER business logic):
│   ├── db/              #   MongoDB connection (mongo.ts)
│   ├── redis/           #   Redis connection (client.ts)
│   ├── mail/            #   Brevo HTTPS / Resend HTTPS / SMTP mailer + HTML email templates
│   ├── sandbox/         #   Vercel Firecracker base snapshot manager (vercelSandboxBase.ts)
│   ├── security/        #   Argon2id passwords, JWT rotation, CSRF, AES-256-GCM crypto, rate limiter
│   ├── http/            #   Request ID, standard JSON envelope, central errorHandler, 404
│   ├── audit/           #   Append-only AuditLog MongoDB model
│   └── utils/           #   ZIP bomb/traversal defense, BOM/CRLF helpers
├── middleware/          # Auth JWT cookie verifier (auth.ts) & Zod request validator (validate.ts)
├── routes/v1/index.ts   # Mounts all 17 modules onto /api/v1/*
├── modules/             # 17 isolated business domains (each has its own model, service, routes, tests)
├── seeds/               # Starter templates (17), DSA problems, curated Docs Hub catalog
├── sockets/             # Authenticated Socket.IO namespaces (/executions, /terminal)
└── scripts/             # CLI tools: checkConnections.ts, seedAdmin.ts, restoreTest.ts
```

## 6. Inside `client/src/` — How Frontend Folders Are Layered

```text
client/src/
├── main.tsx             # React root mount
├── app/                 # App.tsx (providers + theme init), router.tsx (all URLs), store.ts (Redux workspace state)
├── features/            # 9 page/feature folders (each owns its own UI components, zero cross-feature imports)
├── services/            # Typed HTTP fetch wrappers talking to /api/v1/* via apiClient.ts
├── shared-ui/           # Reusable design system (Layouts, Primitives, LanguageBadge, ThemeSwitcher, Toast, Skeleton)
├── lib/                 # Pure client logic: theme.ts, extensionRuntime.ts, officialDocs.ts, offlineBuffer.ts, monaco/setup.ts
├── hooks/               # useAuth.ts, useOnlineStatus.ts, useActivityHeartbeat.ts
├── copy/                # User-facing error messages mapped from shared/ error codes
└── styles/              # index.css + tokens.css (4 synchronized dark developer themes)
```
