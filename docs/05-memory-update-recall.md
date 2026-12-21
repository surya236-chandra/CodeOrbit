# 05 — Last Memory Updation & Session Recall Note (Phase 0 → Phase 8)

> **READ THIS FILE FIRST AT THE START OF EVERY NEW SESSION, AND UPDATE IT LAST BEFORE ENDING ANY SESSION.**
> **Repository:** `surya236-chandra/CodeOrbit` · **Local Path:** `c:\CodeOrbit` · **Owner:** Surya
> **Companion Docs:** [`PROJECT_PLAN.md`](../PROJECT_PLAN.md) · [01 Architecture](./01-architecture.md) · [02 Security Rules](./02-security-rules.md) · [03 Graphical Architecture](./03-graphical-architecture.md) · [04 Anti-Hallucination & Instructions](./04-anti-hallucination-instructions.md)

---

## Table of Contents

1. [Latest Memory Snapshot (Quick Recall Header)](#1-latest-memory-snapshot-quick-recall-header)
2. [Verified Disk Inventory (What Exists vs. What Does NOT Exist)](#2-verified-disk-inventory-what-exists-vs-what-does-not-exist)
3. [Instant Recall Cheat-Sheet (Core Specs & Numbers)](#3-instant-recall-cheat-sheet-core-specs--numbers)
4. [Open Decisions & Immediate Next Actions](#4-open-decisions--immediate-next-actions)
5. [Phase-by-Phase Recall Ledger (Phase 0 → Phase 8)](#5-phase-by-phase-recall-ledger-phase-0--phase-8)
6. [Chronological Session Memory Log](#6-chronological-session-memory-log)
7. [Mandatory End-of-Session Memory Updation Protocol](#7-mandatory-end-of-session-memory-updation-protocol)
8. [Phase-by-Phase Memory Recall & Continuity Test Cases](#8-phase-by-phase-memory-recall--continuity-test-cases)

---

## 1. Latest Memory Snapshot (Quick Recall Header)

| Field                           | Verified Value                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Last Memory Updated**         | `2026-12-21` (Session #15 — Live IDE Extension Runtime: Snippets Autocomplete, Themes, Commands, Safe Keybindings, Workspace Extensions Sidebar & DSA Snippets `v2.3.0`)                                                                                                                                                                                                                                                                                |
| **Git Remote & Branch**         | `origin` → `https://github.com/surya236-chandra/CodeOrbit.git` · Branch: `main`                                                                                                                                                                                                                                                                                                                                                                         |
| **Last Committed HEAD**         | `3a5ae8d` + Session #15 live IDE extension runtime commit (`v2.3.0`)                                                                                                                                                                                                                                                                                                                                                                                    |
| **Uncommitted Local Additions** | Synced with `origin/main` (`.env` stays strictly untracked/gitignored)                                                                                                                                                                                                                                                                                                                                                                                  |
| **Active Phase / Module**       | **Production `v2.2.0` — Orbit Aurora 4-Theme UI+Monaco Sync, Modernized Landing Page, Semantic Language Badges, DSA Topic Study Guides (15 topics + per-language official docs) & In-Workspace Official Docs Sidebar**                                                                                                                                                                                                                                  |
| **Last Green Gate Tag**         | `v2.0.0` (Session #14 ready for `v2.2.0`)                                                                                                                                                                                                                                                                                                                                                                                                               |
| **Edge-Case Ledger (§21.4)**    | `113 / 160` handled · `30` partial · `0` deferred · `17` pending (`= 160`)                                                                                                                                                                                                                                                                                                                                                                              |
| **Locked Decisions**            | ADR-002 = **TypeScript**; Dev DB/Redis = **Docker Compose** (`mongodb-memory-server` for tests); Email (G1) = **Mailpit (dev) + Brevo (prod)**                                                                                                                                                                                                                                                                                                          |
| **Remaining Pre-Prod Setup**    | **ALL 3 CLOUD SERVICES LIVE & VERIFIED (`npm run check:connections` exit 0):** MongoDB Atlas `CodeOrbitCluster` (AWS `AP_SOUTH_1`, `OK pinged`), Railway Redis 8.2 (`crossover.proxy.rlwy.net:29707`, `OK PONG`), Google Gmail SMTP (`smtp.gmail.com:465`, `OK SMTP EHLO`, delivers directly to real Gmail; Railway Mailpit also available); Pending later: Brevo/Mailgun high-volume prod swap (Phase 8) & Docker Desktop (WSL2) for Phase 3/7 sandbox |

---

## 2. Verified Disk Inventory (What Exists vs. What Does NOT Exist)

Use this split to prevent hallucinating unbuilt files in future sessions:

### Currently Present on Disk (`c:\CodeOrbit`)

- [`README.md`](../README.md), [`PROJECT_PLAN.md`](../PROJECT_PLAN.md), [`CONTRIBUTING.md`](../CONTRIBUTING.md)
- Root Phase 0 tooling: `package.json`, `package-lock.json`, `tsconfig.base.json`, `eslint.config.mjs`, `.prettierrc.json`, `.editorconfig`, `.gitattributes`, `.gitignore`, `.nvmrc` (`24`), `vitest.config.ts`, `docker-compose.yml`, `.env.example`, `.husky/{pre-commit,pre-push}`, `.github/workflows/ci.yml`, `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/{module_task,bug_report}.md`
- `shared/` (`@codeorbit/shared`): exact 34 error codes, 8 verdicts, verdict precedence, roles, 6 feature flags, MVP languages, Zod envelope schemas + 3 unit tests
- `server/` (`@codeorbit/server`): Zod fail-fast `config/env.ts`, `limits.ts`, `features.ts`, PII-redacting `logger.ts`, `AppError`, `requestId`, `response`, `errorHandler`, `notFound`, `noSqlSanitizeMiddleware`, Helmet/CORS, `validate`, `mongo.ts`, `redis/client.ts`, `modules/health/*` (`/api/v1/healthz`, `/readyz`, `/config/features`), `app.ts`, `server.ts` + 14 unit/integration tests (`mongodb-memory-server`)
- `client/` (`@codeorbit/client`): React 19 + Vite 7 + TypeScript skeleton consuming `@codeorbit/shared`
- `runner/` (`@codeorbit/runner`) & `terminal-service/` (`@codeorbit/terminal-service`): TypeScript workspace skeletons
- `docs/01`–`05`, `docs/images/01`–`06.svg`, and [`docs/edge-cases.md`](./edge-cases.md)

### NOT Present Yet (DO NOT Claim Built Until Created & Verified)

- `.env` (local untracked runtime file — copy from `.env.example`)
- Phase 1+ backend modules (`auth`, `users`, `projects`, `files`, `workspace-sync`, `languages`, `executions`, `terminal`, `preview`, `github`, `ai`, `extensions`, `practice`, `goals`, `docs-hub`, `admin`)
- Phase 1+ frontend slices (Tailwind, shadcn/ui, TanStack Query, Redux Toolkit, Monaco, Auth UI, Dashboard)
- `CodeOrbit_IDE.pdf` (referenced in `PROJECT_PLAN.md`, **not committed** to the repo)

---

## 3. Instant Recall Cheat-Sheet (Core Specs & Numbers)

| Dimension                  | Canonical Baseline (from `PROJECT_PLAN.md`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Architecture**           | Modular monolith (`server/`) + 2 isolated workers (`runner/`, `terminal-service/`) + React/Vite SPA (`client/`) + `shared/` Zod contracts (ADR-001, ADR-009)                                                                                                                                                                                                                                                                                                                                                           |
| **Canonical Counts**       | **9** Phases (0–8) · **5** Workspaces · **17** Backend Modules · **16** Frontend Feature Slices · **24** Formal MongoDB Collections · **34** Error Codes · **8** Judge Verdicts · **160** Edge Cases (`EC-001`–`EC-160`) · **12** ADRs · **10** Conflicts (`C1–C10`) · **28** Gaps (`G1–G28`)                                                                                                                                                                                                                          |
| **Scope Tiers**            | **MVP:** Phases 0–4 + 5.1 · **v1.0:** 5.2–5.3, Phase 6, Phase 8 · **v1.1:** Phase 7 · **v2:** extra langs, LSP, executable ext, Google auth, 2FA                                                                                                                                                                                                                                                                                                                                                                       |
| **Non-Goals (v1)**         | Real-time multi-user collab, arbitrary VS Code extensions, public hostile multi-tenant hosting at scale, paid billing, mobile-native apps                                                                                                                                                                                                                                                                                                                                                                              |
| **Key Resolved Conflicts** | Terminal moved to Phase 7 (**C1**); 25 MB quota = source files only (**C2**); DB source of truth + Workspace Sync (**C3/ADR-006**); 1 terminal container / ≤3 shells (**C4**); `run` 10 s vs `session` 5 m idle / 60 m max (**C5**); Backend+Runner on VPS/local, Frontend on Vercel (**C6**); Queue on local Docker Redis, Upstash only for REST rate-limit/cache (**C7**); MongoDB authoritative `Sessions`, Redis revocation cache (**C8**); AI excludes `TestCases` (**C9**); per-language memory limits (**C10**) |
| **Feature Flags (6)**      | `FEATURE_EXECUTION`, `FEATURE_TERMINAL`, `FEATURE_AI`, `FEATURE_GITHUB_PUSH`, `FEATURE_EXTENSIONS`, `FEATURE_PREVIEW`                                                                                                                                                                                                                                                                                                                                                                                                  |
| **Default Limits (10)**    | Projects `10` · Storage `25 MB` · Max file `256 KB` · Concurrent exec `1` · Daily exec `100` · Exec timeout `10 s` · Exec memory `256 MB` (`512 MB` Java) · Output `64 KB` · Terminal sessions `1` (≤3 shells) · Terminal idle `5 min`                                                                                                                                                                                                                                                                                 |
| **Engineering Loop**       | `SLICE → CONTRACT → TEST-FIRST → BUILD (max 3 fix tries) → VERIFY → HARDEN → GATE → FREEZE → RETRO`                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **Testing Targets**        | ≥80% services/utils; **100%** security-critical utils (`pathSafe`, auth token rotation, judge verdicts); every edge case tested as `it('EC-XXX ...')`                                                                                                                                                                                                                                                                                                                                                                  |

---

## 4. Open Decisions & Immediate Next Actions

### Decisions Locked in Session #2

1. **ADR-002 (Language):** **TypeScript** across `shared`, `server`, `client`, `runner`, `terminal-service`.
2. **Dev Infrastructure:** `mongodb-memory-server` for automated tests + `docker-compose.yml` (`mongo:7.0`, `redis:7.2-alpine`, `mailpit:v1.22`) for local services once Docker Desktop is installed.
3. **Email Provider (G1):** **Mailpit** locally for dev, **Brevo** for production (Phase 1.2).

### Immediate Execution Queue (Close Phase 0 Gate → Enter Phase 1)

1. Install **Docker Desktop (WSL2)** on Windows so `docker compose up -d` boots MongoDB + Redis + Mailpit automatically (and prepares for Phase 3 container execution).
2. Copy `.env.example` → `.env` (no cloud IDs required yet for local Docker dev; optionally plug in MongoDB Atlas / Brevo / GitHub / AI keys when each phase arrives).
3. Commit and push Phase 0 to verify GitHub Actions CI (`ci.yml`) is green.
4. Begin **Phase 1 — Module 1.1 (Design system & app shell)** → **Module 1.2 (Auth backend: Argon2id, rotating refresh family, CSRF, Mailpit/Brevo)**.

---

## 5. Phase-by-Phase Recall Ledger (Phase 0 → Phase 8)

Update the **Status**, **Tag / Commit**, **Edge Cases Covered**, and **Recall Notes** columns at every module completion and phase gate.

| Phase       | Modules                                                                   | Status                   | Gate Tag                                        | Key Edge-Case IDs Owned                                                            | Rollback Target                             | Recall Notes / Lessons Learned                                                                                                                                                                                                                                                                  |
| ----------- | ------------------------------------------------------------------------- | ------------------------ | ----------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 0** | Tooling, CI, Compose, Env, Health                                         | 🟡 Code & Tests Green    | _(awaiting Docker + CI run)_                    | `EC-019`, `EC-020`, `EC-051`, `EC-153`–`EC-156`                                    | `bb965ce`                                   | 17/17 tests passing (`mongodb-memory-server`), 5/5 workspaces build/typecheck, 0 ESLint errors, 0 prod audit vulns; Docker Desktop not yet installed locally                                                                                                                                    |
| **Phase 1** | 1.1 UI Shell · 1.2 Auth API · 1.3 Auth UI · 1.4 Dashboard                 | 🟡 Code & 35 Tests Green | `p1-foundation` _(pending commit/E2E)_          | `EC-008`, `EC-021`–`024`, `EC-053`–`058`, `EC-062`–`065`, `EC-087`, `EC-091`–`092` | Phase 0                                     | Auth backend 100% tested (`mongodb-memory-server`), 0 ESLint errors, 5/5 build, 0 prod vulns; Playwright E2E + live Redis password paste pending                                                                                                                                                |
| **Phase 2** | 2.1 Projects · 2.2 Files API · 2.3 Editor/Explorer · 2.4 Autosave/Offline | 🟡 Code & 48 Tests Green | `p2-core-ide` _(pending commit/E2E)_            | `EC-001`–`009`, `EC-048`–`049`, `EC-066`–`086`, `EC-089`–`091`, `EC-148`           | `p1-foundation`                             | `pathSafe()` fuzz, atomic parallel quota `$inc`, `409` 3-way Diff modal, ZIP bomb/traversal defense, lazy Monaco worker build green; 0 prod vulns                                                                                                                                               |
| **Phase 3** | 3.1 Languages · 3.2 Runner Sandbox · 3.3 Exec API · 3.4 Run UI            | 🟡 Code & 61 Tests Green | `p3-execution` _(pending commit/Docker E2E)_    | `EC-010`–`019`, `EC-026`, `EC-093`–`105`, `EC-158`, `EC-160`                       | `p2-core-ide` (+ `FEATURE_EXECUTION=false`) | 10 hardened Docker flags, `X-Runner-Token` internal auth, abuse harness, `Idempotency-Key`, concurrency/daily quota fail-closed `503`, authenticated Socket.IO room ownership, Run UI panel all built & 61/61 tests green; live Docker runs activate once Docker Desktop + runner service start |
| **Phase 4** | 4.1 Problems/Seed · 4.2 Judge · 4.3 Practice UI                           | 🟡 Code & 68 Tests Green | `p4-dsa` _(pending commit/E2E)_                 | `EC-036`, `EC-044`–`046`, `EC-106`–`110`, `EC-134`                                 | `p3-execution`                              | 36 original CC-BY-4.0 problems seeded, hidden `TestCases` `select: false` + non-leakage verified, 8 canonical verdicts + auto-retry once + sandboxed special checker + stable Daily Four + lazy Practice UI green                                                                               |
| **Phase 5** | 5.1 GitHub + Workspace Sync · 5.2 Preview · 5.3 Docs Hub                  | 🟡 Code & 74 Tests Green | `p5-devtools` _(pending commit/E2E)_            | `EC-029`–`033`, `EC-047`, `EC-059`–`061`, `EC-113`–`125`, `EC-147`                 | `p4-dsa` (+ flags off)                      | AES-256-GCM key rotation, OAuth state replay audit, secret scanner + override audit, non-force push, isolated sandbox CSP preview, curated Docs Hub + UI all green (74/74 tests, 0 prod vulns)                                                                                                  |
| **Phase 6** | 6.1 Goals/Analytics · 6.2 AI Assistant                                    | 🟡 Code & 80 Tests Green | `p6-goals-ai` _(pending commit/E2E)_            | `EC-034`–`037`, `EC-040`–`043`, `EC-126`–`134`, `EC-141`–`145`                     | `p5-devtools` (+ `FEATURE_AI=false`)        | IANA 23h/25h DST & leap-day streaks, clamped/deduped heartbeats, versioned goals, Ollama/BYO AES-256-GCM gateway, secret redaction, hidden-test exclusion, hallucinated-path rejection all green (80/80 tests, 0 prod vulns)                                                                    |
| **Phase 7** | 7.1 Terminal Service · 7.2 Declarative Extensions                         | 🟡 Code & 87 Tests Green | `p7-terminal-ext` _(pending commit/Docker E2E)_ | `EC-026`–`028`, `EC-038`–`039`, `EC-088`, `EC-135`–`140`                           | `p6-goals-ai` (+ flags off)                 | Isolated Docker terminal container flags, C4/C5 caps & reapers, authenticated `/terminal` Socket.IO room isolation, declarative-only v1 extensions with re-consent & moderator controls all green (87/87 tests, 0 prod vulns)                                                                   |
| **Phase 8** | 8.1 Admin · 8.2 Account Lifecycle · 8.3 Hardening & Ops                   | ✅ Code & 94 Tests Green | `v1.0.0` _(ready to tag)_                       | `EC-024`–`025`, `EC-040`, `EC-050`, `EC-052`, `EC-151`                             | `p7-terminal-ext`                           | CLI-only `seed:admin`, RBAC + Redis/Socket.IO force-disconnect, last-admin protection, GDPR export, 7-day cascade purge w/ anonymized AuditLogs, `restore:test` live drill, OpenAPI 3.1, honest ADR-008 README, governance audit green                                                          |

---

## 6. Chronological Session Memory Log

### Session #15 — `2026-12-21`

- **Phase / Module:** Phase 10.6 (`v2.3.0`) — Live IDE Declarative Extension Runtime (Monaco Autocomplete Snippets, Extension Themes, Commands, Reserved-Shortcut Firewall, Settings Clamping, Workspace Extensions Sidebar & DSA Snippets)
- **What Changed (Verified Files):**
  - **Enriched Starter Catalog:** `server/src/modules/extensions/service.ts` (expanded from 3 to 8 curated declarative v1 extensions: React 19 & Tailwind Snippets, Express & FastAPI API Snippets, C++ 17 & Java 21 DSA Snippets, Dracula Neon Theme, Quick Dev Commands & Shortcuts, plus existing Midnight Theme, DSA Snippets, Web Snippets).
  - **Client Extension Runtime Engine:** `client/src/lib/extensionRuntime.ts` (enforces `EC-138` re-consent pause, `EC-139` moderator removal/disable, `EC-038`/`EC-039` runtime permission gating, `EC-136` deterministic priority conflict resolution, `EC-088` hex theme fallback, reserved OS/browser shortcut firewall blocking `Ctrl+S`/`Ctrl+C`/`Ctrl+W`/etc., safe settings bounds clamping, and automatic theme-override cleanup on uninstall or built-in theme switch).
  - **Monaco Integration:** `client/src/lib/monaco/setup.ts` (`registerExtensionMonacoThemes`, `syncMonacoExtensionSnippets` with strict `IDisposable.dispose()` cleanup preventing duplicate/leaked autocomplete items, `insertTextAtEditorCursor`).
  - **IDE & DSA UI:** `client/src/features/workspace/WorkspaceExtensionsPanel.tsx` (VS Code Activity Bar `Puzzle` sidebar with Active / Marketplace tabs, 1-click Snippet Insert, Apply/Reset Theme, Run Command, Re-consent alert, Conflict & Blocked-Shortcut notices), wired into `client/src/features/workspace/WorkspacePage.tsx` (Activity Bar, Status Bar `N ext`, `Ctrl+K` commands/snippets, safe keybinding handler, settings) and `client/src/features/practice/ProblemWorkspacePage.tsx` (Monaco autocomplete + top-bar **Snippets** picker for DSA solving).
  - **Tests:** `client/src/lib/__tests__/extensionRuntime.test.ts` (5 comprehensive edge-case tests covering `EC-038`, `EC-039`, `EC-088`, `EC-136`, `EC-138`, `EC-139`, reserved shortcut blocking, and cross-platform key matching).

### Session #14 — `2026-12-21`

- **Phase / Module:** Phase 10 (`v2.2.0`) — Orbit Aurora Color Polish, 4-Theme UI+Monaco Switcher, Modernized Production Landing Page, DSA Topic Study Suggestions (Official Links) & Contextual In-Workspace Official Docs Sidebar
- **What Changed (Verified Files):**
  - **Plan Spec:** `docs/06-phase10-color-theme-landing-plan.md` (complete phased plan + `TC-P10-01`–`TC-P10-07`).
  - **Theme Engine & Design System:** `client/src/lib/theme.ts` (4 validated dev themes: `orbit-aurora` default, `tokyo-night`, `catppuccin-mocha`, `emerald-terminal`, XSS/invalid fallback + cross-tab sync), `client/src/styles/tokens.css`, `client/src/lib/monaco/setup.ts` (`registerCodeOrbitMonacoThemes` registering 4 matching Monaco themes inside lazy chunk), `client/src/shared-ui/{ThemeSwitcher,LanguageBadge,Layouts,Primitives}.tsx`, `client/src/app/App.tsx`.
  - **Modernized Landing Page:** `client/src/features/auth/AuthPages.tsx` (removed stale Phase 1/2 copy & public `/dev/ui` link, added Orbit Aurora hero, live IDE code/terminal card, 9 semantic stack pills, 6 real verified platform pillars).
  - **DSA Topic Suggestions & Official Workspace Docs:** `client/src/lib/officialDocs.ts` (all 15 `DSA_TOPICS` with study concepts, USACO/CP-Algorithms guides & per-language MDN/Python/OpenJDK21/cppreference docs + contextual workspace stack/file/dependency docs detector), `server/src/seeds/docsCatalog.ts` (added Vite, Next.js, Vue 3, Svelte 5, FastAPI, Flask, Zod, USACO Guide, CP-Algorithms), `client/src/features/workspace/WorkspaceDocsPanel.tsx` (Activity Bar + Top Bar Official Docs sidebar with 1-click bookmarking), `client/src/features/practice/ProblemWorkspacePage.tsx` (Suggested Topics card + `Study Docs` tab + synced Monaco theme), `client/src/features/workspace/WorkspacePage.tsx` (Official Docs panel, synced Monaco themes, Status Bar theme cycler, `Ctrl+K` theme commands), `client/src/features/dashboard/DashboardPage.tsx`, `client/src/features/docs-hub/DocsHubPage.tsx`, `client/src/features/settings/AccountSettingsPage.tsx`.
  - **New Tests:** `client/src/lib/__tests__/theme.test.ts` (`TC-P10-01`–`TC-P10-04`) and `client/src/lib/__tests__/officialDocs.test.ts` (`TC-P10-05`–`TC-P10-06`).
- **Exact Next Step for Recall:** Verify full monorepo quality gate, push to `origin/main`, confirm Railway + Vercel deploys, and verify live production site.

### Session #13 — `2026-12-21`

- **Phase / Module:** Phase 9.5 — Auto-Bootstrap Live Dev Servers, Zero-`502` Live Preview Port Probing, Auto-Sync Packages & Comprehensive Framework/Terminal Edge-Case Hardening (`v2.1.0`)
- **What Changed (Verified Files):**
  - **Shared Contracts:** `shared/src/schemas/terminalExtensions.ts` (`autoSync` on `execTerminalCommandBodySchema`, `synced` on `TerminalExecResultDto`, `startDevServerBodySchema`, `TerminalPortStatusDto`, `TerminalDevServerResultDto`, `removeTerminalPackagesBodySchema`).
  - **Backend Firecracker Sandbox & Terminal API:** `server/src/server.ts` (`180s` HTTP `requestTimeoutMs` in `bootstrap()` while keeping `createHttpServer` default at `30s` for `EC-154`), `server/src/modules/terminal/vercelTerminalSandbox.ts` (`SANDBOX_DEFAULT_ENV` with `PIP_BREAK_SYSTEM_PACKAGES=1` fixing Ubuntu 26.04 Python 3.14 PEP 668, lockfile exclusion in `buildWorkspaceSyncScript` preserving C2 25 MB source quota, non-hanging `{ cmd } < /dev/null` keeping `cd` cwd persistence, bare `npm init` → `npm init -y`, `checkListeningPorts`, `startDevServer` auto-install + 30s port-bind polling + clean workspace server stop on `forceInstall`, argv-safe `uninstallPackages`), `server/src/modules/terminal/{service,index}.ts` (`GET /ports`, `POST /start-dev`, `DELETE /packages`, `autoSync` in `/exec`, cloud-restart `sandboxMode` preservation), `server/src/seeds/templates.ts` (`nextjs-starter` `tsconfig.json`, `mern-starter` dual Express+Vite boot), `server/src/modules/terminal/__tests__/firecrackerTerminal.integration.test.ts`, `docs/openapi.yaml`.
  - **Frontend Workbench UX:** `client/src/services/phase7Api.ts`, `client/src/features/workspace/PreviewPanel.tsx` (polls `/ports`, only mounts live iframe when `listening: true` — zero `502 SANDBOX_NOT_LISTENING`, 1-click **Install & Start Dev Server** + **Reinstall & Restart** + startup logs + port auto-snap), `client/src/features/workspace/TerminalPanel.tsx` (1-click **Install & Start Dev**, auto-sync on mutating commands, `npm i init` typo hint recommending `npm init -y`), `client/src/features/workspace/PackagesPanel.tsx` (**Initialize `package.json`** button, hover package remove for npm/pip, clear `node_modules` VM explanation), `client/src/features/workspace/{ExecutionPanel,WorkspacePage}.tsx` (framework detection banner + Open Live Preview shortcut, bundler config exclusion in entry dropdown, project-switch terminal reset, smart framework layout).
- **Commands & Test Results (Observed Output):**
  - `npm run format` → clean
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (`5 / 5` workspaces passed)
  - `npm run build` → exit `0` (`5 / 5` workspaces built cleanly)
  - `npm test` → exit `0` (`32` test files, `100 / 100` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Exact Next Step for Recall:** Push to `origin/main`, wait for Railway + Vercel deploys, and run live E2E QA confirming real HTTP `200 OK` preview URLs across React, Vue, Express, FastAPI, and Node `npm init` + package install/remove.

### Session #12 — `2026-12-21`

- **Phase / Module:** Phase 9 — CodeSandbox Template Gallery & VS Code Cloud Workbench (`v2.0.0`: Modules 9.1–9.4) + Vercel Asset Caching Fix (`07c734a`)
- **What Changed (Verified Files):**
  - **Module 9.1 (17-Template Catalog & CodeSandbox UI):** `shared/src/schemas/workspace.ts` (`TEMPLATE_CATEGORIES`, 17 `TEMPLATE_IDS`, enriched `ProjectTemplateSummary`), `server/src/seeds/templates.ts` (React, React TS, Next.js, Vue 3, Svelte 5, HTML+Tailwind, Express API, Node TS API, Python FastAPI, Python Flask, Fullstack React+Express, JS, Node, Python, Java 21, C++ 17, Vanilla Web), `server/src/seeds/__tests__/templates.test.ts` (`TC-AH-P9-01`), `client/src/features/dashboard/{CreateSandboxModal,DashboardPage}.tsx` (category tabs, search, recently used, quick-start bar, project cards grid).
  - **Module 9.2 (Bidirectional Live Hot-Reload & Safe Package Manager API):** `shared/src/schemas/terminalExtensions.ts` (`safePackageSpecSchema`, `installTerminalPackagesBodySchema`, `pushTerminalFilesBodySchema`), `server/src/modules/terminal/{vercelTerminalSandbox,service,index}.ts` (`POST /terminal/sessions/:sessionId/push-files`, `POST /terminal/sessions/:sessionId/packages` using direct argv arrays with zero shell interpolation), `server/src/modules/terminal/__tests__/firecrackerTerminal.integration.test.ts` (`TC-SEC-P9-01`, `TC-SEC-P9-02`), `docs/openapi.yaml`.
  - **Module 9.3 (VS Code Workbench UI):** `client/src/services/phase7Api.ts`, `client/src/features/workspace/FileExplorer.tsx` (collapsible nested folder tree, New Folder, New File inside folder, language icons), `client/src/features/workspace/PackagesPanel.tsx` (live npm/pnpm/pip installer + manifest viewer), `client/src/features/workspace/PreviewPanel.tsx` (dual-mode Firecracker Live Server preview locked to `https://*.vercel.run` `TC-SEC-P9-03` + Static HTML CSP sandbox), `client/src/features/workspace/{TerminalPanel,WorkspacePage}.tsx` (Activity Bar, breadcrumbs, Format Document, `Ctrl+S`/`Ctrl+P`/`Ctrl+K`/`Ctrl+B`/`Ctrl+\`` shortcuts, Command Palette `>`mode, automatic save → Firecracker HMR push, bottom Status Bar with cursor`Ln, Col`, wrap, font size).
- **Commands & Test Results (Observed Output):**
  - `npm run format` → clean
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (`5 / 5` workspaces passed)
  - `npm run build` → exit `0` (`5 / 5` workspaces built cleanly)
  - `npm test` → exit `0` (`32` test files, `100 / 100` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Exact Next Step for Recall:** Push `v2.0.0` to `origin/main` and run live production E2E QA against `https://codeorbit-ide.vercel.app` and `https://codeorbit-api-production.up.railway.app`.

### Session #11 — `2026-12-21`

- **Phase / Module:** Cloud Firecracker Sandbox (`@vercel/sandbox` ADR-008 Upgrade) + Multi-Language/Framework Terminal + Full GitHub Connect/Import/Push UI
- **Cloud Provisioned:**
  - Pre-baked reusable Firecracker runtime snapshot `codeorbit-base-runtimes` (`snap_c7d4c3c7766a75117c0984cbf101`, region `bom1` Mumbai) on Vercel project `prj_J2MTizQtJf5LwUOwHlZX2L48Mlu0` with **Ubuntu 26.04, Node 24.24, npm 11, pnpm 11, Bun 1.4.5, tsx 4.23, Python 3.14, pip3 25, uv 0.14, OpenJDK 21 (`javac`/`java`), GCC/G++ 15.2, Git 2.53**.
  - Set non-secret Railway `codeorbit-api` variables: `SANDBOX_PROVIDER=auto`, `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`, `VERCEL_SANDBOX_REGION=bom1`, `VERCEL_BASE_SANDBOX_NAME=codeorbit-base-runtimes`.
- **What Changed (Verified Files):**
  - `@codeorbit/shared`: added `react-vite`, `express-api`, `python-fastapi` to `TEMPLATE_IDS` (`schemas/workspace.ts`); added `execTerminalCommandBodySchema`, `TerminalExecResultDto`, `TerminalSyncResultDto`, `TerminalPreviewUrlDto` and extended `TerminalSessionDto` (`schemas/terminalExtensions.ts`).
  - `@codeorbit/server`: added `@vercel/sandbox` v5.4.1; added `core/sandbox/vercelSandboxBase.ts` (self-healing snapshot fork manager); added `modules/executions/vercelSandboxClient.ts` (`networkPolicy: 'deny-all'`, safe `/tmp/codeorbit_stdin`, JS/TS/Python/Java/C++ compile+run, 64 KB cap, TLE/OOM/OLE verdicts, live `AH-04` verify); added `modules/terminal/vercelTerminalSandbox.ts` + `/terminal/sessions/:sessionId/exec` & `/sync` endpoints (SSRF-hardened outbound registries, exposed dev-server ports 3000/5173/8000, cwd tracking, detached dev-server mode, non-destructive MongoDB file sync via `files/service.ts#syncExternalFilesInternal`); wired `ProjectModel` enum to shared `TEMPLATE_IDS`; added 3 framework templates in `seeds/templates.ts`; enhanced `github/client.ts` & `github/index.ts` (`oauthConfigured`, `redirect_uri`, empty-repo handling); synced `docs/openapi.yaml`.
  - `@codeorbit/client`: upgraded `TerminalPanel.tsx` (live Firecracker Linux commands, quick chips, Background Dev Server toggle, clickable Port 3000/5173/8000 preview links, 1-click **Sync Files → Editor**), upgraded `GitHubSyncModal.tsx` (Connect/Disconnect, searchable **Import Repository**, repo dropdown for Scan & Push), added **Import from GitHub** panel to `DashboardPage.tsx`, updated `ExecutionPanel.tsx` (`.ts`/`.tsx` + neutral sandbox status) & `ProblemWorkspacePage.tsx`.
  - Tests: added `server/src/modules/executions/__tests__/vercelSandboxClient.test.ts` (4 tests) & `server/src/modules/terminal/__tests__/firecrackerTerminal.integration.test.ts` (1 full E2E integration test).
- **Commands & Test Results (Observed Output):**
  - `npm run format` → clean
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (`5 / 5` workspaces passed)
  - `npm run build` → exit `0` (`5 / 5` workspaces built cleanly)
  - `npm test` → exit `0` (`31` test files, `99 / 99` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Live Production Verification (Observed Output):**
  - All 6 feature flags LIVE (`true`) on both `https://codeorbit-api-production.up.railway.app` and `http://localhost:4000`: `FEATURE_EXECUTION`, `FEATURE_TERMINAL`, `FEATURE_AI`, `FEATURE_GITHUB_PUSH`, `FEATURE_EXTENSIONS`, `FEATURE_PREVIEW`.
  - All 4 Firecracker languages verified LIVE (`available`): JS/TS (`TS:42`), Python 3.14 (`PY:42`), Java 21 (`JAVA:42`), C++ 17 (`CPP:42`); DSA Practice `balanced-signal-brackets` live submit judged `ACCEPTED` (`4/4` tests).
  - Live Firecracker Terminal verified: `npm install` + `express` import (`3.5s`), exposed dev-server ports `3000`/`5173`/`8000`, and `Sync Files -> Editor` (`2` created).
  - Live GitHub OAuth verified: `/api/v1/github/connection` → `oauthConfigured: true`; `/api/v1/github/oauth/start` → real GitHub OAuth URL with PKCE `S256` and signed state cookie.
- **Exact Next Step for Recall:** Production `v1.1.0` is live and 100% green across Vercel (`https://codeorbit-ide.vercel.app`), Railway (`https://codeorbit-api-production.up.railway.app`), MongoDB Atlas, Railway Redis, Vercel Firecracker Sandbox, Gemini/Groq AI, and GitHub OAuth.

### Session #10 — `2026-12-21`

- **Phase / Module:** Live UX Fixes + Dual AI (Google Gemini + Groq) + **Phase 8 (`v1.0.0`: 8.1 Admin, 8.2 Account Lifecycle, 8.3 Hardening & Ops)**
- **What Changed (Verified Files):**
  - **Live IDE UX & Dual AI:** `client/index.html` (SVG favicon), `client/src/features/workspace/{AiAssistantPanel,TerminalPanel,PreviewPanel,ExecutionPanel,GitHubSyncModal,WorkspacePage}.tsx`, `client/src/features/dashboard/DashboardPage.tsx`, `server/src/modules/ai/{index,service}.ts`, `server/src/modules/preview/service.ts` (CSS/JS inlining + opaque-origin console bridge), `.env` + `.env.example` + `server/src/config/env.ts` (live verified Google Gemini `gemini-3.5-flash-lite` + Groq `openai/gpt-oss-120b` model switcher)
  - **Phase 8.1 Admin Governance:** `shared/src/schemas/adminUsers.ts`, `server/src/scripts/seedAdmin.ts` (`npm run seed:admin` CLI-only bootstrap), `server/src/modules/admin/{service,index}.ts` (`requireRole('admin')`, suspend + session/job/terminal kill + Redis pub/sub & Socket.IO `disconnectUserSockets` `EC-024`/`TC-SEC-P8-02`, last-admin guard `EC-050`, language toggle, extension moderation, queue & AuditLogs viewer), `client/src/features/admin/AdminDashboardPage.tsx` (`/admin`)
  - **Phase 8.2 Account Lifecycle:** `server/src/modules/users/{service,index}.ts` (profile/IANA TZ update `EC-040`, redacted GDPR JSON export, 7-day grace deletion + idempotent cascade purge saga preserving anonymized `AuditLogs` `EC-025`), cross-module `purge*` hooks across `auth`, `projects`, `files`, `executions`, `practice`, `github`, `docs-hub`, `goals`, `ai`, `terminal`, `extensions`, `client/src/features/settings/AccountSettingsPage.tsx` (`/settings`), `client/src/services/phase8Api.ts`
  - **Phase 8.3 Hardening, Ops & Governance Audit:** `server/src/scripts/restoreTest.ts` (`npm run restore:test` live drill `EC-151`), `docs/openapi.yaml` (OpenAPI 3.1.0), `README.md` (complete setup + explicit ADR-008 Docker boundary & gVisor/Firecracker upgrade path), `server/src/modules/admin/__tests__/phase8.integration.test.ts`, `server/src/config/__tests__/governanceAudit.test.ts` (`TC-AH-P8-01`, `TC-AH-P8-02`, `TC-AH-P0-02`)
- **Edge Cases Newly Handled:** `EC-024`, `EC-025`, `EC-040`, `EC-050`, `EC-052`, `EC-151` (`113 / 160` handled, `30` partial, `0` deferred, `17` pending)
- **Exact Next Step for Recall:** All 9 phases (`Phase 0 → Phase 8`) complete! Awaiting user decision on Git commit/push (`v1.0.0`), optional Docker Desktop install for live container execution, or cloud deployment (Vercel + VPS/Railway).

### Session #9 — `2026-12-21`

- **Phase / Module:** Phase 7 — Isolated Terminal Service & Declarative Extensions (`p7-terminal-ext`: Modules 7.1–7.2)
- **What Changed (Verified Files):**
  - `@codeorbit/shared`: `schemas/terminalExtensions.ts` + `__tests__/extensions.test.ts` (strict declarative-only manifest validator blocking executable keys `TC-AH-P7-01`, size/depth caps `EC-137`, apiVersion check `EC-140`, hex color fallback `EC-088`, conflict detector `EC-136`)
  - `@codeorbit/terminal-service`: `sandbox/containerFlags.ts` (hardened Docker flags, non-root, `--network none`, `--read-only`, `--cap-drop=ALL`), `sessions/sessionManager.ts` (CSPRNG session IDs, 1 container / ≤3 shells C4, 64 KB ring buffer, 60s grace window `EC-027`, 4m warn / 5m idle / 60m max reaper `EC-028`), `__tests__/terminalService.security.test.ts`
  - `@codeorbit/server`: `modules/terminal/{model,service,index}.ts`, `sockets/terminalSocket.ts` (authenticated `/terminal` namespace + per-session ownership `TC-SEC-P7-01`), `modules/extensions/{model,service,index}.ts` (3 seeded starter extensions, permission allow-list `EC-039`, escalation re-consent `EC-138`, moderator force-disable `EC-139`, clean uninstall), `modules/extensions/__tests__/phase7.integration.test.ts`, wired in `routes/v1/index.ts`, `app.ts`, `server.ts`
  - `@codeorbit/client`: `services/phase7Api.ts`, lazy-loaded `features/extensions/ExtensionsPage.tsx` (`/extensions` + top-nav link), `features/workspace/TerminalPanel.tsx` docked in `WorkspacePage.tsx`
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (`5 / 5` workspaces passed)
  - `npm run build` → exit `0` (`5 / 5` workspaces built cleanly)
  - `npm test` → exit `0` (`27` test files, `87 / 87` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Edge Cases Newly Handled:** `EC-027`, `EC-028`, `EC-038`, `EC-039`, `EC-088`, `EC-135`, `EC-136`, `EC-137`, `EC-138`, `EC-139`, `EC-140` (`107 / 160` handled total, `32` partial, `21` pending)
- **Exact Next Step for Recall:** Proceed to the **FINAL PHASE — Phase 8 (`v1.0.0`: 8.1 Admin Dashboard & CLI-only Admin Seed, 8.2 Account Export/Deletion Saga, 8.3 Hardening, Backup Drill, Honest Security Docs & Release Polish)**.

### Session #8 — `2026-12-21`

- **Phase / Module:** Phase 6 — Goals, Analytics & Provider-Independent AI Assistant (`p6-goals-ai`: Modules 6.1–6.2) + `VerifyEmailPage` StrictMode Fix
- **What Changed (Verified Files):**
  - `@codeorbit/shared`: `schemas/goalsAi.ts`, `utils/timezones.ts` + `__tests__/timezones.test.ts` (IANA 23h/25h DST, leap day Feb 29, local midnight split `EC-142`), `utils/aiSafety.ts` + `__tests__/aiSafety.test.ts` (`<USER_CODE_DATA>` fence, sensitive file detection, secret redaction `EC-130`, priority context truncation `EC-129`, hallucinated-path rejection `TC-AH-P6-02`)
  - `@codeorbit/server`: `modules/goals/{model,service,index}.ts` (versioned goals `EC-042`, clamped/deduped heartbeats `EC-141`, 24h backdate cap `EC-143`, `DailyStats` heatmap & streak, starter suggestions `EC-144`), `modules/ai/{model,provider,service,index}.ts` (Ollama/BYO `AES-256-GCM` gateway, `403 AI_CONTEXT_DENIED`, daily quota `EC-035`, hidden DSA test exclusion `EC-036`, diff `baseVersion` check `EC-037`, layered DSA hints `EC-134`), `modules/goals/__tests__/goalsAi.integration.test.ts`, mounted in `routes/v1/index.ts` & `app.ts`
  - `@codeorbit/client`: `services/goalsAiApi.ts`, `hooks/useActivityHeartbeat.ts` (visible + recent input gating `EC-043`), lazy-loaded `features/goals/GoalsAnalyticsPage.tsx` (`/analytics` + top-nav link), `features/workspace/AiAssistantPanel.tsx` docked in `WorkspacePage.tsx`, and StrictMode single-flight dedupe in `features/auth/AuthPages.tsx` (`VerifyEmailPage`)
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (`5 / 5` workspaces passed)
  - `npm run build` → exit `0` (`5 / 5` workspaces built cleanly)
  - `npm test` → exit `0` (`24` test files, `80 / 80` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Edge Cases Newly Handled:** `EC-034`, `EC-035`, `EC-036` (promoted), `EC-037`, `EC-041`, `EC-042`, `EC-126`–`132`, `EC-134` (promoted), `EC-141`–`145` (`96 / 160` handled total, `32` partial, `32` pending)
- **Exact Next Step for Recall:** Proceed to **Phase 7 (`p7-terminal-ext`: 7.1 Isolated Terminal Service, 7.2 Declarative Extensions Marketplace)** — only Phases 7 and 8 left!

### Session #7 — `2026-12-21`

- **Phase / Module:** Beginner Real-World DSA Track (Phase 4 enhancement) + Phase 5 — Developer Tools (`p5-devtools`: Modules 5.1–5.3)
- **What Changed (Verified Files):**
  - **Beginner Real-World DSA Track:** Added `server/src/seeds/problems/beginnerCatalog.ts` (12 everyday beginner problems under `basics` topic → 48 total original CC-BY-4.0 problems), gentler Daily Four ramp in `practice/service.ts` for new learners (`< 4` solved), and **Beginner Real-World Track (12)** filter pill in `PracticeDashboardPage.tsx`
  - **Shared Contracts & Security:** `shared/src/schemas/devtools.ts`, `shared/src/utils/secretScanner.ts` + `__tests__/secretScanner.test.ts` (regex + Shannon entropy secret detection with masked previews only)
  - **Backend Phase 5:** `server/src/core/security/crypto.ts` + `__tests__/crypto.test.ts` (`AES-256-GCM` key-versioned envelope encryption & rotation), `server/src/modules/workspace-sync/index.ts` (`.gitignore`, LFS/submodule, binary/size import filtering & workspace diff), `server/src/modules/github/{model,client,service,index}.ts` (signed OAuth state + replay audit, duplicate account/unverified email checks, import, secret-scanned non-force push behind `FEATURE_GITHUB_PUSH`, HMAC webhook dedupe), `server/src/modules/preview/{service,index}.ts` (separate `PREVIEW_ORIGIN`, strict `sandbox allow-scripts` CSP without `allow-same-origin`, origin-checked console bridge), `server/src/seeds/docsCatalog.ts` + `server/src/modules/docs-hub/{model,service,index}.ts`, `server/src/modules/github/__tests__/devtools.integration.test.ts`
  - **Frontend Phase 5:** `client/src/services/devtoolsApi.ts`, lazy-loaded `client/src/features/docs-hub/DocsHubPage.tsx` (`/docs`), `client/src/features/workspace/{PreviewPanel,GitHubSyncModal}.tsx` integrated into `WorkspacePage.tsx`, top-nav **Docs Hub** link in `Layouts.tsx`
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (`5 / 5` workspaces passed)
  - `npm run build` → exit `0` (`5 / 5` workspaces built cleanly)
  - `npm test` → exit `0` (`21` test files, `74 / 74` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Edge Cases Newly Handled:** `EC-032`, `EC-047`, `EC-059`, `EC-060`, `EC-061`, `EC-116`, `EC-122`, `EC-125`, `EC-147` (`77 / 160` handled total, `31` partial, `52` pending)
- **Exact Next Step for Recall:** Proceed to **Phase 6 (`p6-goals-ai`: 6.1 Goals, Activity & Timezone/DST-Safe Analytics, 6.2 Provider-Independent AI Assistant)**.

### Session #6 — `2026-12-21`

- **Phase / Module:** Phase 4 — DSA Practice Mode & Deterministic Judge (`p4-dsa`: Modules 4.1–4.3)
- **What Changed (Verified Files):**
  - `@codeorbit/shared`: `schemas/practice.ts` (DSA topics/difficulties, 64 KB code cap `EC-110`, non-leaking DTOs), `utils/judge.ts` (`normalizeJudgeOutput`, `compareJudgeOutput` exact/float/unordered-lines, `resolveOverallVerdict` canonical §22 precedence, `sanitizeSubmissionTestResult`), `__tests__/judge.test.ts`
  - `@codeorbit/server`: `seeds/problems/{starterTemplates,catalog}.ts` (36 original CC-BY-4.0 licensed problems across 14 topics with 3-tier hints, editorials, ≥2 visible + ≥2 hidden tests, special checker), `seeds/problems/__tests__/catalog.test.ts`, `modules/practice/{model,repository,judge,service,controller,routes,index}.ts` (`TestCaseModel` `select: false` hidden protection, auto-retry once on `INTERNAL_EXECUTION_ERROR`, sandboxed special checker, randomized hidden test order, stable timezone-aware Daily Four recommender), `modules/practice/__tests__/practice.integration.test.ts`, mounted in `routes/v1/index.ts` & `app.ts`
  - `@codeorbit/client`: `services/practiceApi.ts`, lazy-loaded `features/practice/{PracticeDashboardPage,ProblemWorkspacePage}.tsx` (per-language local draft persistence, progressive hints, editorial, Run Samples / Submit, masked hidden test verdicts), routes in `app/router.tsx`, **DSA Practice** nav link in `shared-ui/Layouts.tsx`
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (`5 / 5` workspaces passed)
  - `npm run build` → exit `0` (`5 / 5` workspaces built cleanly)
  - `npm test` → exit `0` (`18` test files, `68 / 68` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Edge Cases Newly Handled:** `EC-044`–`046`, `EC-106`, `EC-107`, `EC-108`, `EC-109`, `EC-110` (`EC-036` & `EC-134` partial pending Phase 6.2 AI context checks; `68 / 160` handled total, `22` partial, `70` pending)
- **Exact Next Step for Recall:** Proceed to **Phase 5 (`p5-devtools`: 5.1 GitHub + Workspace Sync, 5.2 Isolated Live Preview, 5.3 Curated Docs Hub)**.

### Session #5 — `2026-12-21`

- **Phase / Module:** Branded Auth Email Templates + Phase 3 — Code Execution Engine (`p3-execution`: Modules 3.1–3.4)
- **What Changed (Verified Files):**
  - `@codeorbit/server` (Email Polish): `core/mail/templates.ts` + `__tests__/templates.test.ts` (dark-themed responsive HTML + text emails for verify, already-registered, password-reset), `core/mail/mailer.ts` (`CodeOrbit IDE <...>` sender display name), wired in `modules/auth/service.ts`
  - `@codeorbit/shared`: `utils/executionState.ts` + `__tests__/executionState.test.ts`, `schemas/execution.ts`
  - `@codeorbit/runner`: `languages/specs.ts` (JS/Python/Java 512MB C10/C++, `detectJavaMainClass`, POSIX boundary), `sandbox/dockerFlags.ts` (all 10 isolation flags), `sandbox/executor.ts` (`DockerSandboxExecutor` with disk floor, watchdog, OOM 137, 64 KB output kill, EOF stdin, cancel, verify, orphan reaper), `api/app.ts` (`X-Runner-Token` constant-time auth), `sandbox/__tests__/runner.security.test.ts`
  - `@codeorbit/server`: `modules/languages/*` (unverified-by-default `AH-04`), `modules/executions/*` (`ExecutionJobModel` 30d TTL, `ExecutionsRepository`, `HttpRunnerClient` ADR-004, `RedisExecutionGuardStore` fail-closed `EC-019`, `ExecutionsService` with `Idempotency-Key`, concurrency/daily quota, cancel, stuck-job reaper), `sockets/executionSocket.ts` (authenticated `/executions` namespace + per-room ownership check `TC-SEC-P3-06`), `modules/executions/__tests__/executions.integration.test.ts`, wired in `routes/v1/index.ts`, `app.ts`, `server.ts`
  - `@codeorbit/client`: `services/{executionApi,socketClient}.ts`, `features/workspace/ExecutionPanel.tsx` docked inside `WorkspacePage.tsx`, `/socket.io` WebSocket proxy added in `client/vite.config.ts`
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (5 / 5 workspaces passed)
  - `npm run build` → exit `0` (5 / 5 workspaces built cleanly)
  - `npm test` → exit `0` (`15` test files, `61 / 61` tests passed in `10.41s`)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Edge Cases Newly Handled:** `EC-010`, `EC-011`, `EC-012`, `EC-014`, `EC-015`, `EC-016`, `EC-017`, `EC-018`, `EC-026`, `EC-093`, `EC-094`, `EC-096`, `EC-097`, `EC-100`, `EC-102`, `EC-103`, `EC-105`, `EC-158`, `EC-160` (`60 / 160` handled total, `20` partial, `80` pending)
- **Exact Next Step for Recall:** Proceed to **Phase 4 (`p4-dsa`: Original DSA Problems + Deterministic Judge + Practice UI)**; install Docker Desktop (WSL2) whenever ready to run live containers via `@codeorbit/runner` and flip `FEATURE_EXECUTION=true`.

### Session #4 — `2026-12-20`

- **Phase / Module:** Phase 2 — Core IDE (`p2-core-ide`: Modules 2.1, 2.2, 2.3, 2.4)
- **What Changed (Verified Files):**
  - `@codeorbit/shared`: `utils/pathSafe.ts` (`pathSafe`, `isInvalidFolderMove`, `isSafeRegexPattern`), `schemas/workspace.ts`
  - `@codeorbit/server`: `core/quota/storageQuota.ts` (atomic single-doc conditional `$inc` quota), `core/utils/fileContent.ts` (size/NUL/binary/BOM/CRLF), `core/utils/zipSafety.ts` (Central Directory pre-inflation zip-bomb/symlink/traversal inspection via `fflate`), `seeds/templates.ts` (6 starter templates), `modules/projects/*`, `modules/files/*`, mounted in `routes/v1/index.ts`
  - `@codeorbit/client`: `services/workspaceApi.ts`, `lib/offlineBuffer.ts` (IndexedDB + `localStorage` fallback + viewport clamp + `BroadcastChannel`), `lib/monaco/setup.ts` (explicit Vite workers + fallback), `hooks/useOnlineStatus.ts`, Redux `workspaceSlice` in `app/store.ts`, live Projects Dashboard in `features/dashboard/DashboardPage.tsx`, lazy-loaded `features/workspace/{WorkspacePage,FileExplorer,ConflictModal}.tsx` in `app/router.tsx`
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (5 / 5 workspaces passed)
  - `npm run build` → exit `0` (5 / 5 workspaces built; Monaco lazy-split with explicit worker chunks)
  - `npm test` → exit `0` (`11` test files, `48 / 48` tests passed)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities`)
- **Edge Cases Newly Handled:** `EC-001`, `EC-003`, `EC-004`, `EC-005`, `EC-006`, `EC-007`, `EC-048`, `EC-066`, `EC-067`, `EC-068`, `EC-069`, `EC-070`, `EC-071`, `EC-072`, `EC-076`, `EC-077`, `EC-079`, `EC-080`, `EC-081`, `EC-089`, `EC-090` (`41 / 160` handled total, `16` partial)
- **Exact Next Step for Recall:** Paste real Railway `REDIS_PASSWORD` into `.env` line 19 for live local auth/IDE usage; install Docker Desktop + WSL2 before running live Phase 3 container execution; proceed to **Phase 3 (`p3-execution`: Language Registry, Runner Sandbox + Abuse Suite, Executions API/Queue, Run UI)**.

### Session #3 — `2026-12-20`

- **Phase / Module:** Phase 1 — Modules 1.1, 1.2, 1.3, 1.4 (`p1-foundation`) + Cloud Infra Setup
- **Branch / Commit / Tag:** `main` · uncommitted locally on top of `bb965ce`
- **Cloud Provisioned:**
  - MongoDB Atlas: Project `CodeOrbit` (`6b280bc6d30ed19be012964a`), Free M0 `CodeOrbitCluster` (AWS `AP_SOUTH_1`), user `codeorbit_app` → **LIVE & PINGED** via `npm run check:connections`
  - Railway: Project `CodeOrbit` (`4e058d11-ca8a-4b7a-ac75-fac2f98a7548`) → `Redis` 8.2 (`crossover.proxy.rlwy.net:29707`, needs real `REDIS_PASSWORD` pasted in `.env` line 19) + `Mailpit` v1.22 (`ballast.proxy.rlwy.net:18354`, Web Inbox `https://mailpit-production-c1d3268a.up.railway.app` → **LIVE & REACHABLE**)
- **What Changed (Verified Files):**
  - `@codeorbit/shared`: `schemas/auth.ts`, `utils/email.ts` (normalization, homoglyph check `EC-054`, disposable domain check `EC-055`)
  - `@codeorbit/server`: `core/security/{password,tokens,csrf,rateLimit}.ts`, `core/audit/auditLog.model.ts`, `core/mail/mailer.ts`, `middleware/auth.ts`, `modules/auth/{model,repository,service,controller,routes,index}.ts`, mounted `/api/v1/auth/*` in `routes/v1/index.ts` & `app.ts`
  - `@codeorbit/client`: Tailwind v4 + `styles/tokens.css`, 34-code `copy/errors.ts`, `shared-ui/{ErrorBoundary,DelayedSkeleton,ToastProvider,Primitives,Layouts,DevUiPage}.tsx`, UI-only `app/store.ts`, `services/{apiClient,authApi}.ts`, `hooks/useAuth.ts`, `features/auth/{AuthPages,ProtectedRoute}.tsx`, `features/dashboard/DashboardPage.tsx`, `app/{router,App}.tsx`
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings; zero cross-feature imports)
  - `npm run typecheck` → exit `0` (5 / 5 workspaces passed)
  - `npm run build` → exit `0` (5 / 5 workspaces built; Vite client built in `4.12s`)
  - `npm test` → exit `0` (`7` test files, `35 / 35` tests passed, zero warnings)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities` after upgrading `nodemailer@^10.6.8`)
- **Edge Cases Covered (`EC-XXX`):** `EC-008`, `EC-019`, `EC-021`, `EC-022`, `EC-023`, `EC-024` (HTTP), `EC-053`, `EC-054`, `EC-055`, `EC-056`, `EC-057`, `EC-058`, `EC-063`, `EC-064`, `EC-065`
- **Open Blockers / Pending Items:** Replace literal `PASTE_REDIS_PASSWORD` on line 19 of `.env` with real Railway `REDIS_PASSWORD`; run live full-stack smoke test (register → click Mailpit link → login → dashboard) and Playwright E2E; then proceed to **Phase 2 (Projects, Files, Monaco Editor & Offline Autosave)**.

### Session #2 — `2026-12-20`

- **Phase / Module:** Phase 0 — Repository, Tooling, Guardrails
- **Branch / Commit / Tag:** `main` · uncommitted locally on top of `bb965ce` · tag _none yet_
- **Locked Decisions:** ADR-002 = TypeScript; Dev DB/Redis = Docker Compose + `mongodb-memory-server` tests; Email = Mailpit (dev) + Brevo (prod).
- **What Changed (Verified Files):**
  - Root configs: `package.json`, `tsconfig.base.json`, `eslint.config.mjs` (architecture boundary guards), `.prettierrc.json`, `.editorconfig`, `.gitattributes`, `.gitignore`, `.nvmrc` (`24`), `vitest.config.ts`, `docker-compose.yml`, `.env.example`, `.husky/*`, `.github/workflows/ci.yml`, PR/Issue templates, `CONTRIBUTING.md`.
  - `@codeorbit/shared`: exact 34 error codes, 8 verdicts + precedence, 6 feature flags, Zod envelope schemas (`shared/src/**`).
  - `@codeorbit/server`: Zod fail-fast env (`EC-051`), limits/features config, PII-redacting Pino logger (`EC-156`), `AppError`, requestId/response/errorHandler (`EC-153`, `EC-148`), Helmet/CORS (`EC-155`), NoSQL sanitizer, Mongo/Redis probes, `modules/health/*` (`/api/v1/healthz`, `/readyz`, `/config/features`), Slowloris-hardened HTTP server (`EC-154`).
  - `@codeorbit/client`, `@codeorbit/runner`, `@codeorbit/terminal-service` skeletons + `docs/edge-cases.md` (`7 / 160` handled).
- **Commands & Test Results (Observed Output):**
  - `npm run lint` → exit `0` (`0` errors, `0` warnings)
  - `npm run typecheck` → exit `0` (all 5 workspaces green)
  - `npm run build` → exit `0` (all 5 workspaces built; Vite client built in `900ms`)
  - `npm test` → exit `0` (`3` test files, `17 / 17` tests passed including live `mongodb-memory-server`)
  - `npm audit --omit=dev` → exit `0` (`found 0 vulnerabilities` after upgrading `mongoose@^9.13.6` and `zod@^4.6.7`)
- **Edge Cases Covered (`EC-XXX`):** `EC-019`, `EC-020`, `EC-051`, `EC-153`, `EC-154`, `EC-155`, `EC-156`
- **Open Blockers / Fix Count:** Local Docker Desktop not yet installed (needed to run `docker compose up -d` and later Phase 3 sandbox). Loop fix iterations used: `2 / 3` (ESLint index allow-rule + Vite 7 dedupe + mongoose 9 / zod 4 audit fix).
- **Exact Next Step for Recall:** Install Docker Desktop (or supply cloud URIs if preferred), run `docker compose up -d`, commit & push Phase 0 to verify CI green, then begin **Phase 1.1 (Design system & app shell)** and **Phase 1.2 (Auth backend)**.

### Session #1 — `2026-12-20`

- **Actions Completed:**
  1. Cloned `https://github.com/surya236-chandra/CodeOrbit` into `c:\CodeOrbit` (`main`, HEAD `bb965ce`).
  2. Read entire repository verbatim (`README.md` 1 line + `PROJECT_PLAN.md` all 1,162 lines / 22 sections).
  3. Created the 5 requested phase-aligned markdown documents with test cases in all 5:
     - `docs/01-architecture.md`
     - `docs/02-security-rules.md`
     - `docs/03-graphical-architecture.md` + 6 XML-validated SVG diagrams in `docs/images/`
     - `docs/04-anti-hallucination-instructions.md`
     - `docs/05-memory-update-recall.md`
  4. Verified all 6 SVG images parse as well-formed XML and all relative links resolve cleanly.
- **Git Push / Commit Status:** Left uncommitted locally (not pushed; awaiting user instruction).
- **Environment Observation:** Windows 11/10 host (`c:\CodeOrbit`); sandbox restricted network (clone succeeded outside sandbox) and local `python`/`node` access inside sandbox — verify `node`, `npm`, and Docker Desktop + WSL2 before executing Phase 0 commands.
- **Next Session Entry Point:** Confirm open decisions (ADR-002 TS vs JS, prod email provider, whether to commit `docs/`), then start **Phase 0**.

---

## 7. Mandatory End-of-Session Memory Updation Protocol

Before ending ANY future session, update **this file** using the exact 6-step protocol below:

1. **Refresh Snapshot (§1):** Update `Last Memory Updated`, `Last Committed HEAD`, `Active Phase / Module`, `Last Green Gate Tag`, and exact `Edge-Case Ledger` counts.
2. **Sync Disk Truth (§2):** Move newly created workspaces/files from "NOT Present Yet" into "Currently Present on Disk" — only after verifying them on disk.
3. **Update Phase Ledger (§5):** Mark finished modules `✅`, in-progress `🔄`, blocked `⏸️`; attach exact git tag and lessons learned.
4. **Sync `PROJECT_PLAN.md` (§20 & §21.4) + `docs/edge-cases.md`:** Keep all progress trackers identical with zero contradiction.
5. **Append Session Log Entry (§6):** Use the template below with real command/test outputs (zero guessed outcomes).
6. **Record Open Blockers (§4):** List every unresolved decision, failing test (with fix iteration count `X/3`), or environment quirk so the next session resumes cleanly with zero lost context.

### Copy-Paste Session Entry Template

```markdown
### Session #N — `YYYY-MM-DD`

- **Phase / Module:** Phase X — Module X.Y
- **Branch / Commit / Tag:** `feat/pX-<module>` · commit `<sha>` · tag `<tag or none>`
- **What Changed (Verified Files):**
  - `<path>` — <concise summary>
- **Commands & Test Results (Observed Output):**
  - `<command>` → `<pass/fail counts, exit code>`
- **Edge Cases Covered (`EC-XXX`):** `EC-___`, `EC-___`
- **ADRs / Decisions Logged:** `<ADR-XXX or None>`
- **Open Blockers / Fix Count:** `<None or X/3 iterations>`
- **Exact Next Step for Recall:** `<one clear starting action>`
```

---

## 8. Phase-by-Phase Memory Recall & Continuity Test Cases

These verification checks guarantee that session memory stays 100% synchronized with Git history, disk reality, `PROJECT_PLAN.md`, and passing phase gates across all 9 phases.

### Phase 0 — Baseline Memory & Sync Checks

| Test ID          | EC Ref | Layer | Target Test Name & Assertion                                                                                    | Expected Result                                                            |
| ---------------- | ------ | ----- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **TC-MEM-P0-01** | —      | Audit | `it('memory snapshot commit SHA and branch in 05-memory-update-recall.md match git rev-parse HEAD')`            | Zero drift between recorded HEAD and actual repo state                     |
| **TC-MEM-P0-02** | —      | Audit | `it('every file listed under Currently Present on Disk exists and no file under NOT Present Yet exists')`       | Prevents stale recall causing false assumptions                            |
| **TC-MEM-P0-03** | —      | Audit | `it('Phase 0 gate cannot close until docs/edge-cases.md is initialized and memory ledger marks Phase 0 green')` | Clean handoff into Phase 1 with verified clean-clone command output logged |

### Phase 1 — Foundation Handoff Recall (`p1-foundation`)

| Test ID          | EC Ref | Layer      | Target Test Name & Assertion                                                                                                                 | Expected Result                                       |
| ---------------- | ------ | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| **TC-MEM-P1-01** | —      | Gate Audit | `it('ADR-002 decision (TS vs JS) and email provider choice are recorded identically in PROJECT_PLAN §6/§20 and 05-memory-update-recall.md')` | Zero contradictory architecture decisions across docs |
| **TC-MEM-P1-02** | —      | Gate Audit | `it('git tag p1-foundation exists and matches recorded commit in Phase 1 recall ledger')`                                                    | Rollback point verified before starting Phase 2       |

### Phase 2 — Core IDE Handoff Recall (`p2-core-ide`)

| Test ID          | EC Ref         | Layer      | Target Test Name & Assertion                                                                                      | Expected Result                                                          |
| ---------------- | -------------- | ---------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **TC-MEM-P2-01** | `EC-001`–`009` | Gate Audit | `it('Phase 2 recall ledger links exact test files for pathSafe fuzz, 409 conflict, quota race, and offline E2E')` | `PROJECT_PLAN.md` §21.4 row counts equal `docs/edge-cases.md` row counts |
| **TC-MEM-P2-02** | —              | Gate Audit | `it('git tag p2-core-ide exists and rollback instructions reference FileRevisions recovery')`                     | Instant rollback verified before starting Phase 3                        |

### Phase 3 — Execution Sandbox Handoff Recall (`p3-execution`)

| Test ID          | EC Ref         | Layer      | Target Test Name & Assertion                                                                                              | Expected Result                                                     |
| ---------------- | -------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **TC-MEM-P3-01** | `EC-010`–`018` | Gate Audit | `it('Phase 3 session log records actual verified language runtime versions, abuse suite pass output, and docker ps = 0')` | Prevents claiming unverified runtimes or untested sandbox isolation |
| **TC-MEM-P3-02** | —              | Gate Audit | `it('git tag p3-execution exists and FEATURE_EXECUTION kill-switch rollback is verified')`                                | Safe rollback target before Phase 4                                 |

### Phase 4 — DSA Practice Handoff Recall (`p4-dsa`)

| Test ID          | EC Ref   | Layer      | Target Test Name & Assertion                                                                                           | Expected Result                                      |
| ---------------- | -------- | ---------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| **TC-MEM-P4-01** | `EC-036` | Gate Audit | `it('Phase 4 session log records seeded problem count (>=30), license check pass, and hidden test leakage test pass')` | Full provenance of original DSA problem set recorded |
| **TC-MEM-P4-02** | —        | Gate Audit | `it('git tag p4-dsa exists and MVP remaining item (Module 5.1 GitHub) is clearly queued as next step')`                | Accurate scope-tier continuity                       |

### Phase 5 — DevTools & Workspace Sync Handoff Recall (`p5-devtools`)

| Test ID          | EC Ref             | Layer      | Target Test Name & Assertion                                                                                                                      | Expected Result                                                      |
| ---------------- | ------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| **TC-MEM-P5-01** | `EC-032`, `EC-047` | Gate Audit | `it('Phase 5 session log records Workspace Sync test results, secret scanner pass, PREVIEW_ORIGIN isolation test, and MVP milestone completion')` | Clear record of ADR-006 sync semantics for reuse in Phase 7 Terminal |
| **TC-MEM-P5-02** | —                  | Gate Audit | `it('git tag p5-devtools exists and FEATURE_GITHUB_PUSH / FEATURE_PREVIEW flags are documented')`                                                 | Rollback switches verified                                           |

### Phase 6 — Goals & AI Handoff Recall (`p6-goals-ai`)

| Test ID          | EC Ref             | Layer      | Target Test Name & Assertion                                                                                                    | Expected Result                                    |
| ---------------- | ------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **TC-MEM-P6-01** | `EC-036`, `EC-041` | Gate Audit | `it('Phase 6 session log records DST fixture pass, AI hidden-test leakage test pass, and full E2E pass with FEATURE_AI=false')` | Proves both real analytics and safe AI degradation |
| **TC-MEM-P6-02** | —                  | Gate Audit | `it('git tag p6-goals-ai exists and updated dashboard widget bindings are logged in disk inventory')`                           | Accurate transition into Phase 7                   |

### Phase 7 — Terminal & Extensions Handoff Recall (`p7-terminal-ext`)

| Test ID          | EC Ref                   | Layer      | Target Test Name & Assertion                                                                                                        | Expected Result                                         |
| ---------------- | ------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| **TC-MEM-P7-01** | `EC-027`–`028`, `EC-038` | Gate Audit | `it('Phase 7 session log records terminal abuse suite reuse, 1-container/3-shell cap test, and malicious manifest corpus results')` | Verifies v1.1 differentiators didn't regress Phases 1–6 |
| **TC-MEM-P7-02** | —                        | Gate Audit | `it('git tag p7-terminal-ext exists and FEATURE_TERMINAL / FEATURE_EXTENSIONS flags are recorded')`                                 | Safe rollback anchor before Phase 8 hardening           |

### Phase 8 — Release Sign-Off & Final Memory Freeze (`v1.0.0`)

| Test ID          | EC Ref                       | Layer         | Target Test Name & Assertion                                                                                                                         | Expected Result                               |
| ---------------- | ---------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **TC-MEM-P8-01** | `EC-024`, `EC-025`, `EC-151` | Release Audit | `it('final v1.0.0 memory note records all 160 EC-XXX statuses summing to 160, restore:test output, k6 load report, and npm audit / gitleaks green')` | Complete, truthful, auditable release dossier |
| **TC-MEM-P8-02** | —                            | Release Audit | `it('git tag v1.0.0 exists, PROJECT_PLAN §20 and 05-memory-update-recall.md show 100% matching module status, and v2 backlog is cleanly separated')` | Clean post-v1.0 handoff with zero stale state |
