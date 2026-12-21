# 01 — CodeOrbit Architecture Blueprint (Phase 0 → Phase 8)

> **Repository:** `surya236-chandra/CodeOrbit` · **Owner:** Surya · **Baseline Source of Truth:** [`PROJECT_PLAN.md`](../PROJECT_PLAN.md) (commit `bb965ce`)
> **Current Project Status:** Phase 0 — Planning (no application source code exists yet; all modules below are target architecture built strictly phase-by-phase).
> **Companion Docs:** [02 Security Rules](./02-security-rules.md) · [03 Graphical Architecture](./03-graphical-architecture.md) · [04 Anti-Hallucination & Instructions](./04-anti-hallucination-instructions.md) · [05 Memory Update & Recall](./05-memory-update-recall.md)

---

## Table of Contents

1. [Architectural Philosophy & Scope Boundaries](#1-architectural-philosophy--scope-boundaries)
2. [Monorepo Workspace Topology](#2-monorepo-workspace-topology)
3. [Architecture Decision Records (ADRs) & Conflict Resolutions](#3-architecture-decision-records-adrs--conflict-resolutions)
4. [Backend Modular Monolith Architecture](#4-backend-modular-monolith-architecture)
5. [Frontend Vertical-Slice Architecture](#5-frontend-vertical-slice-architecture)
6. [Isolated Workers & Shared Contract Package](#6-isolated-workers--shared-contract-package)
7. [Data Architecture, Indexing & Consistency Rules](#7-data-architecture-indexing--consistency-rules)
8. [API Contract, Concurrency, Idempotency & Error Envelope](#8-api-contract-concurrency-idempotency--error-envelope)
9. [Reusable Cross-Cutting Reliability Patterns](#9-reusable-cross-cutting-reliability-patterns)
10. [Phase-by-Phase Architecture Rollout (Phase 0 → Phase 8)](#10-phase-by-phase-architecture-rollout-phase-0--phase-8)
11. [Phase-by-Phase Architecture & Contract Test Cases](#11-phase-by-phase-architecture--contract-test-cases)

---

## 1. Architectural Philosophy & Scope Boundaries

CodeOrbit is a browser-based coding IDE built as a **modular monolith + isolated execution/terminal workers** using **Loop Engineering** (`SLICE → CONTRACT → TEST-FIRST → BUILD → VERIFY → HARDEN → GATE → FREEZE → RETRO`).

### 1.1 Scope Tiers (Build Order Discipline)

| Tier                                    | Phases Included          | Functional Scope                                                                                                                                                                    |
| --------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **MVP (Must Ship)**                     | Phases 0–4 + Module 5.1  | Tooling/CI, Auth, Dashboard shell, Projects & Files, Monaco Editor + Autosave/Offline, Sandboxed Execution (JS, Python, Java, C++), DSA Practice Judge, GitHub Import + Commit/Push |
| **v1.0 (Portfolio-Ready)**              | Phases 5 (5.2–5.3), 6, 8 | Static HTML/CSS/JS Live Preview, Docs Hub, Goals & Timezone-Aware Analytics, Provider-Independent AI Assistant, Admin Dashboard, Account Lifecycle, Production Hardening            |
| **v1.1 (Differentiators)**              | Phase 7                  | Interactive Terminal (isolated container + `node-pty`), Declarative Custom Extensions, React Live Preview via dev server                                                            |
| **v2 (Deferred / Out of Scope for v1)** | Post-Phase 8             | Additional languages beyond initial verified set, LSP, executable extensions, Google OAuth, 2FA                                                                                     |

### 1.2 Explicit Non-Goals (v1)

Do **not** architect or build abstractions for these in v1:

- Real-time multi-user collaborative editing (CRDTs/OT)
- Running arbitrary VS Code extensions
- Public hostile multi-tenant hosting at scale (see ADR-008)
- Paid billing / subscriptions
- Mobile-native apps

---

## 2. Monorepo Workspace Topology

CodeOrbit uses an **`npm workspaces`** monorepo with 5 top-level workspaces (created in Phase 0, populated strictly by phase):

| Workspace           | Responsibility                                                                                     | Introduced                 | Deployment Target (C6)                                          |
| ------------------- | -------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------------------- |
| `client/`           | React + Vite + Tailwind + shadcn/ui + Monaco + TanStack Query + Redux Toolkit SPA                  | Phase 0 (shell in Phase 1) | Vercel (static SPA) or local Docker                             |
| `server/`           | Modular-monolith Express REST API + Socket.IO gateway + MongoDB/Redis coordination + cron jobs     | Phase 0                    | Single VPS / local Docker host (never Vercel serverless for WS) |
| `runner/`           | Standalone sandboxed code execution worker; sole consumer of Docker socket for job containers      | Phase 0 (empty) → Phase 3  | Isolated worker host/container on same VPS/local Docker         |
| `terminal-service/` | Standalone interactive PTY & container workspace service using `node-pty` + Socket.IO              | Phase 0 (empty) → Phase 7  | Isolated worker host/container                                  |
| `shared/`           | Single source of truth for Zod schemas, error codes, roles, verdicts, language IDs, JSDoc/TS types | Phase 0                    | Imported by `client`, `server`, `runner`, `terminal-service`    |

### Infrastructure Backing Services (`docker-compose.yml` in Phase 0)

| Service                                    | Role                                                                                         | Key Architectural Rule                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **MongoDB**                                | Authoritative primary database (24 collections, transactions where atomic writes are needed) | DB is the **source of truth** for files, sessions, projects, and user state (C3, C8) |
| **Local Redis (Docker)**                   | Job queue (BullMQ / worker queue), distributed per-user concurrency locks, Socket.IO pub/sub | Queue **never** uses Upstash free tier (C7 — polling burns 500k commands/month)      |
| **Upstash Redis (Optional Prod)**          | Low-volume REST rate-limiting and short-lived revocation caching only                        | Security limiters **fail closed (`503`)** if unreachable                             |
| **Mailpit (Dev) / Resend or Brevo (Prod)** | Verification, password reset, and account lifecycle emails (G1)                              | SMTP credentials validated at boot via Zod                                           |

---

## 3. Architecture Decision Records (ADRs) & Conflict Resolutions

### 3.1 Master ADR Registry

| ID          | Architectural Decision                                                                             | Rationale                                                                         | Trade-off / Guardrail                                                                                             |
| ----------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **ADR-001** | Modular monolith (single Express app) + 2 isolated workers (`runner`, `terminal-service`)          | Avoids microservice sprawl while isolating untrusted execution                    | Module boundaries enforced by convention + ESLint import rules                                                    |
| **ADR-002** | JS + JSDoc + Zod OR TypeScript from start _(TS recommended before Phase 1)_                        | Runtime safety via Zod; compile-time safety if TS chosen                          | Finalize TS vs JS decision before writing Phase 1 code                                                            |
| **ADR-003** | JWT access (15 min) + rotating refresh token (7 d) in HTTP-only cookies                            | Limits XSS token theft and detects stolen refresh tokens                          | Requires CSRF double-submit protection on cookie-auth writes                                                      |
| **ADR-004** | Runner as a separate service with narrow internal API; main API never touches Docker               | Prevents API compromise from becoming Docker host root                            | Additional local container/service token management                                                               |
| **ADR-005** | Local Docker Redis for queues/locks; Upstash only for low-volume REST cache/rate limits            | Prevents quota exhaustion from queue polling (C7)                                 | Dual Redis client configuration in `server/src/core/redis/`                                                       |
| **ADR-006** | MongoDB = source of truth; **Workspace Sync Service** materializes files to disk per session       | Bridges DB file storage with disk-based tools (`git`, `npm`, PTY, compilers) (C3) | Requires conflict detection, dry-run diff, revision snapshots, and size caps                                      |
| **ADR-007** | Monaco Editor + custom declarative extension manifest API                                          | Safe, predictable extension surface (no arbitrary code execution in v1)           | Incompatible with VS Code `.vsix` extensions                                                                      |
| **ADR-008** | Ephemeral Docker containers (non-root, `--network none`, cgroups); gVisor/Firecracker upgrade path | Practical portfolio sandbox with strict resource caps                             | **Honest boundary:** Docker alone is not a hostile multi-tenant boundary; invite-only/limited demo until upgraded |
| **ADR-009** | Shared Zod schemas in `shared/` consumed by both client and server                                 | Single runtime & type contract                                                    | Requires workspace build/resolution config in Vite + Node                                                         |
| **ADR-010** | Cursor-based pagination (`?limit=&cursor=`) for high-volume collections                            | Stable O(1) seek performance vs offset skip/limit                                 | Requires opaque cursor encoding on server & infinite-query wiring on client                                       |
| **ADR-011** | All quotas/limits loaded from Zod-validated env/config service, never hardcoded                    | Instant tuning per deployment tier without code changes                           | App fails fast at startup (`exit 1`) on invalid/missing config                                                    |
| **ADR-012** | Feature flags (`FEATURE_*` + `/api/v1/config/features`) gate risky modules                         | Disable broken/abused modules instantly without redeploy                          | Every gated route and UI entry must check flag state                                                              |

### 3.2 Resolved Spec Conflicts Affecting Architecture (C1–C10)

| Conflict | Architectural Resolution Baked Into Design                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **C1**   | Interactive terminal decoupled from Phase 3 execution and moved to **Phase 7**. Phase 3 is strictly non-interactive execution.                                            |
| **C2**   | Storage quota (`25 MB` default, configurable) counts **source files only**. `node_modules`, `.git` objects, and build artifacts live only in ephemeral runner workspaces. |
| **C3**   | `workspace-sync` module materializes MongoDB files to a per-session runner directory, runs tools, diffs back to DB with revision backups.                                 |
| **C4**   | Terminal limit = **1 workspace container per user**, supporting **up to 3 shells** inside that container.                                                                 |
| **C5**   | Two distinct workload classes: `run` jobs (`10 s` hard wall-clock limit) vs `session` workloads (terminal/dev server: `5 min` idle timeout, `60 min` max lifetime).       |
| **C6**   | Frontend static hosting on Vercel; backend + runner + terminal on a single Docker-capable VPS/local machine.                                                              |
| **C7**   | Queue uses local Redis only; Upstash restricted to REST rate-limiting/cache.                                                                                              |
| **C8**   | Refresh-token session records live authoritatively in MongoDB (`Sessions` with TTL); Redis caches revocation state only.                                                  |
| **C9**   | AI context builder uses an explicit **allow-list**; practice workspace physically excludes `TestCases` collection (`select: false` + builder rule).                       |
| **C10**  | Execution memory/CPU limits are defined **per language** in the `Languages` registry (e.g., Java `512 MB` + `-Xmx` vs default `256 MB`).                                  |

---

## 4. Backend Modular Monolith Architecture

### 4.1 Directory Blueprint (`server/src/`)

```text
server/src/
├── app.js              # Express app factory (no .listen()) — directly testable via Supertest
├── server.js           # HTTP + Socket.IO bootstrap, startup reconciliation, SIGTERM graceful drain
├── config/             # env.js (Zod fail-fast), limits.js, features.js, logger.js (pino + redaction)
├── core/               # http/, errors/, security/, db/, redis/, utils/ (pathSafe, hash, AES-GCM, tz)
├── middleware/         # auth, requireRole, validate(zod), idempotency, ownership
├── modules/            # 17 isolated domain modules (see §4.3)
├── sockets/            # Namespace registration + handshake auth middleware
├── jobs/               # Cron reapers: TTL cleanups, orphan containers, DailyStats rollup, link-checker
├── seeds/              # languages, templates, >=30 original DSA problems, admin CLI bootstrap
└── routes/v1/index.js  # Mounts all module routers under /api/v1
```

### 4.2 Strict Layering & Module Contract

Every module under `server/src/modules/<name>/` MUST adhere to this exact structure and directional dependency rule:

```text
routes.js  ──►  controller.js  ──►  service.js  ──►  repository.js  ──►  model.js
   │                 │                   │                 │
HTTP wiring    Parse/Shape only     Business rules     ALL Mongoose
+ middleware   (zero Mongoose)     (zero req/res)      queries + ownership
```

**Hard Architectural Rules:**

1. **Public API Barrel (`index.js`):** Cross-module imports are ONLY allowed through `<other-module>/index.js`. Importing another module's `model.js` or `repository.js` directly is forbidden.
2. **Route Metadata Declaration:** Every route explicitly declares: auth requirement, required role, Zod validator (`body`/`params`/`query`), rate-limit tier (`auth` / `write` / `read` / `execute` / `ai`), and idempotency requirement (`yes`/`no`).
3. **Co-located Tests:** Every module owns `__tests__/` containing unit tests (service with mocked repo) and integration tests (Supertest against Express `app.js`).

### 4.3 Complete Backend Module Registry (17 Modules)

| #   | Module (`server/src/modules/`) | Core Responsibility                                                                                                                                          | Target Phase                  |
| --- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------- |
| 1   | `health`                       | `GET /healthz` (liveness), `GET /readyz` (Mongo + Redis + Runner readiness), `GET /config/features`                                                          | Phase 0                       |
| 2   | `auth`                         | Register, login, logout (single/all), refresh rotation & family revocation, email verify, password reset, GitHub OAuth, session list                         | Phase 1 (1.2) + 5.1           |
| 3   | `users`                        | Profile read/update, password change, settings, public `/profile/:username`, GDPR export, 7-day grace account deletion                                       | Phase 1 + Phase 8 (8.2)       |
| 4   | `projects`                     | Project CRUD, duplicate (transactional + quota), archive/soft-delete, templates, ZIP export/import                                                           | Phase 2 (2.1)                 |
| 5   | `files`                        | File CRUD, atomic `baseVersion` updates, `pathSafe()`, revisions/restore, safe literal/bounded search, per-user storage quota                                | Phase 2 (2.2)                 |
| 6   | `languages`                    | Seeded language runtime registry, verification smoke checks (`available`/`unavailable`), per-language resource limits                                        | Phase 3 (3.1)                 |
| 7   | `executions`                   | Job creation (idempotent), queue dispatch, state machine, cancellation, execution history, concurrency/daily quotas                                          | Phase 3 (3.3)                 |
| 8   | `practice`                     | Original DSA problems, hidden `TestCases` isolation, judge orchestration & verdict mapping, submissions, daily-four recommender                              | Phase 4 (4.1–4.3)             |
| 9   | `workspace-sync`               | Materialize DB project files to ephemeral runner workspace, track/dry-run diffs, write changes back with `FileRevisions` snapshots                           | Phase 5 (5.1) + Phase 7 (7.1) |
| 10  | `github`                       | Encrypted GitHub connections (AES-256-GCM + `keyVersion`), repo list, shallow/capped import, runner-side git ops, secret scanner, explicit push confirmation | Phase 5 (5.1)                 |
| 11  | `preview`                      | Static preview URL signing, separate preview origin serving, Phase 7 Vite dev-server lifecycle & authenticated proxy                                         | Phase 5 (5.2) + Phase 7       |
| 12  | `docs-hub`                     | Curated external documentation catalog (links + original short summaries), bookmarks, recents, per-file recommendations                                      | Phase 5 (5.3)                 |
| 13  | `goals`                        | Goals (versioned edits preserve history), active-coding heartbeat clamping/deduping, timezone/DST-safe `DailyStats` rollup & streaks                         | Phase 6 (6.1)                 |
| 14  | `ai`                           | Provider-independent gateway (Ollama / BYO key / free tier), allow-list context builder, sensitive-file consent, streaming SSE/WS, diff-apply version check  | Phase 6 (6.2)                 |
| 15  | `terminal`                     | Session registry (`WorkspaceSessions`), container provisioning via `terminal-service`, socket namespace auth, idle/lifetime enforcement                      | Phase 7 (7.1)                 |
| 16  | `extensions`                   | Versioned declarative manifest validation (`apiVersion`), permission allow-list, private/marketplace lifecycle, per-workspace installation                   | Phase 7 (7.2)                 |
| 17  | `admin`                        | User suspend/restore (immediate session/socket kill), problem & test CRUD, extension moderation, queue/log/report/config management, append-only `AuditLogs` | Phase 8 (8.1)                 |

---

## 5. Frontend Vertical-Slice Architecture

### 5.1 Directory Blueprint (`client/src/`)

```text
client/src/
├── app/            # App.jsx (providers), router.jsx (lazy routes + guards), store.js (Redux UI-only)
├── features/       # 16 vertical slices: auth, dashboard, projects, workspace/{editor,explorer,panels,autosave,state},
│                   # execution, terminal, preview, github, ai, extensions, practice, goals, docs-hub, settings, profile, admin
├── shared-ui/      # shadcn/ui wrappers, Toast, Skeleton (150ms delay), EmptyState, ErrorBoundary
├── services/       # apiClient.js (single-flight 401 refresh queue, X-Request-Id, CSRF), socketClient.js
├── hooks/          # useDebounce, useHotkeys, useOnlineStatus, useIdleDetector
├── lib/            # monaco/setup.js (explicit web workers), formatters, IANA tz helpers
├── copy/           # errors.js (centralized user-facing error copy mapped from §22 error codes)
└── styles/         # tokens.css, Tailwind config
```

### 5.2 Frontend Architectural Invariants

1. **Strict State Split:**
   - **TanStack Query** owns ALL server state (projects, file lists, problems, submissions, goals, docs, user profile).
   - **Redux Toolkit** owns ONLY IDE/UI-local state (open tabs, active split panes, panel dimensions clamped to viewport, dirty flags, local unsaved editor buffer status). Never mirror server entities into Redux.
2. **Feature Isolation:** Slices under `features/` import ONLY from `shared-ui`, `services`, `hooks`, `lib`, `copy`, and `shared/`. Cross-feature imports are forbidden (coordinate via URL routes, Redux workspace slice, or events).
3. **Code Splitting & Fault Isolation:** Heavy bundles (**Monaco**, **xterm.js**, **Admin**, **Practice**) MUST use `React.lazy`. Every IDE panel is wrapped in a feature-level `ErrorBoundary` ("Reload panel") so one panel crash never unmounts the editor.
4. **Offline-First Save Pipeline (Module 2.4):** Per-file serial save queue (max 1 in-flight PATCH per file) + IndexedDB buffer keyed by `(fileId, baseVersion)` + `BroadcastChannel` multi-tab sync + 3-way conflict modal on `409 VERSION_CONFLICT`.
5. **Monaco Lifecycle & Worker Setup (G21):** Explicit web workers in `lib/monaco/setup.js` with main-thread fallback banner; dispose Monaco text models on tab close and cap open tabs (e.g., 20) to prevent memory leaks.
6. **Mandatory UI States:** Every async view implements `Loading` (150 ms delayed skeleton to prevent flash), `Empty`, `Error` (with Retry), and `Success` states — zero hardcoded placeholder stats.

---

## 6. Isolated Workers & Shared Contract Package

### 6.1 Runner Service (`runner/`)

```text
runner/
├── languages/   # Per-language specs: Docker image, compile cmd, run cmd, memory/CPU/timeout limits
├── sandbox/     # Ephemeral container wrapper: flags, tmpfs, output byte cap (64KB), cleanup
├── workers/     # Redis queue consumer, cancellation listener, heartbeat emitter, orphan reaper
└── api/         # Narrow internal HTTP API authenticated by RUNNER_SERVICE_TOKEN (never user JWT)
```

**Runner Trust Boundary:**

- Holds **zero** MongoDB credentials, GitHub tokens, AI API keys, or user session secrets.
- Receives a self-contained signed job payload (`jobId`, `language`, POSIX file map, `stdin`, resource limits).
- Streams bounded stdout/stderr and returns final exit code, resource metrics, and verdict over a one-way result channel.
- Startup reconciliation kills any CodeOrbit-labeled containers that have no live job (`EC-158`).
- Converts Windows separators to POSIX paths at the boundary (`EC-160`).

### 6.2 Terminal Service (`terminal-service/`, Phase 7)

```text
terminal-service/
├── sessions/    # node-pty lifecycle inside per-user workspace container, 5-min idle & 60-min max timers, 60s reconnect ring buffer
├── socket/      # Authenticated Socket.IO handshake, per-session authorization, resize/input/output backpressure
└── workspace/   # Integrates with workspace-sync to materialize & reconcile project files
```

### 6.3 Shared Package (`shared/`)

```text
shared/
├── schemas/     # Zod schemas shared by Express validate() middleware and React forms/API parsers
├── constants/   # errorCodes.js (34 HTTP error codes + 8 verdicts), roles, language IDs, feature flags
└── types/       # Shared JSDoc / TypeScript definitions
```

---

## 7. Data Architecture, Indexing & Consistency Rules

### 7.1 Complete MongoDB Collection Architecture (24 Formal Collections from §10)

| Domain         | Collection            | Key Fields & Structural Constraints                                                                                                            | Required Indexes & Consistency Rules                                                                       | Phase     |
| -------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------- |
| **Identity**   | `Users`               | `name`, `email`, `emailCanonical`, `passwordHash`, `role`, `timezone`, `emailVerified`, `status` (`active`/`suspended`/`deleted`), `deletedAt` | Unique lowercase `email`; `passwordHash` excluded from responses (`select: false`)                         | 1.2       |
| **Identity**   | `Sessions`            | `userId`, `tokenHash`, `family`, `userAgent`, `ip`, `expiresAt`, `revokedAt`                                                                   | TTL(`expiresAt`), index(`userId`); reused rotated token revokes entire `family`                            | 1.2       |
| **Identity**   | `EmailTokens`         | `userId`, `type` (`verify`/`reset`), `tokenHash`, `expiresAt`, `usedAt`                                                                        | TTL(`expiresAt`); single-use atomic update                                                                 | 1.2       |
| **Identity**   | `Settings`            | `userId`, `theme`, `editorPreferences`, `aiConsent`                                                                                            | Unique(`userId`); 1 document per user                                                                      | 1.2 / 2.3 |
| **IDE**        | `Projects`            | `ownerId`, `name`, `language`, `visibility`, `template`, `templateVersion`, `archivedAt`, `deletedAt`, `storageBytes`                          | Index(`ownerId`, `updatedAt`); transactional create/duplicate + atomic `$inc` quota guard                  | 2.1       |
| **IDE**        | `Files`               | `projectId`, `path` (NFC normalized), `content` (≤256 KB), `version`, `size`, `isBinary`                                                       | Unique(`projectId`, `path`); atomic `findOneAndUpdate({ version: baseVersion }, { $inc: { version: 1 } })` | 2.2       |
| **IDE**        | `FileRevisions`       | `fileId`, `content`, `version`, `createdAt`                                                                                                    | Capped to last N revisions + daily snapshots; pruning cron job                                             | 2.2       |
| **Execution**  | `Languages`           | `id`, `displayName`, `image`, `runtimeVersion`, `limits`, `enabled`, `verifiedAt`                                                              | Unique(`id`); seeded; only `verifiedAt != null && enabled` executable                                      | 3.1       |
| **Execution**  | `ExecutionJobs`       | `userId`, `projectId`, `status`, `language`, `queuedAt`, `startedAt`, `finishedAt`, `exitCode`, `metrics`, `idempotencyKey`                    | TTL retention (30 days / last 200); unique(`userId`, `idempotencyKey`)                                     | 3.3       |
| **Practice**   | `Problems`            | `slug`, `title`, `topic`, `difficulty`, `statement`, `constraints`, `starterCode{}`, `hints`, `editorial`, `license`, `status`                 | Unique(`slug`); `license` mandatory; draft hidden from non-admins                                          | 4.1       |
| **Practice**   | `TestCases`           | `problemId`, `input`, `expectedOutput`, `hidden`, `weight`, `checker` (`type`/`tolerance`)                                                     | Index(`problemId`); hidden fields `select: false`; excluded from public APIs & AI context                  | 4.1       |
| **Practice**   | `Submissions`         | `userId`, `problemId`, `language`, `code` (≤64 KB), `verdict`, `metrics`, `idempotencyKey`                                                     | Index(`userId`, `createdAt`); unique(`userId`, `idempotencyKey`)                                           | 4.2       |
| **GitHub**     | `GitConnections`      | `userId`, `accountId`, `encryptedToken` (AES-256-GCM), `keyVersion`, `scopes`, `status`                                                        | Unique(`accountId`); token never logged or returned to client                                              | 5.1       |
| **Docs**       | `Bookmarks`           | `userId`, `docKey`, `title`, `url`                                                                                                             | Unique(`userId`, `url`); idempotent add                                                                    | 5.3       |
| **Analytics**  | `Goals`               | `userId`, `goalType`, `target`, `period`, `timezone`, `archivedAt`                                                                             | Index(`userId`); versioned edits apply forward without mutating history                                    | 6.1       |
| **Analytics**  | `Activities`          | `userId`, `type`, `durationSec`, `date` (local), `language`                                                                                    | Compound index(`userId`, `date`)                                                                           | 6.1       |
| **Analytics**  | `DailyStats`          | `userId`, `localDate`, `codingSeconds`, `problemsSolved`, `goalsMet`                                                                           | Unique(`userId`, `localDate`); powers heatmap & streak O(days) queries                                     | 6.1       |
| **AI**         | `AIConversations`     | `userId`, `projectId`, `messages[]`, `provider`, `tokensUsed`                                                                                  | Capped message count/bytes to stay well below MongoDB 16 MB limit; retention TTL                           | 6.2       |
| **Terminal**   | `WorkspaceSessions`   | `userId`, `projectId`, `containerId`, `status`, `lastActiveAt`, `expiresAt`                                                                    | TTL(`expiresAt`) + active container reaper                                                                 | 7.1       |
| **Extensions** | `Extensions`          | `authorId`, `manifest`, `version`, `apiVersion`, `status` (`private`/`pending`/`approved`/`rejected`)                                          | Manifest Zod-validated; size & nesting depth capped                                                        | 7.2       |
| **Extensions** | `InstalledExtensions` | `userId`, `extensionId`, `enabled`, `workspaceIds`, `consentedPermissions`                                                                     | Unique(`userId`, `extensionId`)                                                                            | 7.2       |
| **Platform**   | `FeatureFlags`        | `key`, `enabled`, `rolloutPct`                                                                                                                 | Unique(`key`); cached with short TTL                                                                       | 0 / 8.1   |
| **Platform**   | `Reports`             | `reporterId`, `targetType`, `targetId`, `reason`, `status`                                                                                     | Index(`status`, `createdAt`); admin moderation queue                                                       | 8.1       |
| **Platform**   | `AuditLogs`           | `actorId`, `action`, `resourceId`, `ip`, `timestamp`, `meta`                                                                                   | Append-only; admin-only read; zero secrets in `meta`; anonymized on account purge                          | 1.2 / 8.1 |

> **Gap-Note Tracking (§4.2):** `Templates` are seeded as immutable JSON files in `server/seeds/` (with optional DB cache), while `Notes` and `Counters`/`Quotas` were noted in §4.2 gap analysis and can be added as explicit migrations only if required in later modules without breaking the 24-collection baseline.

### 7.2 Document Size, Transaction & Migration Rules

- **16 MB Safety Margin:** No document may grow unbounded (`Files.content` ≤ 256 KB, `Submissions.code` ≤ 64 KB, `ExecutionJobs` output ≤ 64 KB, `AIConversations.messages` capped). Pre-check sizes before write (`EC-149`).
- **Scoped Transactions:** Use MongoDB transactions strictly for multi-document atomicity: project creation/duplication + quota update, batched folder rename, last-admin guard, and account-deletion steps.
- **Reversible Migrations:** Schema/index changes ship via `migrate-mongo` with both `up()` and `down()` scripts (`EC-150`).
- **Duplicate Key Mapping:** Catch MongoDB `E11000` race errors centrally and map to typed `409` responses (`EC-148`).

### 7.3 Core State Machines

**Execution Job Lifecycle (`ExecutionJobs.status`):**
`queued` → `running` → terminal state (`succeeded` | `failed` | `timeout` | `memory` | `cancelled` | `error`)

- Cancellation from `queued`: remove from queue → `cancelled`
- Cancellation from `running`: signal runner to `SIGKILL` container → `cancelled`
- Cancellation from any terminal state: no-op returning `409 ALREADY_FINISHED`

**DSA Judge Verdict Precedence (highest priority first):**

1. `INTERNAL_EXECUTION_ERROR` (system fault — auto-retry once, never blamed on user)
2. `COMPILATION_ERROR` (CE)
3. `RUNTIME_ERROR` (RE)
4. `TIME_LIMIT` (TLE)
5. `MEMORY_LIMIT` (MLE)
6. `OUTPUT_LIMIT` (OLE)
7. `WRONG_ANSWER` (WA)
8. `ACCEPTED`

---

## 8. API Contract, Concurrency, Idempotency & Error Envelope

### 8.1 Universal HTTP Conventions

- **Base Path:** `/api/v1` (JSON only; per-route body size limits → `413`).
- **Request Correlation:** `X-Request-Id` accepted or generated per request, echoed in response header and JSON body.
- **Uniform Response Envelope:**
  ```json
  {
    "success": true,
    "data": {},
    "error": null,
    "requestId": "req_01..."
  }
  ```
  Error responses set `success: false`, `data: null`, and `error: { code, message, details? }` using strictly the 34 error codes from `shared/constants/errorCodes.js` (`PROJECT_PLAN.md` §22).
- **Optimistic Concurrency:** File updates require `baseVersion`; stale writes return `409 VERSION_CONFLICT` with the authoritative server document.
- **Idempotency:** `Idempotency-Key` header is **required** on `POST /executions`, `POST /problems/:id/submit`, `POST /github/commit`, `POST /github/push` (and supported on project creation). Keys are scoped to `(userId, key)` with 24 h retention; in-progress duplicates return `409 DUPLICATE_REQUEST`, completed duplicates replay the stored response.
- **Pagination:** Cursor-based `?limit=&cursor=` with strict server-enforced `maxLimit`.
- **Rate-Limit Tiers:** `auth` (strict), `write`, `read`, `execute`, `ai`.

### 8.2 Full API Surface Summary

| Area                       | Primary Endpoints (`/api/v1/...`)                                                                                                                                                                          | Phase         |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **Health & Config**        | `GET /healthz`, `GET /readyz`, `GET /config/features`                                                                                                                                                      | 0             |
| **Auth**                   | `POST /auth/{register,login,logout,refresh,forgot-password,reset-password,verify-email,resend-verification}`, `GET /auth/me`, `GET/DELETE /auth/sessions`, `GET /auth/github`, `GET /auth/github/callback` | 1.2, 5.1      |
| **Users & Profile**        | `GET/PATCH /users/me`, `POST /users/me/password`, `GET /users/me/export`, `DELETE /users/me`, `GET /settings`, `PATCH /settings`, `GET /profile/:username`                                                 | 1.2, 2.3, 8.2 |
| **Projects & Templates**   | `GET/POST /projects`, `GET/PATCH/DELETE /projects/:id`, `POST /projects/:id/{duplicate,archive,export,import}`, `GET /projects/:id/search`, `GET /templates`                                               | 2.1, 2.2      |
| **Files & Revisions**      | `GET/POST /projects/:id/files`, `GET/PATCH/DELETE /projects/:id/files/:fileId`, `GET /projects/:id/files/:fileId/revisions`, `POST /files/:fileId/restore`                                                 | 2.2           |
| **Languages & Executions** | `GET /languages`, `POST /executions`, `GET /executions`, `GET /executions/queue`, `GET /executions/:id`, `POST /executions/:id/cancel`                                                                     | 3.1, 3.3      |
| **Practice & Judge**       | `GET /problems`, `GET /problems/:id`, `GET /problems/:id/hints/:n`, `POST /problems/:id/run`, `POST /problems/:id/submit`, `GET /submissions`, `GET /practice/daily`                                       | 4.1–4.3       |
| **GitHub**                 | `GET /github/repos`, `POST /github/{import,branch,checkout,stage,diff,commit,push,pull,disconnect}`                                                                                                        | 5.1           |
| **Preview & Docs Hub**     | `POST /preview/{start,stop}`, `GET /preview/status`, `GET /docs`, `GET/POST/DELETE /docs/bookmarks`                                                                                                        | 5.2, 5.3, 7   |
| **Goals & AI**             | `GET/POST/PATCH /goals`, `POST /activities/heartbeat`, `GET /activities/summary`, `GET /ai/providers`, `POST /ai/{chat,review,tests,translate}`                                                            | 6.1, 6.2      |
| **Terminal & Extensions**  | `POST /terminal/sessions`, `DELETE /terminal/sessions/:id` (+ WS namespace), `GET/POST/PATCH /extensions`, `POST /extensions/validate`, install/toggle endpoints                                           | 7.1, 7.2      |
| **Admin**                  | `/admin/{users,problems,extensions,queue,logs,reports,config}`                                                                                                                                             | 8.1           |

---

## 9. Reusable Cross-Cutting Reliability Patterns

Implement once in `server/src/core/` or `shared/` and reuse across all modules (§21.1):

| Pattern                      | Target Modules                                           | Architectural Contract                                                              |
| ---------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **Fail Closed**              | Auth, rate limits, quotas, sandbox limits                | Dependency down (Redis/DB) → `503 SERVICE_UNAVAILABLE`, never allow through         |
| **Graceful Degrade**         | AI, docs hub, analytics, preview                         | Feature outage → inline notice; core editor & saves unaffected                      |
| **Optimistic Concurrency**   | Files, settings, extensions                              | Atomic `baseVersion` check → `409 VERSION_CONFLICT` with server copy                |
| **Idempotency Key**          | Executions, submissions, git commit/push, project create | `(userId, key)` cached 24 h; replay response or `409 DUPLICATE_REQUEST`             |
| **Retry + Backoff + Jitter** | GitHub API, AI providers, queue publish                  | Max 3 attempts, exponential + jitter; never retry non-idempotent writes without key |
| **Circuit Breaker**          | AI providers, GitHub API, SMTP email                     | Open after N consecutive failures for T seconds; half-open probe                    |
| **Timeouts Everywhere**      | Every DB query, outbound HTTP call, container, socket    | Explicit timeout + `AbortController` on every I/O path                              |
| **Saga / Compensation**      | Project delete, account delete, git import               | Idempotent ordered steps; resumable after crash                                     |
| **Soft Delete → Purge**      | Projects, files, users (7-day grace)                     | Set `deletedAt` first; scheduled reaper purges after grace window                   |
| **TTL + Active Reaper**      | Sessions, jobs, containers, terminal PTYs                | Mongo TTL + cron + startup reconciliation for external Docker containers            |
| **Backpressure**             | Execution logs, terminal PTY streams, uploads            | Bounded buffers, explicit truncation markers (`[output truncated]`), stream abort   |
| **Single-Flight**            | Token refresh, repo clone, language verify               | Coalesce concurrent identical operations into one active execution                  |
| **Safe Defaults on Parse**   | Env boot, manifests, AI streams, uploads                 | Strict Zod parsing (`.strict()`), unknown keys rejected with typed errors           |
| **Audit Trail**              | Admin actions, auth anomalies, git push, deletes         | Append-only `AuditLogs`, scrubbed of PII/secrets                                    |

---

## 10. Phase-by-Phase Architecture Rollout (Phase 0 → Phase 8)

| Phase       | Gate Tag              | Workspaces / Modules Added                                                                                          | Architectural Milestones                                                                                                                                  | Rollback Strategy                                      |
| ----------- | --------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Phase 0** | _(foundation commit)_ | `client`, `server`, `runner`, `shared`, `terminal-service` skeletons; `health`, `config/env.js`, Docker Compose, CI | Fail-fast Zod env, `/healthz` + `/readyz`, Supertest + `mongodb-memory-server`, lint/typecheck/CI                                                         | Revert Phase 0 commit                                  |
| **Phase 1** | `p1-foundation`       | `auth`, `users` (base), `client/features/{auth,dashboard}`, `shared-ui`, `apiClient`                                | Cookie JWT + rotating refresh family, CSRF, Mailpit/SMTP, single-flight 401 refresh, real-data empty dashboard                                            | Revert branch / revoke sessions                        |
| **Phase 2** | `p2-core-ide`         | `projects`, `files`, `client/features/{projects,workspace}`                                                         | `pathSafe()`, atomic `baseVersion`, `FileRevisions`, Monaco workers + disposal, IndexedDB offline buffer, multi-tab `BroadcastChannel`                    | Revert PR; restore files from `FileRevisions`          |
| **Phase 3** | `p3-execution`        | `languages`, `executions`, `runner/*`, `client/features/execution`, WS execution namespace                          | Isolated runner service (zero DB creds), ephemeral Docker containers, Redis job queue, per-language limits, 4 verified runtimes (JS/Py/Java/C++)          | Disable `FEATURE_EXECUTION`, stop runner               |
| **Phase 4** | `p4-dsa`              | `practice`, `seeds/problems` (≥30 original), `client/features/practice`                                             | Hidden `TestCases` DB isolation, multi-mode output comparer + sandboxed special checker, verdict precedence, stable daily-four recommender                | Revert `practice` PR; disable practice routes          |
| **Phase 5** | `p5-devtools`         | `workspace-sync`, `github`, `preview`, `docs-hub` + client slices                                                   | ADR-006 DB↔disk sync, AES-GCM GitHub tokens, runner-side git ops + secret scanner, separate-origin static preview iframe, curated docs catalog            | Disable `FEATURE_GITHUB_PUSH` / `FEATURE_PREVIEW`      |
| **Phase 6** | `p6-goals-ai`         | `goals`, `ai` + client slices + dashboard widget wiring                                                             | Clamped 30 s coding heartbeats, IANA TZ/DST `DailyStats` rollup, provider-independent AI gateway, allow-list context builder, diff-apply version re-check | Disable `FEATURE_AI`; IDE remains 100% functional      |
| **Phase 7** | `p7-terminal-ext`     | `terminal`, `extensions`, `terminal-service/*`, React dev-server preview + client slices                            | Isolated per-user PTY container (1 container, ≤3 shells, 5-min idle / 60-min max), declarative-only extension manifest registry                           | Disable `FEATURE_TERMINAL` / `FEATURE_EXTENSIONS`      |
| **Phase 8** | `v1.0.0`              | `admin`, account lifecycle (`users`), hardening, OpenAPI, load tests, backup drill                                  | Admin CLI bootstrap, immediate suspension revoke, 7-day grace cascade delete, graceful SIGTERM drain, startup container reaper, `mongodump` restore drill | Redeploy `p7-terminal-ext` tag; run migration `down()` |

---

## 11. Phase-by-Phase Architecture & Contract Test Cases

Every test case below follows `PROJECT_PLAN.md` §14 & §21.4 naming (`it('EC-XXX ...')` where mapped to an edge case) and must be written **before** implementation in step 3 (`TEST-FIRST`) of the Module Loop.

### Phase 0 — Tooling, Env Validation, Health & Monorepo Contract

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                  | Expected Result                                                                                                             |
| ----------------- | -------- | ----------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **TC-ARCH-P0-01** | `EC-051` | Unit        | `it('EC-051 server refuses to boot when required env vars are missing or malformed')`         | `config/env.js` Zod parse fails, prints readable missing/invalid field list, exits with code `1`                            |
| **TC-ARCH-P0-02** | —        | Integration | `it('GET /api/v1/healthz returns 200 with uniform envelope and X-Request-Id')`                | HTTP `200`, `{ success: true, data: { status: 'ok' }, error: null, requestId }`, header `X-Request-Id` matches body         |
| **TC-ARCH-P0-03** | `EC-020` | Integration | `it('EC-020 GET /api/v1/readyz returns 503 SERVICE_UNAVAILABLE when Mongo or Redis is down')` | HTTP `503`, `error.code === 'SERVICE_UNAVAILABLE'`, `Retry-After` header present                                            |
| **TC-ARCH-P0-04** | —        | Contract    | `it('GET /api/v1/config/features exposes only safe boolean feature flags from env')`          | HTTP `200` with exact 6 `FEATURE_*` flags; zero secrets leaked                                                              |
| **TC-ARCH-P0-05** | `EC-154` | Integration | `it('EC-154 server enforces headersTimeout and requestTimeout against slowloris')`            | Slow incomplete HTTP request is closed at configured timeout without hanging worker pool                                    |
| **TC-ARCH-P0-06** | —        | Lint / Arch | `it('module boundary lint forbids cross-module repository/model imports')`                    | ESLint fails if `modules/projects/service.js` imports `modules/files/model.js` directly instead of `modules/files/index.js` |

### Phase 1 — Foundation, Auth Architecture & Real-Data Shell (`p1-foundation`)

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                            | Expected Result                                                                                                                        |
| ----------------- | -------- | ----------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-ARCH-P1-01** | `EC-021` | Integration | `it('EC-021 refresh token reuse revokes entire session family and clears cookies')`                     | Second use of rotated refresh token returns `401 TOKEN_REUSED`; all sessions in `family` marked `revokedAt`; `AuditLogs` entry written |
| **TC-ARCH-P1-02** | `EC-022` | Integration | `it('EC-022 concurrent refresh calls from two tabs coalesce via single-flight grace window')`           | Two simultaneous `POST /auth/refresh` requests both succeed without falsely triggering `TOKEN_REUSED`                                  |
| **TC-ARCH-P1-03** | `EC-062` | E2E         | `it('EC-062 apiClient detects blocked cookies and stops 401 refresh retry loop')`                       | Client breaks after single refresh failure, shows cookie help screen, does not fire infinite requests                                  |
| **TC-ARCH-P1-04** | `EC-063` | Unit        | `it('EC-063 JWT verification accepts previous key via kid header during rotation window')`              | Access tokens signed with previous `kid` verify cleanly until TTL expiry                                                               |
| **TC-ARCH-P1-05** | `EC-064` | Unit        | `it('EC-064 JWT verification tolerates up to 30s server clock skew')`                                   | Token with `iat` 25 s in future passes; token 45 s in future fails `401 UNAUTHENTICATED`                                               |
| **TC-ARCH-P1-06** | `EC-092` | Component   | `it('EC-092 dashboard renders real empty states with 150ms delayed skeleton and zero hardcoded stats')` | Fresh user sees `0` projects / empty state CTA; no fake metrics rendered                                                               |
| **TC-ARCH-P1-07** | `EC-087` | A11y        | `it('EC-087 landing and login pages score >= 90 Lighthouse a11y with zero axe critical violations')`    | Axe + Playwright verify focus rings, ARIA landmarks, no modal focus trap leaks                                                         |

### Phase 2 — Core IDE: Projects, Files, Editor & Offline Sync (`p2-core-ide`)

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                                           | Expected Result                                                                                                        |
| ----------------- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **TC-ARCH-P2-01** | `EC-003` | Integration | `it('EC-003 PATCH file with stale baseVersion returns 409 VERSION_CONFLICT with server copy')`                         | Atomic `findOneAndUpdate` rejects stale version; response includes latest `content` and `version`                      |
| **TC-ARCH-P2-02** | `EC-007` | Integration | `it('EC-007 concurrent uploads exceeding user storageBytes quota allow one and return 413 QUOTA_EXCEEDED for second')` | Conditional atomic `$inc` prevents quota overshoot; `storageBytes <= LIMIT_STORAGE_MB_PER_USER`                        |
| **TC-ARCH-P2-03** | `EC-066` | Integration | `it('EC-066 folder rename batches children inside transaction and rejects above max child limit')`                     | Valid batch renames all descendants atomically; oversized folder returns typed validation error without partial rename |
| **TC-ARCH-P2-04** | `EC-067` | Unit        | `it('EC-067 moving a folder into its own descendant returns 400 INVALID_MOVE')`                                        | Prefix check rejects `src` → `src/sub/src` cleanly                                                                     |
| **TC-ARCH-P2-05** | `EC-070` | Unit        | `it('EC-070 path normalization converts NFD to NFC to prevent unicode duplicate files')`                               | Saving NFD and NFC forms of same filename triggers `409 FILE_EXISTS`                                                   |
| **TC-ARCH-P2-06** | `EC-001` | E2E         | `it('EC-001 offline edits buffer in IndexedDB and replay serially with baseVersion on reconnect')`                     | Playwright sets `offline=true`, edits file, checks offline badge, restores online, reloads page → edits persisted      |
| **TC-ARCH-P2-07** | `EC-002` | E2E         | `it('EC-002 browser refresh restores open tabs, cursor, and layout while pruning remotely deleted files')`             | Existing files reopen; missing file tab is closed with toast + recovery option (`EC-009`)                              |
| **TC-ARCH-P2-08** | `EC-049` | E2E         | `it('EC-049 editing same project across two tabs syncs via BroadcastChannel without silent overwrite')`                | Second tab receives update banner / reloads latest model version                                                       |
| **TC-ARCH-P2-09** | `EC-083` | Component   | `it('EC-083 closing tabs disposes Monaco models and tab count caps cleanly at configured maximum')`                    | `monaco.editor.getModels().length` decreases on tab close; opening beyond cap shows notice                             |
| **TC-ARCH-P2-10** | `EC-091` | Component   | `it('EC-091 panel render crash is isolated by feature ErrorBoundary while editor remains usable')`                     | Throwing error inside Explorer/Output renders "Reload panel"; unsaved Monaco buffer stays intact                       |
| **TC-ARCH-P2-11** | `EC-148` | Integration | `it('EC-148 concurrent project/file creation hitting Mongo E11000 maps cleanly to 409')`                               | Raw Mongo error never exposed; returns `409 FILE_EXISTS` or typed conflict                                             |

### Phase 3 — Non-Interactive Execution Engine & Runner (`p3-execution`)

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                                             | Expected Result                                                                       |
| ----------------- | -------- | ----------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| **TC-ARCH-P3-01** | `EC-016` | Integration | `it('EC-016 GET /languages returns only verified runtimes and rejects disabled language with 422 LANGUAGE_UNAVAILABLE')` | Unverified/disabled runtime cannot enqueue a job                                      |
| **TC-ARCH-P3-02** | `EC-014` | Integration | `it('EC-014 duplicate POST /executions with same Idempotency-Key returns same jobId')`                                   | Second call returns existing job or `409 DUPLICATE_REQUEST`; only 1 container spawned |
| **TC-ARCH-P3-03** | `EC-018` | Unit/Int    | `it('EC-018 execution state machine handles cancel in queued, running, and finished states')`                            | `queued→cancelled`, `running→SIGKILL→cancelled`, `succeeded→409 ALREADY_FINISHED`     |
| **TC-ARCH-P3-04** | `EC-015` | Chaos/Int   | `it('EC-015 missing runner heartbeat marks stuck job INTERNAL_ERROR and reaps container')`                               | Reaper transitions orphaned running job to `error` and removes Docker container       |
| **TC-ARCH-P3-05** | `EC-019` | Integration | `it('EC-019 Redis outage fails execution endpoint closed with 503 RUNNER_UNAVAILABLE/SERVICE_UNAVAILABLE')`              | Never bypasses concurrency/daily limits when Redis is unreachable                     |
| **TC-ARCH-P3-06** | `EC-093` | Integration | `it('EC-093 program reading stdin with empty input receives EOF immediately instead of hanging')`                        | Exits cleanly before timeout rather than triggering `TIME_LIMIT`                      |
| **TC-ARCH-P3-07** | `EC-096` | Integration | `it('EC-096 Java compilation detects public class name and strips host paths from compiler errors')`                     | Valid multi-file Java runs; compile errors return clean relative paths (`EC-017`)     |
| **TC-ARCH-P3-08** | `EC-097` | Integration | `it('EC-097 multi-file execution without specified entrypoint returns 422 NO_ENTRYPOINT')`                               | Prompts user to pick entry file instead of guessing silently                          |
| **TC-ARCH-P3-09** | `EC-100` | Integration | `it('EC-100 runner pre-job disk check rejects jobs with 503 RUNNER_UNAVAILABLE when disk threshold exceeded')`           | Prevents host disk exhaustion                                                         |
| **TC-ARCH-P3-10** | `EC-105` | Unit/Int    | `it('EC-105 execution metrics separate container startup overhead from program wall time')`                              | Reported runtime reflects code execution duration                                     |
| **TC-ARCH-P3-11** | `EC-160` | Unit        | `it('EC-160 runner boundary normalizes Windows separators to POSIX paths inside container')`                             | `src\\Main.java` materializes as `src/Main.java` inside Linux container               |

### Phase 4 — DSA Practice Mode & Judge (`p4-dsa`)

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                      | Expected Result                                                                               |
| ----------------- | -------- | ----------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| **TC-ARCH-P4-01** | `EC-036` | Contract    | `it('EC-036 problem and submission API schemas never serialize hidden TestCases')`                | Snapshot + assertion verify `hidden: true` inputs/outputs absent from all non-admin payloads  |
| **TC-ARCH-P4-02** | `EC-044` | Unit        | `it('EC-044 judge comparer normalizes CRLF and trailing whitespace per problem config')`          | `"42 \r\n"` matches expected `"42\n"` → `ACCEPTED`                                            |
| **TC-ARCH-P4-03** | `EC-045` | Unit        | `it('EC-045 judge float comparer accepts values within configured epsilon tolerance')`            | `3.141592` vs `3.141593` with `1e-5` tolerance → `ACCEPTED`; `3.142` → `WRONG_ANSWER`         |
| **TC-ARCH-P4-04** | `EC-046` | Integration | `it('EC-046 multi-answer problem invokes sandboxed special checker for verdict')`                 | Alternate valid permutation passes via isolated checker container (`EC-109`)                  |
| **TC-ARCH-P4-05** | `EC-108` | Unit        | `it('EC-108 judge enforces strict verdict precedence CE > RE > TLE > MLE > OLE > WA > ACCEPTED')` | Golden-file fixtures verify every single verdict and `stopOnFirstFail` hides hidden test data |
| **TC-ARCH-P4-06** | `EC-110` | Integration | `it('EC-110 submission exceeding 64KB code cap is rejected before queueing')`                     | HTTP `413 FILE_TOO_LARGE`                                                                     |
| **TC-ARCH-P4-07** | —        | Integration | `it('problem publish rejects problem with 0 test cases or missing license field')`                | Validation error (`400 VALIDATION_FAILED`)                                                    |
| **TC-ARCH-P4-08** | —        | Integration | `it('daily-four recommender returns stable problem set per user per local date')`                 | Repeated calls on same local date return identical 4 problems; progress counts match DB       |

### Phase 5 — Developer Tools: Workspace Sync, GitHub, Preview, Docs Hub (`p5-devtools`)

| Test ID           | EC Ref   | Layer        | Target Test Name & Assertion                                                                                   | Expected Result                                                                                      |
| ----------------- | -------- | ------------ | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **TC-ARCH-P5-01** | —        | Integration  | `it('workspace-sync materializes DB files, runs dry-run diff, and creates FileRevisions before writeback')`    | Modified disk files sync back to MongoDB atomically; pre-sync state recoverable from `FileRevisions` |
| **TC-ARCH-P5-02** | `EC-030` | Integration  | `it('EC-030 git merge conflict preserves working tree and returns 409 MERGE_CONFLICT with file list')`         | No local edits discarded; conflicted files returned for UI conflict resolver                         |
| **TC-ARCH-P5-03** | `EC-031` | Integration  | `it('EC-031 failed git push preserves local commits and maps non-fast-forward to 409 NON_FAST_FORWARD')`       | Local state untouched (`EC-123`); never attempts force-push                                          |
| **TC-ARCH-P5-04** | `EC-033` | Integration  | `it('EC-033 huge GitHub repo triggers pre-flight size cap or shallow clone limit with clear notice')`          | Oversized/binary files (`>256KB`) skipped with report dialog (`EC-079`, `EC-116`)                    |
| **TC-ARCH-P5-05** | `EC-113` | Integration  | `it('EC-113 git import reads repository default branch from GitHub API instead of assuming main')`             | Repo with default branch `master` or `develop` imports cleanly                                       |
| **TC-ARCH-P5-06** | `EC-047` | Security/E2E | `it('EC-047 static preview iframe served from separate PREVIEW_ORIGIN cannot read parent cookies or storage')` | Cross-origin DOM/cookie read throws `SecurityError`; `postMessage` validates origin                  |
| **TC-ARCH-P5-07** | `EC-147` | Integration  | `it('EC-147 adding duplicate docs bookmark is idempotent via unique index')`                                   | Returns existing bookmark cleanly without 500 error                                                  |

### Phase 6 — Goals, Timezone Analytics & Provider-Independent AI (`p6-goals-ai`)

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                               | Expected Result                                                                         |
| ----------------- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **TC-ARCH-P6-01** | `EC-040` | Unit        | `it('EC-040 changing user timezone recalculates future windows while preserving historical DailyStats')`   | Past `localDate` rows immutable; subsequent heartbeats bucketed in new IANA zone        |
| **TC-ARCH-P6-02** | `EC-041` | Unit        | `it('EC-041 streak and midnight split handle 23-hour and 25-hour DST transition days accurately')`         | Table-driven IANA DST fixtures compute exact streak without off-by-one break (`EC-142`) |
| **TC-ARCH-P6-03** | `EC-043` | Unit/Int    | `it('EC-043 hidden/idle tabs emit no heartbeats and spoofed rapid heartbeats are clamped by server')`      | Credited seconds never exceed window cap (`EC-141`); multi-tab sessions deduped         |
| **TC-ARCH-P6-04** | `EC-042` | Unit        | `it('EC-042 editing a goal creates forward-effective target without altering historical goal completion')` | Past `DailyStats.goalsMet` unchanged                                                    |
| **TC-ARCH-P6-05** | `EC-034` | Integration | `it('EC-034 AI provider outage or malformed stream returns 503 AI_UNAVAILABLE without impacting IDE')`     | Circuit breaker opens; retry offered; editor & execution keep working seamlessly        |
| **TC-ARCH-P6-06** | `EC-037` | Integration | `it('EC-037 applying AI diff to a file modified since request triggers version re-check and re-diff')`     | Stale `baseVersion` blocked with `409 VERSION_CONFLICT` (`EC-128`)                      |
| **TC-ARCH-P6-07** | `EC-129` | Unit        | `it('EC-129 AI context builder truncates by priority selection > file > tabs and reports included scope')` | Never exceeds token/byte budget; returns exact context manifest to UI                   |
| **TC-ARCH-P6-08** | `EC-133` | Integration | `it('EC-133 cancelling AI stream aborts upstream AbortController and saves partial as cancelled')`         | Upstream provider request aborted; partial message stored with `status: 'cancelled'`    |

### Phase 7 — Interactive Terminal & Declarative Extensions (`p7-terminal-ext`)

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                                           | Expected Result                                                                   |
| ----------------- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **TC-ARCH-P7-01** | `EC-027` | Integration | `it('EC-027 disconnected terminal preserves PTY ring buffer for 60s reattach then expires cleanly')`                   | Reconnect within 60 s replays missed output; after 60 s returns expired state     |
| **TC-ARCH-P7-02** | `EC-028` | Integration | `it('EC-028 terminal reaper warns at 4 min idle and terminates container at 5 min idle or 60 min max')`                | Container removed, `WorkspaceSessions` updated, zero orphaned PTYs                |
| **TC-ARCH-P7-03** | —        | Integration | `it('user is capped at 1 workspace container and max 3 concurrent shells per C4')`                                     | 4th shell rejected with typed limit error; 2nd workspace container denied         |
| **TC-ARCH-P7-04** | `EC-038` | Unit/Int    | `it('EC-038 extension manifest validator rejects invalid schema, deep nesting, or unsupported apiVersion')`            | Returns `422 MANIFEST_INVALID` with field-level Zod paths (`EC-137`, `EC-140`)    |
| **TC-ARCH-P7-05** | `EC-136` | Unit/Int    | `it('EC-136 conflicting extension keybindings/command IDs are detected at install and uninstall leaves zero residue')` | Conflict prompt shown; uninstall unregisters every theme, snippet, and keybinding |

### Phase 8 — Admin, Account Lifecycle & Production Hardening (`v1.0.0`)

| Test ID           | EC Ref   | Layer       | Target Test Name & Assertion                                                                                  | Expected Result                                                                                                                                                         |
| ----------------- | -------- | ----------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TC-ARCH-P8-01** | `EC-050` | Integration | `it('EC-050 last remaining admin cannot demote or suspend self inside transaction')`                          | Blocked with `403 FORBIDDEN`; at least 1 active admin remains                                                                                                           |
| **TC-ARCH-P8-02** | `EC-025` | Integration | `it('EC-025 account deletion saga revokes sessions and cascades in exact order while anonymizing AuditLogs')` | Order verified: `Sessions → ExecutionJobs → Submissions → AIConversations → Files/Revisions → Projects → GitConnections → Activities → User`; anonymized audit retained |
| **TC-ARCH-P8-03** | `EC-052` | Integration | `it('EC-052 SIGTERM stops new traffic, drains/requeues running jobs, and leaves zero orphan containers')`     | `docker ps` empty after graceful shutdown (`EC-158`)                                                                                                                    |
| **TC-ARCH-P8-04** | `EC-151` | Ops Drill   | `it('EC-151 restore:test script restores mongodump archive into scratch DB with full collection integrity')`  | Backup/restore drill passes with zero missing indexes or corrupted documents                                                                                            |
| **TC-ARCH-P8-05** | —        | Load        | `it('k6/autocannon load test holds configured concurrency and queue limits with zero unhandled 500s')`        | Excess requests receive clean `429 RATE_LIMITED` or queued position; memory stays flat                                                                                  |
