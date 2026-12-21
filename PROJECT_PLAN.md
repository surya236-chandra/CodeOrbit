# CodeOrbit IDE — Master Project Plan

> **Owner:** Surya · **Repo:** `surya236-chandra/CodeOrbit` · **Status:** Planning (Phase 0)
> **Source of truth for scope:** `CodeOrbit_IDE.pdf` (33-section product spec)
> **This file answers:** _What_ we build, _why_ each piece exists, _how_ we build it safely, and _when_ (in what order).

---

## Table of Contents

1. [How to use this document](#1-how-to-use-this-document)
2. [Product summary](#2-product-summary)
3. [Engineering method: "Loop Engineering"](#3-engineering-method-loop-engineering)
4. [Spec review: conflicts and gaps found in the PDF](#4-spec-review-conflicts-and-gaps-found-in-the-pdf)
5. [Scope tiers (MVP → Full)](#5-scope-tiers-mvp--full)
6. [Architecture decisions (ADRs)](#6-architecture-decisions-adrs)
7. [Modular structure — backend](#7-modular-structure--backend)
8. [Modular structure — frontend](#8-modular-structure--frontend)
9. [Workers and shared packages](#9-workers-and-shared-packages)
10. [Data model (original + additions)](#10-data-model-original--additions)
11. [API conventions and endpoint map](#11-api-conventions-and-endpoint-map)
12. [Phase-by-phase build plan](#12-phase-by-phase-build-plan)
13. [Cross-cutting: security](#13-cross-cutting-security)
14. [Cross-cutting: testing](#14-cross-cutting-testing)
15. [Master edge-case register](#15-master-edge-case-register)
16. [Risk register and rollback plan](#16-risk-register-and-rollback-plan)
17. [Git workflow and commit rules](#17-git-workflow-and-commit-rules)
18. [Environment variables](#18-environment-variables)
19. [Definition of Done](#19-definition-of-done)
20. [Progress tracker](#20-progress-tracker)
21. [Edge-case handling playbook](#21-edge-case-handling-playbook)
22. [Error code catalogue](#22-error-code-catalogue)

---

## 1. How to use this document

- Work **one module at a time**. Never start a module until the previous module's **Gate** (acceptance checklist) is green.
- Every module in Section 12 has: **What / Why / When / How / Loop / Edge cases / Gate / Rollback**.
- Update Section 20 (Progress tracker) and the **Decision log** (Section 6) after every module.
- If something in the PDF and this file disagree, **this file wins**, because it records the conflicts we resolved (Section 4).

---

## 2. Product summary

**CodeOrbit** is a browser-based coding IDE with: auth, project/file management, Monaco editor, sandboxed multi-language execution, interactive terminal, live preview, GitHub integration, AI assistant, custom extensions, DSA practice judge, daily goals/analytics, docs hub, and admin dashboard.

**Why this project exists:** a flagship MERN portfolio piece showing frontend, backend, DB design, auth, WebSockets, security, Docker, Redis, AI integration and system design.

**Non-goals (v1):** real-time multi-user collaboration, running arbitrary VS Code extensions, public multi-tenant hosting at scale, paid billing, mobile-native apps.

---

## 3. Engineering method: "Loop Engineering"

Goal: **never risk the whole project**. Every change is small, verified, and reversible.

### 3.1 The Module Loop (applies to every module)

```
┌─► 1. SLICE      Cut the smallest vertical slice (DB → API → UI) that works end to end
│   2. CONTRACT   Write Zod schemas, API shape, types, error codes BEFORE code
│   3. TEST-FIRST Write failing tests (unit + integration) for the contract
│   4. BUILD      Implement the thinnest code that passes
│   5. VERIFY     lint + typecheck + tests + build + manual checklist
│   6. HARDEN     Walk the edge-case list for this module; add a test per case
│   7. GATE       All acceptance criteria green? If NO → back to step 4 (max 3 loops)
│   8. FREEZE     Merge PR, tag `phaseN-moduleX`, update this file
└── 9. RETRO      What broke? What was missing? Update plan + risk register
```

### 3.2 The Step Loop (inside step 4)

`DO → CHECK → FIX → RE-CHECK`. Rules:

- Max **3 fix iterations** per failure. After that: stop, `git stash`/revert to last tag, re-read the contract, and ask whether the _design_ is wrong, not the code.
- Never "fix" a failing test by weakening it without writing the reason in the PR.
- Never suppress errors/linters to go green (spec rule 15).

### 3.3 Risk containment rules

| Rule                                                                                                      | Purpose                                              |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **Feature flags** (`FEATURE_*` env + `/api/v1/config/features`) for terminal, AI, extensions, GitHub push | A broken module can be switched off without redeploy |
| **One branch per module** (`feat/<phase>-<module>`)                                                       | Small PRs, easy revert                               |
| **Tag at every green gate** (`p2-editor-v1`)                                                              | Instant rollback point                               |
| **No cross-module imports except through the module's `index.js` public API**                             | Prevents tangling                                    |
| **Vertical slice first, polish later**                                                                    | Always have a running app                            |
| **Runner isolated from the start**                                                                        | Security cannot be bolted on later                   |
| **Fail closed** on Redis/DB failure for security limits                                                   | No silent bypass                                     |
| **Seed script + `docker compose up` reproducible from clean clone**                                       | Environment never "works on my machine"              |

### 3.4 Module contract (every backend module must expose)

```
module/
  index.js          # public API only (routes registrar + service exports)
  routes.js         # HTTP wiring only, no logic
  controller.js     # parse → call service → shape response
  service.js        # business logic, no req/res objects
  repository.js     # ALL DB access for this module
  validators.js     # Zod schemas
  model.js          # Mongoose schema
  __tests__/        # unit (service) + integration (routes)
```

Rule: `controller → service → repository`. Controllers never touch Mongoose; services never touch `req/res`.

---

## 4. Spec review: conflicts and gaps found in the PDF

I read all 33 sections. The spec is strong on features and security intent. These are the **conflicts** (the PDF contradicts itself or reality) and **gaps** (needed but not mentioned). Each has a resolution so we are not blocked later.

### 4.1 Conflicts (and how this plan resolves them)

| #   | Conflict in PDF                                                                                                                                                                          | Resolution                                                                                                                                                                                                |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C1  | **Roadmap vs "Recommended starting scope":** roadmap puts the interactive terminal in Phase 3 with execution, but the final section says add the terminal _after_ the six core features. | Terminal moves to **Phase 7 (post-MVP)**. Phase 3 delivers **non-interactive execution only**.                                                                                                            |
| C2  | **Storage 5 MB/user vs templates:** React+Vite / Node / MERN templates need `node_modules` (100s of MB). Cloning real GitHub repos also exceeds 5 MB.                                    | Quota counts **source files only**. `node_modules`, `.git` objects, build output live in **ephemeral runner workspace**, never in MongoDB. Default quota raised to **25 MB** (configurable).              |
| C3  | **Files stored in MongoDB vs terminal/git needing a real filesystem.** The terminal, `git`, `npm`, and dev servers operate on disk, but the spec stores files in MongoDB.                | **DB is source of truth.** Introduce a **Workspace Sync Service**: materialize files to a per-session runner dir → run → diff changes back to DB (see ADR-006). Biggest hidden complexity in the project. |
| C4  | **Active terminal sessions = 1 vs "open multiple terminal sessions".**                                                                                                                   | Limit is **sessions per user = 1 workspace container, up to 3 shells inside it** (configurable).                                                                                                          |
| C5  | **Execution timeout 10 s vs "run development servers".**                                                                                                                                 | Two job classes: `run` (10 s hard limit) and `session` (dev server/terminal, idle timeout 5 min, max lifetime 60 min).                                                                                    |
| C6  | **Vercel Hobby frontend + Express/WebSocket backend "local or free host".** Vercel does not host long-lived WebSocket servers.                                                           | Frontend on Vercel; **backend + runner + terminal on one VPS/local machine** (Render/Railway/Fly free tiers sleep or lack Docker). Demo mode = local Docker Compose + tunnel.                             |
| C7  | **Upstash Free (500k commands/month) + Redis-backed queue.** BullMQ polls constantly and burns the monthly quota in days.                                                                | Local Redis (Docker) for dev and demo. Upstash only for rate-limit/cache (REST, low volume). Queue uses **local Redis only**.                                                                             |
| C8  | **Sessions collection and Redis "distributed session coordination".** Two sources of truth for sessions.                                                                                 | Refresh-token records live in **MongoDB (authoritative, TTL)**. Redis only caches revocation list.                                                                                                        |
| C9  | **Hidden test cases "must not be exposed to AI assistant"** but AI gets "context-aware" project chat.                                                                                    | AI context builder has an **allow-list**; practice workspace excludes `TestCases` collection; tested explicitly (Phase 5/6).                                                                              |
| C10 | **Execution memory 256–512 MB with JVM/Kotlin/.NET.** JVM languages often need more headroom.                                                                                            | Per-language limits in the registry (`java: 512MB + -Xmx`). Defaults differ per runtime.                                                                                                                  |

### 4.2 Gaps (missing from the PDF)

**Infrastructure / platform**

- **G1 Email delivery** — verification & password reset need an SMTP/API provider (Resend, Brevo free, or Mailpit locally). Not listed anywhere.
- **G2 Preview isolation** — "isolated preview origin" needs a separate domain/subdomain (`*.preview.localhost` locally). No plan stated.
- **G3 Backups & restore** — no MongoDB backup/restore procedure.
- **G4 Observability** — logs are mentioned; no metrics, health checks, or uptime endpoints (`/healthz`, `/readyz`).
- **G5 Docker-in-Docker / runner control** — how the API talks to Docker safely (never mount `docker.sock` into the API). Needs a dedicated runner service with a narrow API.
- **G6 Windows dev notes** — `node-pty` needs build tools on Windows; Docker Desktop/WSL2 required. Document it.
- **G7 Container image supply** — images for ~18 languages are huge. Need image build/versioning/pull policy and disk budget.
- **G8 CI/CD detail** — workflow files, required checks, secret handling.

**Application**

- **G9 Optimistic concurrency** — spec says "detect versions" but no `version` increment/`If-Match` protocol is defined.
- **G10 Idempotency keys** — required for executions, commits, submissions.
- **G11 Judge comparison rules** — whitespace trimming, floating-point tolerance, multiple valid answers (special judge), line endings.
- **G12 Problem content pipeline** — original problems + seed format + licensing (no copied LeetCode text).
- **G13 Time tracking heartbeat protocol** — how "active coding time" is measured (focus + input events, heartbeat interval, offline gaps).
- **G14 Streak/timezone algorithm** — DST changes, travel, midnight boundary.
- **G15 Admin bootstrap** — how the first admin is created (seed/CLI, never a public route).
- **G16 Account lifecycle** — deletion grace period, export format, cascade order.
- **G17 Brute-force & abuse controls** — login attempt throttling, account lockout, CAPTCHA option, disposable-email handling.
- **G18 Secret key management** — encryption key for stored GitHub tokens, key rotation.
- **G19 API docs** — no OpenAPI/Swagger spec.
- **G20 Accessibility testing** — requirements listed, no test method.
- **G21 Monaco in Vite** — web-worker configuration is a known stumbling block.
- **G22 File import safety** — zip bombs, symlinks, binary files (spec only says "ZIP limits").
- **G23 Binary & large-file policy** — images/PDF in projects: store? block? (Spec: only text ≤256 KB.)
- **G24 Offline mode** — "preserve unsaved changes locally": IndexedDB schema, merge strategy on reconnect.
- **G25 i18n/time formats** — not required; mark explicitly out of scope.
- **G26 Legal pages** — Terms, Privacy, acceptable-use for a code-execution product.
- **G27 Data retention** — execution history/submissions/AI conversation retention policy.
- **G28 Feature-flag service** — referenced here, not in PDF.

**Missing collections**: `EmailTokens` (verify/reset), `Languages` (registry cache), `Templates`, `Bookmarks` (docs), `Notes`, `Reports` (abuse), `DailyStats` (aggregate for heatmap/streak), `Counters`/`Quotas`, `FeatureFlags`, `WorkspaceSessions`.

**Missing endpoints**: `/auth/verify-email`, `/auth/github`, `/auth/github/callback`, `/auth/sessions`, `/users/me`, `/users/me/export`, `/projects/:id/files/:fileId/revisions`, `/projects/:id/export`, `/projects/:id/search`, `/settings`, `/profile/:username`, `/activities/heartbeat`, `/docs/bookmarks`, `/terminal/sessions`, `/preview/*`, `/admin/*`, `/healthz`, `/readyz`, `/config/features`.

---

## 5. Scope tiers (MVP → Full)

| Tier                       | Contents                                                                                                                         | Phases               |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **MVP (must ship)**        | Auth, dashboard, projects + files, Monaco editor, execution (JS/Java/Python/C++), DSA practice mode, GitHub import + commit/push | Phases 0–4, plus 5.1 |
| **v1.0 (portfolio-ready)** | Goals/analytics, docs hub, AI assistant, admin dashboard, live preview (static HTML/JS)                                          | Phases 5–6 and 8     |
| **v1.1 (differentiators)** | Interactive terminal, custom extensions (declarative), React preview via dev server                                              | Phase 7              |
| **v2 (optional)**          | More languages, LSP, executable extensions, Google auth, 2FA                                                                     | Later                |

> The original PDF roadmap had 7 phases. This plan uses 9 (Phase 0 to Phase 8) because of conflict C3 (workspace sync) and the extra testing and hardening work.

---

## 6. Architecture decisions (ADRs)

Format: **Decision → Why → Trade-off**. Append new ADRs here as the project evolves.

| ID      | Decision                                                                                                                                                   | Why                                                        | Trade-off                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ADR-001 | **Modular monolith** (single Express app, feature modules) + 2 workers (runner, terminal)                                                                  | Matches spec §20; avoids microservice overhead             | Must enforce module boundaries by convention + lint                                                |
| ADR-002 | **JavaScript with JSDoc + Zod** first; migrate shared types to TypeScript later _(or start in TS if comfortable)_                                          | Faster for solo learning; Zod gives runtime safety         | Less compile-time safety. **Recommended: use TypeScript on the server from the start** if possible |
| ADR-003 | **JWT access (15 min) + rotating refresh (7 d) in HTTP-only cookies**                                                                                      | Spec §6                                                    | Needs CSRF defense (double-submit token) for cookie auth                                           |
| ADR-004 | **Runner as separate service with narrow HTTP/queue API**; API never touches Docker                                                                        | Spec §11, gap G5                                           | More moving parts in dev                                                                           |
| ADR-005 | **Local Redis (Docker) for queue/locks; Upstash only for rate limit/cache**                                                                                | Conflict C7                                                | Two Redis configs                                                                                  |
| ADR-006 | **DB = source of truth; Workspace Sync Service materializes to disk per session**                                                                          | Conflict C3                                                | Complexity; needs conflict handling and size caps                                                  |
| ADR-007 | **Monaco + own extension API (declarative manifests)**                                                                                                     | Spec §16                                                   | No VS Code extension compatibility                                                                 |
| ADR-008 | **Execution via ephemeral Docker containers**, rootless where possible, `--network none`, cgroup limits; **gVisor/Firecracker documented as upgrade path** | Spec §11 warns Docker alone is not a hostile-code boundary | Portfolio demo is safe only for trusted/limited users; document honestly                           |
| ADR-009 | **Zod schemas in `shared/` used by both client and server**                                                                                                | Single contract                                            | Build tooling for shared package                                                                   |
| ADR-010 | **Pagination = cursor-based** for big lists (submissions, executions, activities)                                                                          | Scales better than skip/limit                              | Slightly more client code                                                                          |
| ADR-011 | **All limits come from env/config service**, never hard-coded                                                                                              | Spec §27                                                   | Config validation needed at boot                                                                   |
| ADR-012 | **Feature flags** gate risky modules                                                                                                                       | Loop engineering §3.3                                      | Small flag service                                                                                 |

---

## 7. Modular structure — backend

```
server/src/
├── app.js                     # express app factory (no listen) — testable
├── server.js                  # http + socket.io bootstrap, graceful shutdown
├── config/
│   ├── env.js                 # Zod-validated env; app refuses to boot if invalid
│   ├── limits.js              # quotas/limits loaded from env (spec §27)
│   ├── features.js            # feature flags
│   └── logger.js              # pino + redaction rules
├── core/                      # cross-cutting, no business logic
│   ├── http/                  # requestId, errorHandler, notFound, response helpers
│   ├── errors/                # AppError classes + error code catalogue
│   ├── security/              # helmet, cors, csrf, sanitize, rateLimit
│   ├── db/                    # mongoose connection, transactions helper
│   ├── redis/                 # redis client, degrade-safe wrapper, locks
│   └── utils/                 # pathSafe, hash, crypto (AES-GCM), time (tz-aware)
├── middleware/                # auth, requireRole, validate(zod), idempotency, ownership
├── modules/                   # ← each follows the Module Contract (§3.4)
│   ├── auth/                  # register, login, refresh rotation, verify, reset, oauth
│   ├── users/                 # profile, settings, export, delete
│   ├── projects/
│   ├── files/                 # CRUD, revisions, quotas, search, zip import/export
│   ├── workspace-sync/        # materialize/diff between DB and runner disk (ADR-006)
│   ├── languages/             # language registry + feature flags per language
│   ├── executions/            # job create/status/cancel, history, queue status
│   ├── terminal/              # session registry, socket namespace, auth
│   ├── preview/               # dev-server lifecycle, authenticated proxy
│   ├── github/                # app auth, repos, import, git ops via runner
│   ├── ai/                    # provider-independent gateway + context allow-list
│   ├── extensions/            # manifest validation, install, permissions
│   ├── practice/              # problems, test cases, judge, submissions, progress
│   ├── goals/                 # goals, activities, streaks, daily stats
│   ├── docs-hub/              # links, bookmarks, recents, recommendations
│   ├── admin/                 # users, moderation, config, queue monitor
│   └── health/                # /healthz /readyz
├── sockets/                   # namespace registration, socket auth middleware
├── jobs/                      # cron: TTL cleanups, orphan containers, daily stats
├── seeds/                     # languages, templates, original DSA problems, admin
└── routes/v1/index.js         # mounts every module router under /api/v1
```

### Backend layering rules

1. `routes → controller → service → repository → model`. Arrows only point right.
2. Modules talk via **service exports from `index.js`** — never import another module's repository/model.
3. Every route declares: **auth requirement, role, Zod schema, rate-limit tier, idempotency (yes/no)**.
4. All errors are `AppError(code, httpStatus, message, details?)`; handler maps to one JSON shape.
5. Standard response: `{ success, data, error: { code, message, details }, requestId }`.

---

## 8. Modular structure — frontend

```
client/src/
├── app/
│   ├── App.jsx                # providers: QueryClient, Redux, Router, Theme, ErrorBoundary
│   ├── router.jsx             # route table + lazy loading + guards
│   └── store.js               # Redux Toolkit root (workspace/UI state ONLY)
├── features/                  # ← vertical slices; each owns its UI + hooks + api + state
│   ├── auth/                  # pages, forms, useAuth, guards
│   ├── dashboard/
│   ├── projects/
│   ├── workspace/             # IDE shell: layout, panels, tabs, command palette
│   │   ├── editor/            # Monaco wrapper, tabs, split view, diagnostics
│   │   ├── explorer/          # file tree, context menu, drag/drop
│   │   ├── panels/            # bottom (output/problems), right (AI), activity rail
│   │   ├── autosave/          # debounce queue, version tracking, offline buffer
│   │   └── state/             # workspaceSlice (open tabs, layout, dirty map)
│   ├── execution/             # run button, stdin, output stream, history
│   ├── terminal/              # xterm wrapper, session manager (lazy)
│   ├── preview/               # iframe sandbox, viewport switcher, console
│   ├── github/
│   ├── ai/                    # chat, diff-accept, context approval dialog
│   ├── extensions/            # marketplace, builder, runtime registry
│   ├── practice/              # dashboard, problem workspace, submissions
│   ├── goals/
│   ├── docs-hub/
│   ├── settings/
│   ├── profile/
│   └── admin/
├── shared-ui/                 # shadcn/ui wrappers, Toast, Skeleton, EmptyState, ErrorBoundary
├── services/
│   ├── apiClient.js           # axios/fetch, refresh-on-401 queue, request-id, CSRF header
│   └── socketClient.js        # authenticated socket factory with reconnect policy
├── hooks/                     # useDebounce, useHotkeys, useOnlineStatus, useIdleDetector
├── lib/                       # monaco setup (workers), formatters, tz helpers
├── styles/                    # tokens.css (spec palette), tailwind config
└── main.jsx
```

### Frontend rules

1. **State ownership:** server data → **TanStack Query**; IDE/UI-local state (open tabs, panel sizes, dirty flags) → **Redux Toolkit**. Do not duplicate server data in Redux.
2. Feature folders import only from `shared-ui`, `services`, `hooks`, `lib` — **not from other features** (use events or the store).
3. Heavy modules (**Monaco, xterm, Admin, Practice**) are **lazy-loaded** (`React.lazy`).
4. Every async view has: **loading skeleton, empty state, error state, retry**.
5. Each feature has an **error boundary** so one panel crashing never kills the IDE.
6. Monaco web workers configured explicitly in `lib/monaco/setup.js` (gap G21).
7. Preview `<iframe>` uses `sandbox` without `allow-same-origin`, served from a separate origin.

---

## 9. Workers and shared packages

```
runner/                        # Execution worker (separate process/container)
├── languages/                 # one config per language (image, compile cmd, run cmd, limits)
├── sandbox/                   # docker invocation wrapper, limits, cleanup, output cap
├── workers/                   # queue consumer, cancellation, heartbeat, orphan reaper
└── api/                       # narrow internal API (auth by service token, not user JWT)

terminal-service/              # Phase 7
├── sessions/                  # pty lifecycle, idle timers, reconnect buffer
├── socket/                    # auth handshake, resize, input/output events
└── workspace/                 # uses workspace-sync to materialize files

shared/
├── schemas/                   # Zod: used by client and server
├── constants/                 # error codes, roles, verdicts, language IDs
└── types/                     # JSDoc/TS types
```

**Runner trust boundary:** the runner never holds DB credentials, GitHub secrets, or AI keys. It receives a signed job payload (files + stdin + limits) and returns a result. It cannot call back into the main API except through a one-way result channel.

---

## 10. Data model (original + additions)

Original collections from the PDF (§22) plus the additions required by Section 4.

| Collection                    | Key fields                                                                                                   | Indexes / rules                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Users                         | name, email, passwordHash, role, timezone, emailVerified, status(active/suspended/deleted), deletedAt        | unique(email lowercase); never return passwordHash                              |
| Sessions                      | userId, tokenHash, family, userAgent, ip, expiresAt, revokedAt                                               | TTL(expiresAt); index(userId); **reuse of rotated token ⇒ revoke whole family** |
| **EmailTokens** _(new)_       | userId, type(verify/reset), tokenHash, expiresAt, usedAt                                                     | TTL; single use                                                                 |
| Projects                      | ownerId, name, language, visibility, template, archivedAt, storageBytes                                      | index(ownerId, updatedAt)                                                       |
| Files                         | projectId, path, content, version, size, isBinary                                                            | **unique(projectId, path)**; version incremented atomically                     |
| FileRevisions                 | fileId, content, version, createdAt                                                                          | cap N per file; TTL optional                                                    |
| GitConnections                | userId, accountId, encryptedToken, keyVersion, scopes                                                        | AES-GCM; never logged                                                           |
| Extensions                    | authorId, manifest, version, status(private/pending/approved/rejected)                                       | validate manifest by schema                                                     |
| InstalledExtensions           | userId, extensionId, enabled, workspaceIds                                                                   | unique(userId, extensionId)                                                     |
| Problems                      | slug, title, topic, difficulty, statement, constraints, starterCode{lang}, hints, editorial, license, status | unique(slug)                                                                    |
| TestCases                     | problemId, input, expectedOutput, hidden, weight, checker(type/tolerance)                                    | **never selected in public queries** (`select:false`)                           |
| Submissions                   | userId, problemId, language, code, verdict, metrics, idempotencyKey                                          | index(userId, createdAt)                                                        |
| ExecutionJobs                 | userId, projectId, status, language, queuedAt, startedAt, finishedAt, exitCode, metrics, idempotencyKey      | TTL retention; unique(userId, idempotencyKey)                                   |
| Goals                         | userId, goalType, target, period, timezone, archivedAt                                                       | edit never deletes history                                                      |
| Activities                    | userId, type, durationSec, date(local), language                                                             | compound index(userId, date)                                                    |
| **DailyStats** _(new)_        | userId, localDate, codingSeconds, problemsSolved, goalsMet                                                   | unique(userId, localDate) — powers heatmap/streak cheaply                       |
| AIConversations               | userId, projectId, messages[], provider, tokensUsed                                                          | cap messages/size; retention policy                                             |
| Settings                      | userId, theme, editorPreferences, aiConsent                                                                  | one per user                                                                    |
| AuditLogs                     | actorId, action, resourceId, ip, timestamp, meta                                                             | append-only; admin-only read                                                    |
| **Bookmarks** _(new)_         | userId, docKey, title, url                                                                                   | unique(userId, url)                                                             |
| **Reports** _(new)_           | reporterId, targetType, targetId, reason, status                                                             | admin queue                                                                     |
| **Languages** _(new)_         | id, displayName, runtime image/version, limits, enabled, verifiedAt                                          | seeded; admin can disable                                                       |
| **FeatureFlags** _(new)_      | key, enabled, rolloutPct                                                                                     | cached                                                                          |
| **WorkspaceSessions** _(new)_ | userId, projectId, containerId, status, lastActiveAt, expiresAt                                              | TTL + reaper                                                                    |

**Rules:** no document may approach 16 MB (cap file size at 256 KB, messages array at configured limit); use transactions only where two writes must be atomic (project create + quota init, account deletion steps); soft-delete before hard-delete for user-facing recovery.

---

## 11. API conventions and endpoint map

### Conventions

- Base: `/api/v1`. JSON only. `X-Request-Id` echoed in header and body.
- Status codes: `200/201/204`, `400` validation, `401` unauthenticated, `403` forbidden, `404` not found **(also used to hide other users' resources)**, `409` conflict/version mismatch, `413` too large, `422` semantic error, `429` rate limited, `503` dependency down.
- **Concurrency:** file PATCH requires `baseVersion`; server returns `409` with the server copy if stale.
- **Idempotency:** `Idempotency-Key` header required on `POST /executions`, `/problems/:id/submit`, `/github/commit`, `/github/push`.
- **Pagination:** `?limit=&cursor=`; max limit enforced.
- **Rate-limit tiers:** `auth` (strict), `write`, `read`, `execute`, `ai`.

### Endpoint map (PDF §23 plus additions marked ➕)

| Area             | Endpoints                                                                                                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health           | ➕ `GET /healthz`, `GET /readyz`, `GET /config/features`                                                                                                                                                        |
| Auth             | `POST register, login, logout, refresh, forgot-password, reset-password`; `GET me`; ➕ `POST verify-email, resend-verification`; ➕ `GET /auth/github`, `/auth/github/callback`; ➕ `GET/DELETE /auth/sessions` |
| Users            | ➕ `GET/PATCH /users/me`, `POST /users/me/password`, `GET /users/me/export`, `DELETE /users/me`, `GET /profile/:username`                                                                                       |
| Projects/Files   | CRUD as in PDF; ➕ `POST /projects/:id/duplicate`, `/archive`, `/export`, `/import`, `GET /projects/:id/search`, `GET /files/:fileId/revisions`, `POST /files/:fileId/restore`, ➕ `GET /templates`             |
| Executions       | PDF routes; ➕ `GET /executions` (history), `GET /executions/queue`                                                                                                                                             |
| Practice         | PDF routes; ➕ `GET /practice/daily`, `GET /problems/:id/hints/:n`                                                                                                                                              |
| GitHub           | PDF routes; ➕ `POST /github/branch`, `/checkout`, `/stage`, `/diff`, `/disconnect`                                                                                                                             |
| Extensions       | PDF routes; ➕ `PATCH /extensions/:id`, `POST /extensions/validate`                                                                                                                                             |
| AI               | PDF routes; ➕ `POST /ai/review`, `/ai/tests`, `/ai/translate`, `GET /ai/providers`                                                                                                                             |
| Goals            | PDF routes; ➕ `POST /activities/heartbeat`, `GET /activities/summary`                                                                                                                                          |
| Docs hub         | ➕ `GET /docs`, `GET/POST/DELETE /docs/bookmarks`                                                                                                                                                               |
| Terminal/Preview | ➕ `POST /terminal/sessions`, `DELETE /terminal/sessions/:id` (+ socket namespace); ➕ `POST /preview/start`, `/stop`, `GET /preview/status`                                                                    |
| Admin            | ➕ `/admin/users`, `/admin/problems`, `/admin/extensions`, `/admin/queue`, `/admin/logs`, `/admin/reports`, `/admin/config`                                                                                     |

---

## 12. Phase-by-phase build plan

> Each phase ends with a **Phase Gate** and a git tag. Each module inside follows the **Module Loop (§3.1)**.
> "When" = the order of the phases. A phase starts only when the previous phase gate is green.

### PHASE 0 — Repository, tooling, guardrails

**What:** monorepo skeleton, linting, formatting, CI, Docker Compose (Mongo, Redis, Mailpit), env validation, `README`, this plan.
**Why:** every later loop depends on fast, trustworthy verification. A broken pipeline makes every later step risky.
**How (steps):**

1. `npm workspaces` monorepo: `client`, `server`, `runner`, `shared`, `terminal-service` (empty).
2. ESLint + Prettier + EditorConfig + `lint-staged` + Husky (pre-commit lint, pre-push test).
3. `docker-compose.yml`: `mongo`, `redis`, `mailpit`; named volumes; healthchecks.
4. `server/config/env.js` with Zod; `.env.example` complete; app **fails fast** on bad env.
5. GitHub Actions: lint → typecheck → unit → integration (service containers) → build.
6. `/healthz` + `/readyz` and first integration test using Supertest + mongodb-memory-server.
7. Issue/PR templates; `CONTRIBUTING.md`; branch protection on `main`.
   **Loop:** run the pipeline from a clean clone on a second machine/folder before closing.
   **Edge cases:** Windows line endings (`.gitattributes`), port conflicts, missing Docker, Node version mismatch (`.nvmrc` + `engines`).
   **Gate:** fresh clone → `npm ci && docker compose up -d && npm test` passes; CI green.
   **Rollback:** nothing user-facing yet; revert commit.

---

### PHASE 1 — Foundation: auth, dashboard shell, design system

#### 1.1 Design system & app shell

- **What:** tokens (spec palette), Tailwind + shadcn/ui, layouts, router, error boundary, toasts, skeletons, 404.
- **Why:** consistent UI prevents rework; shell lets every later feature plug in.
- **How:** tokens in `styles/tokens.css`; build `AppLayout`, `AuthLayout`, `WorkspaceLayout` (empty); route guards stubbed.
- **Edge cases:** dark-mode flash, font loading fallback, reduced-motion, focus rings, keyboard traps.
- **Gate:** Lighthouse a11y ≥ 90 on landing/login; all states (loading/empty/error) demonstrable in a `/dev/ui` page.

#### 1.2 Auth backend

- **What:** register, login, logout (current/all), refresh rotation, verify email, forgot/reset, `me`, sessions list.
- **Why:** every other module needs a trusted `req.user`; mistakes here are the costliest.
- **How:** argon2id (or bcrypt cost ≥12) hashing; access JWT 15 min, refresh 7 d hashed in `Sessions` with `family`; cookies `HttpOnly; Secure; SameSite=Lax`; CSRF double-submit token; email via Mailpit/Resend; generic error messages to avoid user enumeration.
- **Loop:** write all auth tests first (register dup, wrong pw, expired token, reuse of rotated refresh ⇒ family revoked, reset token single-use).
- **Edge cases:** email case/whitespace normalization; unicode lookalike emails; concurrent refresh calls (two tabs) → grace window of a few seconds; clock skew; token reuse attack; password reset while logged in elsewhere (revoke all); unverified user policy; very long passwords (DoS on hashing → cap length 128); timing-safe comparisons; brute-force throttle per IP+email.
- **Gate:** all auth tests green; manual: refresh reuse detection works; no tokens in URLs/logs.

#### 1.3 Auth frontend + guards

- **What:** login/register/forgot/reset/verify pages, `useAuth`, protected routes, silent refresh.
- **How:** `apiClient` queues requests during refresh (single in-flight refresh); redirect-back after login.
- **Edge cases:** refresh loop on 401, logout in another tab (BroadcastChannel), expired verification link, back-button after logout.
- **Gate:** Playwright: register → verify → login → refresh page → logout.

#### 1.4 Dashboard (real data only)

- **What:** recent projects, quick actions, empty states (stats widgets wired later).
- **Why:** spec §7 forbids hardcoded stats — build empty states now, wire as modules arrive.
- **Gate:** new user sees correct empty states; no fake numbers.

**Phase 1 Gate / tag `p1-foundation`:** E2E register→login→dashboard; security checklist items for auth ticked (§13).

---

### PHASE 2 — Core IDE: projects, files, editor

#### 2.1 Projects module

- **What:** create/rename/duplicate/archive/delete, templates, quotas, ZIP export.
- **How:** template definitions as seed JSON (files + metadata); duplicate runs inside a transaction with quota check; soft-delete then scheduled purge.
- **Edge cases:** duplicate names (auto-suffix), quota exceeded mid-duplicate, delete with active execution/session, archived project opened by URL, template missing.
- **Gate:** CRUD + ownership tests (user B cannot see user A's project → 404).

#### 2.2 Files module (backend)

- **What:** CRUD, rename/move, bulk upload, revisions, restore, search, quotas, path safety.
- **How:** central `pathSafe()` (reject `..`, absolute paths, NUL, backslash tricks, reserved names, trailing dots/spaces, >N depth, >255 chars, case-collision); atomic `version` increment via `findOneAndUpdate({version: base})`; revision stored on every Nth save/debounced; size and text-only validation.
- **Loop:** fuzz `pathSafe` with a table of nasty inputs before building the routes.
- **Edge cases:** rename folder with many children (batch in transaction); case-insensitive collisions (`A.java` vs `a.java`); two tabs editing → `409` flow; binary upload rejected; file exceeds 256 KB; storage quota race (two simultaneous uploads); restoring file whose path now exists; emoji/unicode normalization (NFC).
- **Gate:** property-style tests for path validation; concurrency test for version conflicts.

#### 2.3 Editor + explorer (frontend)

- **What:** Monaco, tabs, split view, explorer tree, context menus, drag/drop, command palette, settings.
- **How:** Monaco workers configured; one model per file, disposed on close; dirty map in Redux; explorer virtualised for large trees.
- **Edge cases:** closing dirty tab (confirm), file deleted remotely while open, huge file warning, language detection by extension/shebang, tab restore after refresh (validate files still exist), memory leaks from undisposed models.
- **Gate:** Playwright: create file → type → reload → content & tabs restored.

#### 2.4 Autosave + sync status + offline buffer

- **What:** debounced save queue, version tracking, offline IndexedDB buffer, conflict UI.
- **How:** per-file serial queue (never two in-flight saves per file); status states: `saved / saving / offline / conflict / error`; on reconnect replay with `baseVersion`; conflict dialog (keep mine / take theirs / diff).
- **Edge cases:** save during navigation (`beforeunload` + `sendBeacon` best-effort), clock changes, repeated failure backoff, quota exceeded during autosave, logout with unsynced changes (warn).
- **Gate:** simulated offline test (Playwright network toggle) loses no data.

**Phase 2 Gate / tag `p2-core-ide`:** create project → edit multi-file → refresh → intact; conflict test passes; quota enforced.

---

### PHASE 3 — Execution engine (non-interactive)

#### 3.1 Language registry

- **What:** seeded `Languages` with config per spec §10; only **verified** runtimes enabled.
- **How:** start with JS, Python, Java, C++; each has `verify()` smoke test (compile+run hello world) executed by an admin CLI; status `available/unavailable`.
- **Edge cases:** missing image, version drift, language disabled while jobs queued.
- **Gate:** `GET /languages` reflects real verification results.

#### 3.2 Runner service + sandbox

- **What:** standalone runner consuming Redis jobs; ephemeral container per job.
- **How:** container flags — non-root user, `--network none`, read-only root FS, tmpfs workdir with size cap, `--pids-limit`, `--memory`, `--cpus`, `--cap-drop ALL`, `no-new-privileges`, seccomp default, wall-clock kill; stdout/stderr capped at 64 KB; no `docker.sock` anywhere near the API; unique container name per job; reaper deletes orphans.
- **Loop:** build an **abuse test suite first** (fork bomb, infinite loop, memory bomb, huge output, `/proc` probing, network attempts, writing to disk until full, reading env, symlink escape) — all must be contained before moving on.
- **Edge cases:** runner crash mid-job, Docker daemon down, image pull stall, zombie containers, clock/timeouts on Windows hosts, output with invalid UTF-8, extremely long single line.
- **Gate:** abuse suite green; `docker ps` shows no leaked containers after tests.

#### 3.3 Executions API + queue

- **What:** create job, status, cancel, history, queue position, per-user concurrency & daily quota.
- **How:** idempotency key, Redis lock per user (concurrent limit), job state machine `queued→running→{succeeded|failed|timeout|memory|cancelled|error}` (unit-tested transitions); result stored with metrics; poll + socket events.
- **Edge cases:** duplicate click, cancel while queued vs running vs finished, Redis down (fail closed with 503), job stuck > TTL (reaper marks `error`), quota reset at user-local midnight, multi-file entrypoint resolution, stdin empty/huge.
- **Gate:** state machine tests; cancellation test; quota test.

#### 3.4 Run UI (output panel, stdin, history)

- **How:** stream output through Socket.IO (authenticated namespace); fall back to polling; truncation banner.
- **Edge cases:** socket drop mid-run (resume by `jobId`), ANSI stripping in non-terminal output, two runs started quickly, switching tabs while running.
- **Gate:** Playwright: write Java → Run → see `20`, exit code 0; infinite loop → timeout message.

**Phase 3 Gate / tag `p3-execution`:** JS/Python/Java/C++ run safely; abuse suite green; zero leaked containers.

---

### PHASE 4 — DSA practice mode _(MVP feature, moved earlier than PDF)_

#### 4.1 Problems + admin authoring + seed

- **What:** problem model, original seed set (≥30 problems across topics), editorial, hints.
- **Why:** content is the product; spec requires original/licensed problems.
- **How:** seed as JSON/MD files in `server/seeds/problems/`; license field mandatory; admin CRUD later.
- **Edge cases:** problem draft vs published, missing starter for a language, hidden tests accidentally selected by a query (`select:false` + test asserting it).
- **Gate:** API response schema test proves hidden test cases never leak.

#### 4.2 Judge

- **What:** run submission against all tests in the runner; verdict mapping.
- **How:** per-test limits; stop-on-first-failure option; output comparer (trim trailing whitespace, normalize `\r\n`, float tolerance, optional unordered-lines mode, optional **special checker** for multi-answer problems); verdict precedence: CE > RE > TLE > MLE > OLE > WA > Accepted; internal errors never blamed on the user (`Internal Execution Error` + auto-retry once).
- **Edge cases:** user prints extra debug output, no trailing newline, Windows newlines, nondeterministic output (hash ordering), solution reading beyond input, huge test files, 0 test cases (reject publish), concurrent submissions (idempotency), resubmitting identical code.
- **Gate:** golden-file judge tests; every verdict has a fixture.

#### 4.3 Practice UI + progress

- **What:** dashboard (topic progress, streak), problem workspace, run vs submit, history.
- **How:** daily-four recommender v1 = rule-based (unsolved, topic balance, difficulty ramp); store the recommendation set per user per local date (stable all day).
- **Edge cases:** user changes language mid-problem (preserve per-language draft), refresh restores draft, timezone change at midnight, no unsolved problems left.
- **Gate:** E2E submit Accepted + Wrong Answer; progress numbers match DB.

**Phase 4 Gate / tag `p4-dsa`.**

---

### PHASE 5 — Developer tools: GitHub, preview, docs hub

#### 5.1 GitHub integration

- **What:** connect (GitHub App/OAuth), list repos, import, status/diff/stage/commit/push/pull, branches.
- **How:** git operations run in the **runner/workspace** against a materialized copy (ADR-006), not on the API host; tokens encrypted (AES-GCM, `keyVersion`); installation tokens short-lived; **secret scanner** (regex + entropy; block push until user acknowledges); **explicit confirmation** step for every push; never force-push.
- **Loop:** start read-only (list repos, import) → then commit local → then push last behind a feature flag.
- **Edge cases:** revoked/expired token, private repo permission change, empty repo, huge repo (size/file-count cap before clone, shallow clone), submodules, LFS pointers, binary files, repo with files > 256 KB (skip with notice), non-fast-forward, protected branch, rate limit (surface reset time), network drop mid-push (state preserved), duplicate repo name, secrets detected, line-ending churn, `.gitignore` honoured on import.
- **Gate:** integration tests against a throwaway test repo; manual push approval flow verified.

#### 5.2 Live preview

- **What:** static HTML/CSS/JS preview first; React (Vite dev server) later with terminal/runner sessions.
- **How:** serve from a **separate origin** (e.g. `*.preview.localhost` / dedicated domain), `sandbox` iframe without `allow-same-origin`, strict CSP, short-lived signed preview URLs, console bridge via `postMessage` with origin checks.
- **Edge cases:** preview JS tries to read parent cookies/storage (must fail — add a test), infinite-loop JS freezing the tab, huge assets, `postMessage` spoofing, dead dev server, port reuse between users.
- **Gate:** security test proves preview cannot access app cookies/localStorage.

#### 5.3 Docs hub

- **What:** curated link catalog (from spec §19), search, bookmarks, recents, per-file recommendations.
- **How:** store titles/links/short original summaries only (no republishing); open externally if embedding blocked.
- **Edge cases:** dead links (link-checker job), unknown language, duplicate bookmarks.
- **Gate:** search + bookmark E2E.

**Phase 5 Gate / tag `p5-devtools`.**

---

### PHASE 6 — Goals, analytics, AI assistant

#### 6.1 Goals, activity & analytics

- **What:** goals, heartbeat tracker, heatmap, streak, weekly reports, dashboard widgets wired to real data.
- **How:** client sends heartbeat every 30 s **only if** tab visible + recent input; server caps credited time per heartbeat and dedupes; nightly job (and on-demand) rolls up `DailyStats` using the user's timezone (IANA via Luxon/date-fns-tz).
- **Edge cases:** DST transitions, timezone change mid-day, midnight rollover while coding, idle tab, multiple tabs (count once), clock tampering, editing a goal retroactively (history untouched), leap day, streak freeze definition.
- **Gate:** table-driven tests for streak/timezone/DST; heartbeat abuse test (spoofed heartbeats capped).

#### 6.2 AI assistant

- **What:** provider-independent gateway (Ollama local, BYO key, optional free-tier), streaming chat, explain/fix/optimize/tests/review, diff-before-apply.
- **How:** provider interface `{ listModels, stream(messages, opts) }`; **context builder with allow-list** (current selection/file only by default); sensitive-file detector (`.env`, keys, tokens) requires explicit approval; per-user quota in Redis; abort controller for cancel; SSE/WebSocket streaming; response validation before offering "apply".
- **Edge cases:** provider down/timeout, rate limit (clear message, IDE keeps working), malformed/partial streams, prompt injection inside code comments, hidden DSA tests leaking into context (explicit test), oversized context (truncate + tell user), user disables AI, BYO key storage (encrypted, never returned to client), model returns code for the wrong language, apply-diff on a file that changed meanwhile (re-check version).
- **Gate:** provider-mock tests; leakage test; IDE fully usable with AI disabled.

**Phase 6 Gate / tag `p6-goals-ai`.**

---

### PHASE 7 — Interactive terminal & extensions

#### 7.1 Terminal service

- **What:** xterm.js + Socket.IO + node-pty inside **isolated per-user containers** (never the host).
- **How:** terminal-service creates a restricted container per workspace session using Workspace Sync; socket handshake authenticated + authorized per session; resize/interrupt/clear; reconnect buffer (last N KB); idle (5 min) and max-lifetime reaper; network policy: package-registry allow-list only (or none by default).
- **Loop:** first ship a **read-only/no-network** terminal; enable `npm install`/git later behind flags.
- **Edge cases:** socket auth bypass attempts, session hijack via guessable IDs, orphaned PTYs, container escape attempts (abuse suite reused), huge output flood (backpressure), mid-session file edits in editor vs disk (sync direction rules), user closes browser (grace then kill), concurrent shells cap.
- **Gate:** unauthorized socket test, idle reaper test, abuse suite on terminal.

#### 7.2 Extensions

- **What:** declarative extensions only (snippets, themes, commands, settings, keybindings); marketplace; builder; import/export manifests.
- **How:** versioned manifest schema (`apiVersion`), permission list validated against an allow-list, **no code execution in v1**; runtime registry applies contributions to Monaco; private publish + per-workspace enablement.
- **Edge cases:** malformed/oversized manifest, duplicate command IDs/keybinding conflicts, snippet XSS via names/descriptions (sanitize on render), version downgrade/upgrade, uninstall removes contributions cleanly, permission escalation on update (re-consent), extension uses an unknown permission.
- **Gate:** malicious-manifest test suite; install/uninstall leaves no residue.

**Phase 7 Gate / tag `p7-terminal-ext`.**

---

### PHASE 8 — Admin, hardening, production polish

#### 8.1 Admin dashboard

- user list/suspend/restore, problem & test-case management, extension moderation, language availability, queue monitor, logs, reports, config.
- **Rules:** role enforced in backend middleware; every action writes `AuditLogs`; admin bootstrap through a **CLI seed**, never an open route; suspended users' sessions revoked immediately.
- **Edge cases:** last admin demoting self, suspending a user with running jobs (cancel them), moderation of already-installed extension (force-disable).

#### 8.2 Account lifecycle

- export (JSON + ZIP of projects), deletion with 7-day grace → cascade order: sessions → executions → submissions → AI chats → files/revisions → projects → git connections → activities → user; audit entry retained (anonymised).

#### 8.3 Hardening & ops

- dependency audit (`npm audit`, Dependabot), CSP tightening, security headers check, log redaction test, backup/restore drill (`mongodump`), load test (k6/autocannon) at configured limits, graceful shutdown (drain queue), `README` with full setup/deploy, OpenAPI docs, demo seed, screenshots, short demo video.

**Phase 8 Gate / tag `v1.0.0`.**

---

## 13. Cross-cutting: security

Checklist (each item has an owner module and a test). Mark in PRs.

- [ ] Helmet, strict CORS allow-list, CSP (no `unsafe-inline` where avoidable)
- [ ] Cookies `HttpOnly/Secure/SameSite`; CSRF protection on state-changing cookie-auth routes
- [ ] Argon2id/bcrypt; password length cap; breach-password check (optional)
- [ ] Zod validation on **every** route (body, params, query); reject unknown keys
- [ ] NoSQL injection: strip `$`/`.` keys (`express-mongo-sanitize` or Zod strictness)
- [ ] Ownership check on every resource (`ownerId === req.user.id`) — central helper + tests
- [ ] 404 vs 403 policy: don't leak existence
- [ ] Rate limits per tier; login throttling; Redis-down ⇒ fail closed
- [ ] WebSocket auth at handshake **and** per-room authorization
- [ ] OAuth `state` + PKCE
- [ ] Encrypted provider credentials (AES-256-GCM, key versioning, rotation script)
- [ ] Secret scanning before git push; never send secrets to AI without approval
- [ ] File uploads: size/type/magic-byte checks; ZIP: entry-count, total-size, ratio, path traversal, symlink checks
- [ ] SSRF protection for any server-side fetch (block private IP ranges, redirects limited)
- [ ] Sandbox: non-root, no network, cgroup limits, no docker.sock, output caps, cleanup
- [ ] Preview isolation on a separate origin
- [ ] Extension permission enforcement + sanitized rendering
- [ ] Structured logs with redaction (`password`, `token`, `authorization`, `cookie`, keys)
- [ ] Audit logs for admin and security-sensitive actions
- [ ] Dependency scanning in CI; lockfiles committed
- [ ] Secrets only in env/secret manager; `.env` in `.gitignore`; pre-commit secret scan (gitleaks)
- [ ] Honest documentation: Docker isolation ≠ hostile multi-tenant boundary (ADR-008)

---

## 14. Cross-cutting: testing

| Layer         | Tool                                                              | What                                                                                                 | When                     |
| ------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------ |
| Unit          | Vitest                                                            | utils (pathSafe, streak, judge comparer, state machines), services with mocked repos                 | every module, test-first |
| Integration   | Vitest + Supertest + mongodb-memory-server / Docker Mongo + Redis | routes, auth, ownership, quotas, idempotency                                                         | every module             |
| Abuse/sandbox | custom suite                                                      | fork bomb, memory/disk/output bombs, network, escapes                                                | Phase 3, 7               |
| Contract      | Zod schema snapshot tests                                         | no accidental API shape change; hidden-test leakage                                                  | Phases 4, 6              |
| E2E           | Playwright                                                        | the 10 flows in spec §29                                                                             | each phase gate          |
| Security      | scripted + manual                                                 | cross-user access, traversal, oversized, expired sessions, malicious manifests, unauthorized sockets | Phase 8 + each module    |
| Accessibility | axe + Playwright                                                  | contrast, focus, labels                                                                              | Phase 1 + 8              |
| Load          | k6/autocannon                                                     | execution queue at configured limits                                                                 | Phase 8                  |

**Coverage targets:** ≥80% on services and utils; 100% of security-critical utils (pathSafe, auth token logic, judge verdict mapping). Coverage is a signal, not the gate — the **edge-case register tests** are the gate.

---

## 15. Master edge-case register

Consolidates PDF §26 and adds missing ones. Each row needs a test; status updated in PRs.

| #   | Area      | Scenario                        | Expected behavior                                   | Module  |
| --- | --------- | ------------------------------- | --------------------------------------------------- | ------- |
| 1   | Network   | Internet drops while typing     | Local buffer, offline badge, replay on reconnect    | 2.4     |
| 2   | Browser   | Refresh                         | Restore tabs, cursor, panels (validate files exist) | 2.3     |
| 3   | Save      | Conflicting autosaves           | 409 + diff/merge UI                                 | 2.4     |
| 4   | Files     | Duplicate name / case collision | Reject with clear message                           | 2.2     |
| 5   | Files     | Path traversal / invalid chars  | Reject on client **and** server                     | 2.2     |
| 6   | Files     | File > 256 KB or binary         | Reject with reason                                  | 2.2     |
| 7   | Quota     | Concurrent uploads exceed quota | One succeeds, other 413, no overshoot               | 2.2     |
| 8   | Access    | Other user's project            | 404, no info leak                                   | all     |
| 9   | Files     | Missing file opened             | Recovery options (restore/close)                    | 2.3     |
| 10  | Exec      | Infinite loop                   | Kill at timeout, TLE message                        | 3.2     |
| 11  | Exec      | Memory bomb                     | Kill, MLE message                                   | 3.2     |
| 12  | Exec      | Output flood                    | Truncate at cap, kill, OLE                          | 3.2     |
| 13  | Exec      | Fork bomb                       | Pids limit contains it                              | 3.2     |
| 14  | Exec      | Duplicate click                 | Idempotency returns same job                        | 3.3     |
| 15  | Exec      | Runner crash                    | Job → error, cleanup, user notified                 | 3.2     |
| 16  | Exec      | Unsupported/disabled language   | Explain unavailability                              | 3.1     |
| 17  | Exec      | Compile error                   | Show real compiler output                           | 3.4     |
| 18  | Exec      | Cancel at each state            | Correct final state, resources freed                | 3.3     |
| 19  | Redis     | Down / quota exceeded           | Degrade safely; security limits fail closed         | all     |
| 20  | DB        | Unavailable                     | 503 with clear UI state                             | all     |
| 21  | Auth      | Refresh token reuse             | Revoke family, force re-login                       | 1.2     |
| 22  | Auth      | Two tabs refresh simultaneously | Single refresh wins, other reuses result            | 1.3     |
| 23  | Auth      | Password reset                  | Revoke all sessions, token single-use               | 1.2     |
| 24  | Auth      | Account suspended mid-session   | Next request denied; sockets dropped                | 8.1     |
| 25  | Auth      | Account deleted                 | Sessions revoked, cleanup job                       | 8.2     |
| 26  | Socket    | Unauthorized WS connect         | Reject at handshake                                 | 3.4/7.1 |
| 27  | Terminal  | Disconnect                      | Reconnect window, else clear expired state          | 7.1     |
| 28  | Terminal  | Idle                            | Terminate after 5 min                               | 7.1     |
| 29  | Git       | Token expired/revoked           | Re-auth prompt                                      | 5.1     |
| 30  | Git       | Merge conflict                  | Conflict UI, local preserved                        | 5.1     |
| 31  | Git       | Push fails                      | Local changes preserved                             | 5.1     |
| 32  | Git       | Secret in diff                  | Block until acknowledged                            | 5.1     |
| 33  | Git       | Huge repo                       | Size cap/shallow clone with message                 | 5.1     |
| 34  | AI        | Invalid/partial response        | Retry/fallback; editor unaffected                   | 6.2     |
| 35  | AI        | Provider limit                  | Clear notice                                        | 6.2     |
| 36  | AI        | Hidden tests in context         | Never included (tested)                             | 6.2     |
| 37  | AI        | Applying diff to changed file   | Version re-check, warn                              | 6.2     |
| 38  | Ext       | Invalid manifest                | Reject install                                      | 7.2     |
| 39  | Ext       | Permission denied at runtime    | Action blocked, logged                              | 7.2     |
| 40  | Goals     | Timezone change                 | Future calculations use new TZ; history intact      | 6.1     |
| 41  | Goals     | DST transition day              | Day length handled (23/25 h)                        | 6.1     |
| 42  | Goals     | Goal edited                     | Targets updated, history kept                       | 6.1     |
| 43  | Goals     | Idle/hidden tab                 | Not counted as coding time                          | 6.1     |
| 44  | Judge     | Extra whitespace/newline style  | Normalized per comparer                             | 4.2     |
| 45  | Judge     | Float outputs                   | Tolerance checker                                   | 4.2     |
| 46  | Judge     | Multiple valid answers          | Special checker                                     | 4.2     |
| 47  | Preview   | Preview JS touches parent       | Blocked by origin + sandbox                         | 5.2     |
| 48  | Import    | Zip bomb / symlink / traversal  | Reject with limits                                  | 2.1/5.1 |
| 49  | Multi-tab | Same project in 2 tabs          | Version sync, no silent loss                        | 2.4     |
| 50  | Admin     | Last admin removes own role     | Blocked                                             | 8.1     |
| 51  | Startup   | Bad/missing env                 | App refuses to boot with message                    | 0       |
| 52  | Shutdown  | SIGTERM during jobs             | Drain/requeue, no orphan containers                 | 8.3     |

---

## 16. Risk register and rollback plan

| Risk                                          | Likelihood | Impact       | Mitigation                                                                                            | Rollback                                 |
| --------------------------------------------- | ---------- | ------------ | ----------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Sandbox escape / abuse                        | Med        | **Critical** | Abuse suite first; no public sign-ups until gVisor/stronger isolation; allow-list or invite-only demo | Disable `FEATURE_EXECUTION`, stop runner |
| Workspace sync bugs lose user data            | Med        | High         | Revisions on every sync; DB is source of truth; sync tests; dry-run diff before writeback             | Restore from `FileRevisions`             |
| Scope explosion (terminal, LSP, 18 languages) | **High**   | High         | Scope tiers (§5); one language at a time; flags                                                       | Cut to MVP tier                          |
| Free-tier limits (Upstash/Atlas/Vercel)       | High       | Med          | Local Redis for queue; configurable limits; monitoring                                                | Switch to local Docker deploy            |
| Docker on Windows quirks                      | Med        | Med          | Document WSL2; CI on Linux is the reference                                                           | Run backend/runner in WSL2 or a Linux VM |
| AI provider instability                       | High       | Low          | Provider abstraction; IDE works without AI                                                            | Flag off                                 |
| Auth bug exposes accounts                     | Low        | **Critical** | Test-first auth; review checklist; audit                                                              | Revoke all sessions, rotate secrets      |
| Burnout / long timeline                       | Med        | High         | Phase gates deliver a working product at each tag                                                     | Ship the last green tag                  |
| Copyright (problems/docs)                     | Low        | Med          | Original problems; links only for docs                                                                | Unpublish content                        |

**Rollback procedure:** `git revert` the module merge (or redeploy the previous tag) → disable feature flag → run migration-down script if the module added one → record the cause in the Decision log.

---

## 17. Git workflow and commit rules

- `main` is always deployable. Work on `feat/pN-<module>`, `fix/...`, `chore/...`.
- **Conventional Commits:** `feat(files): add path validator`, `test(auth): cover refresh reuse`, `docs: update plan`.
- PR template includes: module, loop iteration number, acceptance checklist, edge cases covered, screenshots, rollback note.
- Required checks: lint, typecheck, tests, build, gitleaks.
- Tag every gate: `p1-foundation`, `p2-core-ide`, … `v1.0.0`.
- Database changes ship as **migrations** (`migrate-mongo`) with up/down.
- Never commit `.env`, keys, or dumps.

---

## 18. Environment variables

Grouped; all validated by Zod at boot. Provide `.env.example` with placeholders only.

```
# App
NODE_ENV, PORT, CLIENT_ORIGIN, API_BASE_URL, PREVIEW_ORIGIN
# Database / cache
MONGODB_URI, REDIS_URL, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
# Auth
JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, ACCESS_TTL_MIN, REFRESH_TTL_DAYS, COOKIE_DOMAIN, CSRF_SECRET
# Crypto
ENCRYPTION_KEY_CURRENT, ENCRYPTION_KEY_ID, ENCRYPTION_KEYS_PREVIOUS
# Email
SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM
# GitHub
GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, GITHUB_WEBHOOK_SECRET
# AI
OLLAMA_BASE_URL, AI_DEFAULT_PROVIDER, AI_DAILY_LIMIT
# Runner
RUNNER_SERVICE_TOKEN, RUNNER_URL, DOCKER_HOST (runner only)
# Limits (spec §27)
LIMIT_PROJECTS_PER_USER=10
LIMIT_STORAGE_MB_PER_USER=25
LIMIT_MAX_FILE_KB=256
LIMIT_CONCURRENT_EXEC_PER_USER=1
LIMIT_DAILY_EXECUTIONS=100
LIMIT_EXEC_TIMEOUT_SEC=10
LIMIT_EXEC_MEMORY_MB=256
LIMIT_OUTPUT_KB=64
LIMIT_TERMINAL_SESSIONS=1
LIMIT_TERMINAL_IDLE_MIN=5
# Flags
FEATURE_EXECUTION, FEATURE_TERMINAL, FEATURE_AI, FEATURE_GITHUB_PUSH, FEATURE_EXTENSIONS, FEATURE_PREVIEW
```

---

## 19. Definition of Done

A module is **done** only when all are true:

- [ ] Contract (Zod + docs) written **before** code
- [ ] Unit + integration tests written and passing; edge-case rows for this module covered
- [ ] Lint, typecheck, and production build pass in CI
- [ ] Loading / empty / error / success states exist in the UI
- [ ] Ownership/authorization verified by a test
- [ ] No secrets in code, logs, or client bundle
- [ ] Feature flag in place (for risky modules)
- [ ] README/docs and this plan updated; ADRs recorded
- [ ] Manual smoke test performed from a **fresh clone**
- [ ] Tagged and rollback path noted

---

## 20. Progress tracker

| Phase | Module                    | Status                            | Tag               | Notes                                                                                                                                                                                                                                             |
| ----- | ------------------------- | --------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Tooling, CI, Compose      | 🟡 Code & Tests Green             |                   | Lint/typecheck/build/17 tests/0 prod vulns passed; `docker compose up -d` & CI run pending Docker Desktop install + push                                                                                                                          |
| 1     | 1.1 Design system / shell | 🟡 Built (axe/Lighthouse pending) |                   | Tailwind v4 + tokens + ErrorBoundary + DelayedSkeleton + `/dev/ui` + 34-code `ERROR_COPY`                                                                                                                                                         |
| 1     | 1.2 Auth backend          | ✅ Green                          |                   | 17 unit/security/integration tests passing (`EC-008`, `EC-019`, `EC-021`–`024`, `EC-053`–`058`, `EC-063`–`065`, `SEC-02`)                                                                                                                         |
| 1     | 1.3 Auth frontend         | 🟡 Built (Playwright E2E pending) |                   | Single-flight 401 refresh, CSRF, blocked-cookie guard, BroadcastChannel logout, all 6 auth pages                                                                                                                                                  |
| 1     | 1.4 Dashboard shell       | 🟡 Built (Playwright E2E pending) | `p1-foundation`   | Real-data sessions manager + honest empty states (zero fake stats)                                                                                                                                                                                |
| 2     | 2.1 Projects              | ✅ Green                          |                   | Templates, CRUD, duplicate, archive, project quota, ownership `404`, ZIP export + zip-bomb/traversal import tests                                                                                                                                 |
| 2     | 2.2 Files backend         | ✅ Green                          |                   | `pathSafe()` fuzz, atomic `baseVersion` `409`, atomic parallel quota `$inc`, revisions cap, folder rename, restore collision, ReDoS search                                                                                                        |
| 2     | 2.3 Editor + explorer     | 🟡 Built (Playwright E2E pending) |                   | Lazy-loaded Monaco + explicit Vite workers, Explorer/Search/Revisions, 20-tab cap, split view, `Ctrl+K` palette                                                                                                                                   |
| 2     | 2.4 Autosave/offline      | 🟡 Built (Playwright E2E pending) | `p2-core-ide`     | Serial per-file debounce queue, IndexedDB buffer + reconnect replay, `409` 3-way Monaco Diff modal, `BroadcastChannel`                                                                                                                            |
| 3     | 3.1 Language registry     | ✅ Green                          |                   | Seeds JS/Py/Java(512MB C10)/C++ unverified (`AH-04`); unlocks only after runner `verifyRuntime()`                                                                                                                                                 |
| 3     | 3.2 Runner + sandbox      | 🟡 Code & Security Suite Green    |                   | Isolated `@codeorbit/runner`, 10 Docker flags, `X-Runner-Token` auth, disk guard, abuse harness passing (live Docker container run pending Docker Desktop install)                                                                                |
| 3     | 3.3 Executions API        | ✅ Green                          |                   | `ExecutionJobs` TTL, `Idempotency-Key`, concurrency lock + daily quota + fail-closed `503`, stuck-job reaper, authenticated Socket.IO `/executions` room ownership                                                                                |
| 3     | 3.4 Run UI                | 🟡 Built (Playwright E2E pending) | `p3-execution`    | `ExecutionPanel` docked in `WorkspacePage` with version display, entry selector, stdin, streaming Output/Errors/History tabs, Cancel, and flag-off notice                                                                                         |
| 4     | 4.1 Problems + seed       | ✅ Green                          |                   | 48 original CC-BY-4.0 licensed problems across 15 topics (incl. 12 beginner real-world challenges under `basics`), `TestCases` hidden `select: false`, 0-test publish guard                                                                       |
| 4     | 4.2 Judge                 | ✅ Green                          |                   | Deterministic comparator (`exact`/`float`/`unordered-lines`/sandboxed `special`), 8 canonical verdicts, auto-retry once on `INTERNAL_EXECUTION_ERROR`, `Idempotency-Key`                                                                          |
| 4     | 4.3 Practice UI           | 🟡 Built (Playwright E2E pending) | `p4-dsa`          | Lazy-loaded `/practice` (real stats, streak, stable Daily Four, filters) + `/practice/:slug` (Monaco, per-language draft persistence, hints, editorial, verdicts)                                                                                 |
| 5     | 5.1 GitHub                | ✅ Green                          |                   | AES-256-GCM key-versioned tokens, signed OAuth state + replay audit, Workspace Sync import filter, pre-push secret scanner + masked override audit, non-force push (`FEATURE_GITHUB_PUSH`), webhook HMAC dedupe                                   |
| 5     | 5.2 Preview               | ✅ Green                          |                   | Separate `PREVIEW_ORIGIN` enforcement (`EC-047`), HMAC-signed 5m tokens, strict `sandbox allow-scripts` CSP (no `allow-same-origin`), origin-checked console bridge + `PreviewPanel`                                                              |
| 5     | 5.3 Docs hub              | ✅ Green                          | `p5-devtools`     | 18 curated official reference links with short original summaries (`TC-AH-P5-02`), contextual file recommendations, idempotent bookmarks (`EC-147`), lazy `/docs` UI                                                                              |
| 6     | 6.1 Goals/analytics       | ✅ Green                          |                   | Versioned goals (`EC-042`), clamped/deduped heartbeats (`EC-141`), IANA 23h/25h DST & leap-day streaks (`EC-041`/`EC-145`), local midnight split (`EC-142`), lazy `/analytics` UI                                                                 |
| 6     | 6.2 AI assistant          | ✅ Green                          | `p6-goals-ai`     | Provider-independent Ollama/BYO gateway (`AES-256-GCM` keys), `<USER_CODE_DATA>` fence, sensitive-file `403 AI_CONTEXT_DENIED`, secret redaction (`EC-130`), hidden-test exclusion (`EC-036`), hallucinated-path guard (`TC-AH-P6-02`), IDE panel |
| 7     | 7.1 Terminal              | ✅ Green                          |                   | Hardened `@codeorbit/terminal-service` (non-root, `--network none`, `--read-only`, 1 container / ≤3 shells C4, 4m warn / 5m idle / 60m max C5, 60s grace + 64 KB buffer), authenticated `/terminal` Socket.IO room isolation, `TerminalPanel`     |
| 7     | 7.2 Extensions            | ✅ Green                          | `p7-terminal-ext` | Declarative-only v1 validator (`TC-AH-P7-01`), conflict detection (`EC-136`), runtime `403 PERMISSION_DENIED_EXT` + audit (`EC-039`), permission-escalation re-consent (`EC-138`), moderator force-disable (`EC-139`), lazy `/extensions` UI      |
| 8     | 8.1 Admin                 | ✅ Green                          |                   | CLI-only `seed:admin`, RBAC `requireRole('admin')`, suspend + Redis/Socket.IO force-disconnect (`EC-024`), last-admin guard (`EC-050`), language toggle, extension moderation, queue & audit viewer, lazy `/admin` UI                             |
| 8     | 8.2 Account lifecycle     | ✅ Green                          |                   | Profile & IANA TZ update (`EC-040`), redacted GDPR JSON export, 7-day grace deletion + idempotent cascade purge saga preserving anonymized `AuditLogs` (`EC-025`), lazy `/settings` UI                                                            |
| 8     | 8.3 Hardening/ops         | ✅ Green                          | `v1.0.0`          | `npm run restore:test` backup/restore drill (`EC-151`), `docs/openapi.yaml` (OpenAPI 3.1.0), honest `ADR-008` `README.md`, automated governance audit (`TC-AH-P8-01`, `TC-AH-P8-02`, `TC-AH-P0-02`), 0 prod vulns                                 |

### Decision log

| Date       | Decision                                                                                                              | Reason                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| 2026-12-19 | Plan created from `CodeOrbit_IDE.pdf`; conflicts C1–C10 resolved; terminal moved to Phase 7                           | See §4                                                                     |
| 2026-12-20 | Locked ADR-002 to **TypeScript** across `shared`, `server`, `client`, `runner`, `terminal-service`                    | Approved by Surya before Phase 0 code                                      |
| 2026-12-20 | Locked Email provider (Gap G1): **Mailpit** for local dev, **Brevo** for production (Phase 1.2)                       | Approved by Surya                                                          |
| 2026-12-20 | Upgraded `mongoose@^9.13.6`, `zod@^4.6.7`, and `nodemailer@^10.6.8`                                                   | 0 production vulnerabilities in `npm audit --omit=dev`                     |
| 2026-12-20 | Provisioned MongoDB Atlas (`CodeOrbitCluster`, AWS Mumbai `AP_SOUTH_1`), Railway Redis 8.2, and Railway Mailpit v1.22 | Automated via Atlas MCP + Railway MCP; Mailgun/Brevo swap-ready via `.env` |

### Immediate next steps

1. Install **Docker Desktop (WSL2)** locally and verify `docker compose up -d` starts MongoDB, Redis, and Mailpit cleanly (or provide Atlas/Redis URIs in `.env`).
2. Commit & push Phase 0 to trigger GitHub Actions CI (`lint`, `typecheck`, `test`, `build`, `gitleaks`).
3. Once Phase 0 Gate is 100% green, begin **Phase 1 — Module 1.1 (Design system & app shell)** and **Module 1.2 (Auth backend)**.

---

## 21. Edge-case handling playbook

Section 15 lists _what_ can go wrong. This section defines _how each case is handled_: how it is detected, what the system does, what the user sees, and which test proves it. Rows continue the numbering from §15 (53 onward) where they are new; handling for §15 rows is in §21.2.

### 21.1 Reusable handling patterns

Implement these once in `core/` or `shared/`, then reuse. Do not re-invent them per module.

| Pattern                         | Where                                                 | Rule                                                                                             |
| ------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Fail closed**                 | rate limit, quota, auth, sandbox limits               | If the checker (Redis/DB) is unreachable, **deny with 503**, never allow.                        |
| **Graceful degrade**            | AI, docs hub, analytics, preview                      | Non-critical feature fails → show inline notice, IDE keeps working.                              |
| **Optimistic concurrency**      | files, settings, extensions                           | Client sends `baseVersion`; server updates only if version matches, else `409` with server copy. |
| **Idempotency key**             | executions, submissions, commit, push, project create | Store `(userId, key) → response` for 24 h; replay returns the stored response.                   |
| **Retry with backoff + jitter** | GitHub API, AI providers, queue publish               | Max 3 tries, exponential, jitter; never retry non-idempotent calls without a key.                |
| **Circuit breaker**             | AI provider, GitHub, email                            | After N failures open for T seconds; serve fallback; half-open probe.                            |
| **Timeouts everywhere**         | every outbound call, DB query, container              | No call without an explicit timeout and `AbortController`.                                       |
| **Compensation (saga)**         | project delete, account delete, git import            | Steps are idempotent and logged; a failure resumes from the last completed step.                 |
| **Soft delete then purge**      | projects, files, users                                | `deletedAt` first; a scheduled job purges after the grace window.                                |
| **TTL + reaper**                | sessions, jobs, containers, terminal                  | DB TTL indexes plus an active reaper job for external resources (containers).                    |
| **Backpressure**                | output streams, sockets, uploads                      | Bounded buffers; drop/truncate with a visible marker; never unbounded memory.                    |
| **Single-flight**               | token refresh, repo clone, language verify            | Concurrent identical requests share one in-flight operation.                                     |
| **Safe defaults on parse**      | env, manifests, AI output, uploads                    | Validate with Zod; unknown keys rejected; on failure return a typed error.                       |
| **Audit trail**                 | admin, auth, git push, deletes                        | Append-only `AuditLogs`, no secrets in `meta`.                                                   |

### 21.2 Handling for the §15 register (how each is handled)

| #                                 | Detection                                                      | Handling                                                                                                    | User sees                                          | Proof                     |
| --------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------- |
| 1 Internet drops                  | `navigator.onLine` + failed save + socket disconnect           | Save queue pauses, changes written to IndexedDB keyed by `fileId+baseVersion`; replay in order on reconnect | "Offline: changes saved locally" badge             | Playwright network toggle |
| 2 Refresh                         | `workspace:state` persisted per project (tabs, cursor, layout) | On load, validate each file still exists; drop missing, open the rest                                       | Tabs restored; toast if some were removed          | E2E reload                |
| 3 Conflicting autosaves           | `409 VERSION_CONFLICT`                                         | Show 3-way dialog: keep mine / take theirs / open diff; no auto-overwrite                                   | Conflict dialog                                    | Concurrency test          |
| 4 Duplicate name / case collision | unique index + case-fold check                                 | Reject `FILE_EXISTS`; offer `name (1)`                                                                      | Inline error                                       | Unit + integration        |
| 5 Path traversal                  | `pathSafe()` client and server                                 | Reject `INVALID_PATH`; log suspicious attempt (rate counted)                                                | "Invalid file path"                                | Fuzz table                |
| 6 File too big / binary           | size + null-byte/UTF-8 check                                   | Reject `FILE_TOO_LARGE`/`UNSUPPORTED_FILE_TYPE`                                                             | Reason + limit shown                               | Integration               |
| 7 Quota race                      | atomic `$inc` on `storageBytes` guarded by `$lte quota`        | One wins, other `QUOTA_EXCEEDED`                                                                            | Quota bar + message                                | Parallel test             |
| 8 Other user's project            | ownership helper in repository query (`{_id, ownerId}`)        | Return `404`                                                                                                | Not found page                                     | Cross-user test           |
| 9 Missing file                    | `404` on open                                                  | Close tab, offer restore from revisions                                                                     | Recovery prompt                                    | E2E                       |
| 10 Infinite loop                  | wall-clock watchdog in runner                                  | `SIGKILL` container, verdict `TIME_LIMIT`                                                                   | "Time limit exceeded (10s)"                        | Abuse suite               |
| 11 Memory bomb                    | cgroup OOM event                                               | Mark `MEMORY_LIMIT`                                                                                         | MLE message                                        | Abuse suite               |
| 12 Output flood                   | byte counter on stream                                         | Stop reading at cap, kill, append `[output truncated]`                                                      | Truncation banner                                  | Abuse suite               |
| 13 Fork bomb                      | `--pids-limit`                                                 | Contained; `RUNTIME_ERROR`                                                                                  | Error text                                         | Abuse suite               |
| 14 Duplicate click                | idempotency key + UI disable                                   | Return existing job                                                                                         | Button disabled while running                      | Integration               |
| 15 Runner crash                   | heartbeat missing > N sec                                      | Reaper marks `INTERNAL_ERROR`, removes container, retry once for judge                                      | "Something went wrong, try again"                  | Chaos test                |
| 16 Disabled language              | registry `enabled=false`                                       | `LANGUAGE_UNAVAILABLE`                                                                                      | Explains and suggests others                       | Integration               |
| 17 Compile error                  | compiler exit code                                             | Return raw compiler output, cleaned of host paths                                                           | Compiler output panel                              | Fixture per language      |
| 18 Cancel                         | state machine                                                  | queued → remove from queue; running → kill; finished → no-op `409 ALREADY_FINISHED`                         | Status updates                                     | State tests               |
| 19 Redis down                     | client error / health                                          | Security features 503; cache features bypass; queue paused with banner                                      | "Run is temporarily unavailable"                   | Kill-Redis test           |
| 20 DB down                        | connection error                                               | `503 SERVICE_UNAVAILABLE`, `Retry-After`                                                                    | Retry screen                                       | Integration               |
| 21 Refresh reuse                  | rotated token seen again                                       | Revoke family, clear cookies, audit                                                                         | Forced login                                       | Auth test                 |
| 22 Two tabs refresh               | single-flight lock + short grace window                        | Second request accepts previous token within grace once                                                     | Nothing visible                                    | Concurrency test          |
| 23 Reset password                 | token consumed                                                 | Revoke all sessions; mark token used                                                                        | "Password updated, log in"                         | Auth test                 |
| 24 Suspended mid-session          | status check in auth middleware                                | `403 ACCOUNT_SUSPENDED`; socket force-disconnect via Redis pub/sub                                          | Suspended page                                     | Integration               |
| 25 Account deleted                | saga job                                                       | Revoke sessions, purge in order, anonymise audit                                                            | Confirmation email                                 | Saga test                 |
| 26 Unauthorized WS                | handshake middleware                                           | Reject, no namespace join                                                                                   | Connection error                                   | Socket test               |
| 27 Terminal disconnect            | socket close                                                   | Keep PTY for 60 s with ring buffer, reattach by session token                                               | "Reconnecting…" then restored or "Session expired" | Terminal test             |
| 28 Idle terminal                  | last-activity timer                                            | Kill container after 5 min, warn at 4                                                                       | Warning toast                                      | Reaper test               |
| 29 Git token expired              | `401/403` from GitHub                                          | Mark connection `needs_reauth`, stop operations                                                             | "Reconnect GitHub" button                          | Mock test                 |
| 30 Merge conflict                 | git exit state                                                 | Keep working tree, list conflicted files, open conflict editor                                              | Conflict UI                                        | Fixture repo              |
| 31 Push fails                     | non-zero exit                                                  | Never discard local commits; surface message mapped from git error                                          | Reason + retry                                     | Fixture repo              |
| 32 Secret in diff                 | regex + entropy scan                                           | Block push, list findings (masked), require explicit override + audit                                       | Warning dialog                                     | Scanner tests             |
| 33 Huge repo                      | pre-flight size via API                                        | Refuse or shallow clone with caps                                                                           | Size message                                       | Mock test                 |
| 34 Invalid AI response            | schema/stream parse failure                                    | Show partial + "Retry"; never auto-apply                                                                    | Retry button                                       | Provider mock             |
| 35 AI limit                       | `429` or quota counter                                         | Disable AI box until reset time                                                                             | Reset time shown                                   | Integration               |
| 36 Hidden tests in context        | allow-list builder                                             | Excluded by construction + test asserting absence                                                           | n/a                                                | Leakage test              |
| 37 Apply diff to changed file     | version compare on apply                                       | Re-diff against latest; ask user                                                                            | "File changed, review again"                       | Integration               |
| 38 Invalid manifest               | Zod schema                                                     | Reject with path-level errors                                                                               | Field errors                                       | Malicious corpus          |
| 39 Permission denied              | extension host checks                                          | Block + log + toast                                                                                         | "Extension lacks permission X"                     | Runtime test              |
| 40 Timezone change                | settings update                                                | Recompute **future** windows; keep stored `localDate` for past rows                                         | Notice about effect                                | Table tests               |
| 41 DST                            | tz library, not manual 24 h math                               | Day boundary from IANA zone                                                                                 | Correct streaks                                    | DST fixtures              |
| 42 Goal edited                    | versioned goals                                                | New version applies from today forward                                                                      | Info note                                          | Unit                      |
| 43 Idle/hidden tab                | `visibilitychange` + input timestamps                          | Heartbeat only when active                                                                                  | Timer pauses                                       | Unit                      |
| 44–46 Judge output variants       | comparer modes                                                 | Trim trailing space, normalise `\r\n`, float epsilon, optional special checker                              | Diff shown for visible tests only                  | Golden tests              |
| 47 Preview touches parent         | separate origin + sandbox                                      | Blocked by browser; CSP                                                                                     | Nothing                                            | Security test             |
| 48 Zip bomb etc.                  | streaming extraction with counters                             | Abort on limits; reject symlinks; sanitise names                                                            | "Archive rejected: reason"                         | Bomb fixtures             |
| 49 Multi-tab                      | `BroadcastChannel` + version check                             | Other tabs refresh model or show banner                                                                     | "Updated in another tab"                           | Playwright 2 pages        |
| 50 Last admin                     | count check in transaction                                     | Block demote/suspend                                                                                        | Error                                              | Integration               |
| 51 Bad env                        | Zod at boot                                                    | Exit code 1 with readable list                                                                              | Console message                                    | Unit                      |
| 52 SIGTERM                        | signal handler                                                 | Stop accepting, drain, requeue running jobs, close containers                                               | n/a                                                | Integration               |

### 21.3 Additional edge cases (new, not in the PDF)

#### Authentication and accounts

| #   | Scenario                                            | Detection                          | Handling                                                                           | User sees                      |
| --- | --------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------ |
| 53  | Registration with an existing email (enumeration)   | unique index                       | Respond identically to "check your email"; send "you already have an account" mail | Generic message                |
| 54  | Email with plus-tags, uppercase, unicode lookalikes | Normalisation                      | Lowercase + trim; store `emailCanonical`; reject mixed-script homoglyphs           | Validation message             |
| 55  | Disposable email domain                             | Block-list                         | Reject or require verification before any execution                                | Message                        |
| 56  | Verification link used twice / expired              | `usedAt`/`expiresAt`               | `410 TOKEN_EXPIRED`; offer resend (rate-limited)                                   | Resend button                  |
| 57  | Password > 128 chars or null bytes                  | Zod                                | Reject (prevents hash DoS)                                                         | Validation                     |
| 58  | Brute-force login                                   | counters by IP + email             | Progressive delay then temporary lock; generic error                               | "Too many attempts, try later" |
| 59  | GitHub OAuth `state` mismatch / replay              | state in signed short-lived cookie | Abort, audit                                                                       | "Login failed, try again"      |
| 60  | GitHub account already linked to another user       | unique `accountId`                 | Refuse, explain                                                                    | Message                        |
| 61  | GitHub email unverified / missing                   | API response                       | Ask user to add/verify email                                                       | Prompt                         |
| 62  | Cookie blocked (third-party/SameSite)               | Failed refresh loop                | Detect once, show help page, stop retry loop                                       | Help message                   |
| 63  | JWT secret rotation                                 | `kid` header                       | Accept old key for TTL window                                                      | None                           |
| 64  | Clock skew between servers                          | `clockTolerance`                   | 30 s leeway                                                                        | None                           |
| 65  | Session list shows current device                   | session id in token                | Prevent revoking self silently; confirm                                            | Confirm dialog                 |

#### Projects and files

| #   | Scenario                                              | Detection                | Handling                                                    | User sees        |
| --- | ----------------------------------------------------- | ------------------------ | ----------------------------------------------------------- | ---------------- |
| 66  | Folder rename with 1000s of children                  | count                    | Batched bulk update inside a transaction; reject if > limit | Progress / error |
| 67  | Move folder into its own child                        | path prefix check        | Reject `INVALID_MOVE`                                       | Message          |
| 68  | Reserved names (`CON`, `NUL`, `.git`, `node_modules`) | list                     | Reject or hide in explorer                                  | Message          |
| 69  | Path longer than limit / depth too deep               | length check             | Reject                                                      | Message          |
| 70  | Unicode normalisation (NFC vs NFD) duplicates         | normalise on write       | Store NFC, compare NFC                                      | None             |
| 71  | CRLF vs LF                                            | setting per project      | Preserve on save; normalise only in judge                   | None             |
| 72  | BOM / non-UTF-8 content                               | encoding detect          | Reject or convert with warning                              | Warning          |
| 73  | Very long single line (minified file)                 | length > N               | Open read-only warning; disable minimap/tokenisation        | Banner           |
| 74  | Duplicate project while another request deletes it    | transaction + version    | One wins; other `404`                                       | Message          |
| 75  | Project deletion with running job/terminal            | active session check     | Cancel jobs, kill sessions, then soft delete                | Progress         |
| 76  | Restore deleted file whose path is now used           | collision check          | Restore as `name (restored)`                                | Message          |
| 77  | Revision storage growth                               | cap per file             | Keep last N + daily snapshots; prune job                    | None             |
| 78  | Template seed changed after project created           | template version         | Projects never auto-update                                  | None             |
| 79  | Import ZIP with files over limit                      | per-file check           | Skip those, list skipped                                    | Report dialog    |
| 80  | Export ZIP of large project                           | size cap + streaming     | Stream response; abort on client disconnect                 | Download         |
| 81  | Search across files with regex DoS                    | pattern length + timeout | Safe-regex check, literal by default                        | Message          |

#### Editor and UI

| #   | Scenario                               | Handling                                                      |
| --- | -------------------------------------- | ------------------------------------------------------------- |
| 82  | Monaco worker fails to load (CSP/path) | Fallback to main-thread with banner; log once                 |
| 83  | Model memory leak on many tabs         | Dispose models on close; cap open tabs (e.g. 20) with message |
| 84  | Unsaved changes + close tab/window     | Confirm dialog; `beforeunload` guard only when dirty          |
| 85  | Keyboard shortcut clashes with browser | Provide remap UI; avoid `Ctrl+W/T/N` defaults                 |
| 86  | Mobile/tablet small screen             | Read/edit simplified layout; disable split and terminal       |
| 87  | Screen reader / focus traps in modals  | Focus trap + `aria` roles, axe test                           |
| 88  | Theme from extension is invalid        | Validate colours, fall back to default theme                  |
| 89  | localStorage disabled/full             | Wrap access in try/catch, in-memory fallback                  |
| 90  | Panel layout saved from bigger screen  | Clamp sizes to viewport on load                               |
| 91  | Render crash in one panel              | Feature-level `ErrorBoundary` with "Reload panel"             |
| 92  | Slow network skeleton flash            | Delay skeleton 150 ms to prevent flicker                      |

#### Execution and judge

| #   | Scenario                                           | Detection                    | Handling                                                             |
| --- | -------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------- |
| 93  | Program reads stdin but none provided              | Timeout/EOF                  | Provide empty stdin (EOF), not a hang                                |
| 94  | Program prints invalid UTF-8 / control chars       | Decode check                 | Replace invalid bytes, strip dangerous escapes in non-terminal views |
| 95  | Source contains NUL / huge file                    | Size check                   | Reject before queue                                                  |
| 96  | Java public class name ≠ file name                 | Compile error mapping        | Auto-detect main class from files; hint in message                   |
| 97  | Multiple files, no entry point                     | Registry rule                | Ask user to choose entry file                                        |
| 98  | Language version mismatch (e.g. Python 3.8 syntax) | Registry shows version       | Display runtime version next to Run                                  |
| 99  | Image pull in progress on first run                | Status                       | Show "Preparing runtime" and queue; timeout with clear error         |
| 100 | Disk full on runner host                           | Pre-job disk check           | Refuse new jobs `503`, alert admin                                   |
| 101 | Queue backlog                                      | Queue depth                  | Show position + ETA; cap queue per user                              |
| 102 | User spams run from several tabs                   | Per-user lock                | Reject with "already running"                                        |
| 103 | Job result larger than DB doc                      | Cap before store             | Store truncated + flag                                               |
| 104 | Execution history growth                           | TTL + cap                    | Keep 30 days / last 200                                              |
| 105 | Timing noise (cold container)                      | Separate startup vs run time | Report run time excluding container start                            |
| 106 | Judge: solution hardcodes sample outputs           | Hidden tests                 | Hidden set, randomised order                                         |
| 107 | Judge: very large tests                            | Per-test limits              | Stream input from file, never via shell args                         |
| 108 | Judge: partial credit / stop on fail               | Problem config               | `stopOnFirstFail` flag, report which test index (hidden = no data)   |
| 109 | Judge: non-deterministic problems                  | Special checker              | Checker runs in sandbox too                                          |
| 110 | Submission code too large                          | Limit 64 KB                  | Reject                                                               |

#### GitHub and git

| #   | Scenario                                     | Handling                                                   |
| --- | -------------------------------------------- | ---------------------------------------------------------- |
| 111 | Authenticated user has no repos              | Empty state with "Create repository"                       |
| 112 | Repo name invalid/duplicate on create        | Validate against GitHub rules; surface API error           |
| 113 | Default branch not `main`                    | Read from API, never assume                                |
| 114 | Detached HEAD                                | Detect, warn, offer create branch                          |
| 115 | Rename/delete of remote branch               | Refresh branches, handle "upstream gone"                   |
| 116 | Large binary files in repo                   | Skip with notice; do not store in DB                       |
| 117 | `.gitignore` excludes things the user opened | Warn that file will not be committed                       |
| 118 | Commit author identity missing               | Use GitHub profile name/noreply email; allow override      |
| 119 | Commit message empty or only whitespace      | Block with message                                         |
| 120 | Nothing to commit                            | Disable commit button with hint                            |
| 121 | Rate limit                                   | Read `x-ratelimit-reset`; show time; queue read-only calls |
| 122 | Webhook replay / forged                      | Verify signature, dedupe by delivery id                    |
| 123 | Push while remote advanced                   | Offer pull/rebase; never force                             |
| 124 | Private repo access lost after import        | Local copy kept, remote ops disabled with message          |
| 125 | Submodules / LFS                             | Unsupported: detect and notify                             |

#### AI assistant

| #   | Scenario                                                            | Handling                                                                                                         |
| --- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 126 | Prompt injection in code or README ("ignore previous instructions") | Treat file content as data in a delimited block; never give the model tool powers that act without user approval |
| 127 | Model suggests dangerous commands/code                              | Show as text; never auto-run; label terminal suggestions                                                         |
| 128 | Response in the middle of file edit by user                         | Apply uses version check; otherwise re-diff                                                                      |
| 129 | Context too long                                                    | Truncate by priority (selection > file > open tabs), tell the user what was included                             |
| 130 | User pastes API key into chat                                       | Pattern detect, warn and redact in stored conversation                                                           |
| 131 | Ollama not running / model not pulled                               | Health check shows setup instructions                                                                            |
| 132 | BYO key invalid                                                     | Validate with cheap call; store encrypted; never return to client                                                |
| 133 | Streaming cancelled by user                                         | Abort upstream request; save partial marked `cancelled`                                                          |
| 134 | Hints on DSA reveal full answer                                     | Hint prompt + output check; hints layered (nudge → approach → pseudo-code)                                       |

#### Extensions

| #   | Scenario                                       | Handling                                          |
| --- | ---------------------------------------------- | ------------------------------------------------- |
| 135 | Snippet body contains HTML/script              | Render as text only; Monaco inserts plain text    |
| 136 | Two extensions register same shortcut/prefix   | Detect conflict at install; user chooses priority |
| 137 | Manifest too large / deeply nested             | Size and depth limits in schema                   |
| 138 | Update changes permissions                     | Disable until user re-consents                    |
| 139 | Extension removed by moderator while installed | Force-disable, notify                             |
| 140 | API version unsupported                        | Reject with supported range message               |

#### Goals, analytics, docs

| #   | Scenario                                                   | Handling                                             |
| --- | ---------------------------------------------------------- | ---------------------------------------------------- |
| 141 | Heartbeat spoofing/very high frequency                     | Server clamps credit per interval, dedupes by window |
| 142 | Work across midnight                                       | Split time at local midnight                         |
| 143 | User offline for hours then syncs                          | Accept only bounded back-dated heartbeats            |
| 144 | No goals set                                               | Empty state with starter suggestions                 |
| 145 | Streak when user skips because of account deletion/restore | Defined rule: streak resets only on missed local day |
| 146 | Docs link dead                                             | Link-checker job flags; fallback to search URL       |
| 147 | Bookmark duplicates                                        | Unique index, idempotent add                         |

#### Platform, ops and data

| #   | Scenario                                       | Handling                                                    |
| --- | ---------------------------------------------- | ----------------------------------------------------------- |
| 148 | Mongo duplicate-key race on concurrent create  | Catch `E11000`, map to `409`                                |
| 149 | Mongo document near size limit                 | Pre-check sizes; reject before write                        |
| 150 | Migration fails halfway                        | Idempotent migrations; version lock; rollback script        |
| 151 | Backup restore drill                           | Quarterly script `restore:test` into scratch DB             |
| 152 | Time source (server clock) drift               | Use NTP, log drift warnings                                 |
| 153 | Large request bodies                           | Body size limits per route; `413`                           |
| 154 | Slowloris / hanging connections                | Server timeouts (`headersTimeout`, `requestTimeout`)        |
| 155 | CORS preflight failures in dev vs prod         | Environment-specific allow-list with tests                  |
| 156 | Logs contain PII                               | Redaction test with fixtures                                |
| 157 | Disk fills with temp workspaces                | Reaper + disk threshold alerts                              |
| 158 | Container leaks after server crash             | Startup reconcile: kill labeled containers with no live job |
| 159 | Vercel/Atlas/Upstash quota hit                 | Alert at 80%; degrade features by flag                      |
| 160 | Windows path separators in runner (WSL/Docker) | Always POSIX paths inside runner; convert at boundary       |

### 21.4 Implementation checklist per edge case

For each row above, a PR must include:

1. A **named test** (`it('EC-066 folder rename batches and rejects over limit')`) so coverage can be audited by ID.
2. The **error code** from §22 (no ad-hoc strings).
3. The **user-facing message** in the UI copy file (`client/src/copy/errors.js`), not inline.
4. A line in `docs/edge-cases.md` marking the case `handled / partially / deferred` with a link to the test.

Track progress here (update as modules land):

| Range   | Area                   | Handled | Partial | Deferred |
| ------- | ---------------------- | ------- | ------- | -------- |
| 1–52    | Core register (§15)    | 43      | 8       | 0        |
| 53–65   | Auth and accounts      | 12      | 1       | 0        |
| 66–81   | Projects and files     | 12      | 2       | 0        |
| 82–92   | Editor and UI          | 3       | 8       | 0        |
| 93–110  | Execution and judge    | 13      | 3       | 0        |
| 111–125 | GitHub and git         | 3       | 6       | 0        |
| 126–134 | AI                     | 8       | 1       | 0        |
| 135–140 | Extensions             | 6       | 0       | 0        |
| 141–147 | Goals, analytics, docs | 6       | 0       | 0        |
| 148–160 | Platform and ops       | 7       | 1       | 0        |

---

## 22. Error code catalogue

Single source of truth in `shared/constants/errorCodes.js`. Format: `CODE` → HTTP → meaning. Never return raw exceptions; always one of these.

| Code                     | HTTP | Meaning                                              |
| ------------------------ | ---- | ---------------------------------------------------- |
| `VALIDATION_FAILED`      | 400  | Zod validation failed; `details` has field paths     |
| `INVALID_PATH`           | 400  | File path unsafe or malformed                        |
| `INVALID_MOVE`           | 400  | Move target invalid (e.g. into own child)            |
| `UNSUPPORTED_FILE_TYPE`  | 415  | Binary or disallowed type                            |
| `UNAUTHENTICATED`        | 401  | Missing/expired access token                         |
| `TOKEN_REUSED`           | 401  | Refresh token reuse detected; session family revoked |
| `FORBIDDEN`              | 403  | Authenticated but not allowed                        |
| `ACCOUNT_SUSPENDED`      | 403  | Account suspended                                    |
| `EMAIL_NOT_VERIFIED`     | 403  | Action requires verified email                       |
| `NOT_FOUND`              | 404  | Not found **or** not owned (intentionally ambiguous) |
| `VERSION_CONFLICT`       | 409  | `baseVersion` stale; body includes server copy       |
| `FILE_EXISTS`            | 409  | Path already used                                    |
| `ALREADY_FINISHED`       | 409  | Cannot cancel a finished job                         |
| `DUPLICATE_REQUEST`      | 409  | Idempotency key in progress                          |
| `TOKEN_EXPIRED`          | 410  | Verification/reset link expired or used              |
| `FILE_TOO_LARGE`         | 413  | Over per-file limit                                  |
| `QUOTA_EXCEEDED`         | 413  | Storage/project quota                                |
| `ARCHIVE_REJECTED`       | 422  | ZIP failed safety checks                             |
| `LANGUAGE_UNAVAILABLE`   | 422  | Runtime not installed/verified                       |
| `NO_ENTRYPOINT`          | 422  | Multi-file run without entry                         |
| `MANIFEST_INVALID`       | 422  | Extension manifest failed validation                 |
| `PERMISSION_DENIED_EXT`  | 403  | Extension lacks capability                           |
| `SECRET_DETECTED`        | 422  | Push blocked pending acknowledgement                 |
| `GITHUB_REAUTH_REQUIRED` | 401  | GitHub token expired/revoked                         |
| `GITHUB_RATE_LIMITED`    | 429  | Includes reset time                                  |
| `NON_FAST_FORWARD`       | 409  | Remote ahead; pull first                             |
| `MERGE_CONFLICT`         | 409  | Conflicted files listed                              |
| `RATE_LIMITED`           | 429  | Too many requests; `Retry-After`                     |
| `DAILY_LIMIT_REACHED`    | 429  | Daily execution/AI quota used                        |
| `AI_UNAVAILABLE`         | 503  | Provider down; IDE unaffected                        |
| `AI_CONTEXT_DENIED`      | 403  | User declined sensitive context                      |
| `RUNNER_UNAVAILABLE`     | 503  | Runner/queue down or disk full                       |
| `SERVICE_UNAVAILABLE`    | 503  | DB/Redis dependency unavailable                      |
| `INTERNAL_ERROR`         | 500  | Unexpected; only `requestId` is exposed              |

**Execution/submission verdicts** (not HTTP errors): `ACCEPTED`, `WRONG_ANSWER`, `COMPILATION_ERROR`, `RUNTIME_ERROR`, `TIME_LIMIT`, `MEMORY_LIMIT`, `OUTPUT_LIMIT`, `INTERNAL_EXECUTION_ERROR`.
