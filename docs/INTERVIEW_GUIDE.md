# CodeArena IDE — Node.js Backend & System Design Interview Guide

> **How to use this sheet:** Review this 15 minutes before your Node.js / Backend / Full-Stack interview. Every answer below maps directly to **real code, real tests, and real production debugging** inside `c:\CodeOrbit`.

---

## 1. The 60-Second Elevator Pitch

> _"I built **CodeArena IDE**, a production cloud IDE and DSA coding platform using **Node.js 24, Express 4, TypeScript, MongoDB Atlas, Redis, Socket.IO, React 19, and Firecracker Linux microVMs** — deployed live across Vercel and Railway._
>
> _Instead of building a basic CRUD app, I focused on real backend engineering challenges: **rotating HttpOnly refresh tokens with reuse-attack family revocation**, **optimistic file concurrency with 3-way conflict merge**, **atomic MongoDB storage quotas**, **idempotent sandboxed code execution across 5 languages**, **authenticated Socket.IO streams**, **AES-256-GCM encryption for user keys**, and **36 automated integration & security test suites (115 tests)**."_

- **Live App:** `https://codeorbit-ide.vercel.app`
- **Live Backend Health:** `https://codeorbit-api-production.up.railway.app/api/v1/readyz`
- **Quick Code Map:** [`docs/CODEBASE_MAP.md`](./CODEBASE_MAP.md)

---

## 2. Architecture Walkthrough (Draw This on a Whiteboard)

```mermaid
flowchart LR
  BROWSER["React 19 + Monaco SPA\n(Vercel CDN)"] -->|Same-Origin /api/*| PROXY["Vercel Proxy\nSameSite=Lax Cookies"]
  PROXY --> API["Node.js 24 + Express 4 + Socket.IO\nModular Monolith (Railway)\n17 Domain Modules"]
  API --> MONGO["MongoDB Atlas\nUsers · Projects · Files\nRevisions · Submissions · AuditLogs"]
  API --> REDIS["Railway Redis\nRate Limits · Concurrency Locks\nGrace Windows · Pub/Sub"]
  API --> VM["Vercel Firecracker microVMs\nUbuntu 26.04 Isolated Execution\nNode · Python · Java · C++ · Live Ports"]
  API --> EXT["External Services\nBrevo HTTPS Email · GitHub OAuth\nGemini + Groq Dual AI"]
  SHARED["@codeorbit/shared\nZod Schemas · 34 Error Codes\nSecret Scanner · Path Safety"] -. shared contract .-> BROWSER
  SHARED -. shared contract .-> API
```

### Why This Architecture?

- **Modular Monolith (`server/src/modules/*`)** instead of 15 premature microservices: every module follows strict layered boundaries (`routes -> controller -> service -> repository -> model`) and exports only its public surface via `index.ts`. Zero network serialization overhead, simple transactions, easy to split later.
- **Process-Isolated Untrusted Compute (`ADR-004`):** The API server (`server/`) **never** runs `eval()`, never spawns user commands on the host OS, and **never** imports `dockerode` or mounts `docker.sock`. Untrusted code runs exclusively inside hardware-isolated **Firecracker microVMs** in production (or the isolated `runner/` + `terminal-service/` Docker microservices locally).

---

## 3. Top Node.js Interview Questions & Your Exact Answers

### Q1. How did you design Authentication & Session Security?

- **Files:** `server/src/modules/auth/{service,controller,repository,model}.ts`, `server/src/core/security/{tokens,password,csrf}.ts`
- **How it works:**
  1. Short-lived JWT access tokens + rotating opaque/signed refresh tokens stored exclusively in **`HttpOnly`, `Secure`, `SameSite=Lax` cookies** (never `localStorage`, preventing XSS token theft).
  2. **Refresh Token Rotation + Reuse Detection (`EC-021`):** Every refresh rotates the token inside a `sessionFamily`. If an already-used token is replayed (stolen cookie), the backend revokes the **entire session family**, clears cookies, and writes a security entry to append-only `AuditLogs`.
  3. **Multi-Tab Grace Window (`EC-022`):** If two browser tabs refresh concurrently within a short grace window, the backend coalesces them safely instead of falsely triggering token-theft logout.
  4. **CSRF Protection:** Double-submit CSRF cookie + `X-CSRF-Token` header verified on every state-changing route (`POST`/`PATCH`/`PUT`/`DELETE`).
  5. **Brute-Force & Account Safety:** Per-`(IP + email)` rate limiting via Redis (`429 RATE_LIMITED` + `Retry-After`), disposable email blocking, single-use email verification & password reset tokens, and instant mid-session blocking when an account is suspended (`403 ACCOUNT_SUSPENDED`).

---

### Q2. How do you handle Concurrency & Race Conditions in Node.js + MongoDB?

- **Files:** `server/src/modules/files/service.ts`, `server/src/core/quota/storageQuota.ts`, `server/src/modules/executions/service.ts`
- **3 Real Concurrency Controls You Built:**
  1. **Optimistic Concurrency Control (`EC-003`):** Every file carries a monotonic `version`. `PATCH /files/:id` requires `baseVersion` and updates conditionally (`{ _id, version: baseVersion }`). Stale writes return **`409 VERSION_CONFLICT`** with `serverFile`, opening a side-by-side **Monaco Diff** modal (`Keep Mine` vs `Take Server Copy`).
  2. **Atomic Quota Reservation (`EC-007`):** Parallel file uploads cannot overshoot a user's 25 MB quota because quota checks use atomic MongoDB conditional increments (`$inc` guarded by `$lte` cap), rejecting concurrent overflow with `413 QUOTA_EXCEEDED`.
  3. **Idempotency Keys (`EC-014`):** Execution and DSA submission endpoints accept `Idempotency-Key` headers so double-clicks or network retries never trigger duplicate sandbox runs or duplicate submissions.

---

### Q3. Why do you use Redis alongside MongoDB?

- **Files:** `server/src/core/redis/client.ts`, `server/src/core/security/rateLimit.ts`, `server/src/modules/executions/executionGuard.ts`
- **Answer:** MongoDB is the durable source of truth (projects, files, revisions, submissions, audit logs). Redis handles **sub-millisecond ephemeral coordination**:
  - Distributed **rate limiting** (`IP + email` login throttling, API abuse caps).
  - **Execution concurrency locks** (`1` active run per user at a time) + daily quota counters.
  - **Fail-closed guard design (`EC-019`):** If Redis is unreachable, execution locks fail closed (`503`) rather than allowing unlimited concurrent sandbox abuse.

---

### Q4. How do you safely execute untrusted user code in Node.js?

- **Files:** `server/src/modules/executions/{service,vercelSandboxClient,runnerClient}.ts`, `runner/src/sandbox/dockerFlags.ts`
- **Answer:**
  - **Never** run user code inside the Node.js API process (`vm`, `eval`, or `child_process` on the host are trivially escapable).
  - **Production (Firecracker microVMs):** Each execution/terminal runs inside an isolated **Ubuntu 26.04 Firecracker microVM** via `@vercel/sandbox` with a dedicated guest Linux kernel, pre-baked snapshot (`Node 24, Python 3.14, Java 21, GCC 15`), strict wall-clock timeouts, and output size caps (`64 KB`).
  - **Local Docker Runner (`runner/`):** Enforces `--network none`, `--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges`, `--pids-limit`, `--memory`, `--cpus`, non-root user, watchdog kill, and orphan container reaping — and explicitly documents `ADR-008` (Docker shares the host kernel, so multi-tenant production uses Firecracker/gVisor).

---

### Q5. How does your DSA Online Judge prevent cheating or server crashes?

- **Files:** `server/src/modules/practice/{judge,service}.ts`, `shared/src/utils/judge.ts`
- **Answer:**
  - **Hidden Test Isolation (`TC-SEC-P4-01`):** Hidden test cases are stored in MongoDB and **strictly stripped** from every problem/submission DTO so users can never inspect hidden inputs/outputs via DevTools.
  - **8 Canonical Verdicts:** `ACCEPTED`, `WRONG_ANSWER`, `TIME_LIMIT`, `MEMORY_LIMIT`, `RUNTIME_ERROR`, `COMPILATION_ERROR`, `OUTPUT_LIMIT`, `INTERNAL_ERROR`.
  - **Input/Output Hardening:** Stdin is streamed safely (zero shell interpolation — safe against `; rm -rf /` metacharacters), stdout capped at `64 KB`, empty stdin sends immediate EOF, and custom float/whitespace checkers run cleanly.

---

### Q6. How do you protect secrets, user API keys, and GitHub tokens?

- **Files:** `server/src/core/security/crypto.ts`, `shared/src/utils/secretScanner.ts`, `server/src/config/logger.ts`
- **Answer:**
  - **Encryption at Rest:** User-supplied AI API keys and GitHub OAuth access tokens are encrypted with **AES-256-GCM** (random IV + auth tag) supporting zero-downtime key rotation (`ENCRYPTION_KEY_CURRENT` / `ENCRYPTION_KEY_PREVIOUS`), and never returned in plaintext API responses.
  - **Pre-Push & Pre-AI Secret Redaction:** `scanFilesForSecrets()` combines regex signatures (AWS, GitHub, JWT, PEM private keys, live provider keys, DB URIs with passwords) **plus Shannon entropy scoring (`>= 3.3`)** to catch unknown high-entropy secrets before pushing to GitHub or sending context to Gemini/Groq.
  - **Log Redaction:** Pino structured logger automatically redacts `authorization`, `cookie`, `password`, `apiKey`, `BREVO_API_KEY`, `REDIS_URL`, and `MONGODB_URI`.

---

### Q7. How do you handle Validation, Error Handling & Type Safety across Frontend and Backend?

- **Files:** `shared/src/schemas/*`, `server/src/core/errors/AppError.ts`, `server/src/core/http/errorHandler.ts`
- **Answer:**
  - **Single Source of Truth (`@codeorbit/shared`):** Every API request body, query param, and response contract is defined once with **Zod** and shared across `client/` and `server/`.
  - **Uniform Response Envelope & 34 Canonical Error Codes:** Every response returns `{ success, data, error, requestId }` with a matching `X-Request-Id` header for tracing. Stack traces and raw MongoDB errors are never leaked to clients.
  - **Boot-Time Fail-Fast Config (`server/src/config/env.ts`):** Missing/weak secrets or invalid URLs crash startup immediately with exit code `1` instead of failing silently in production.

---

### Q8. How did you handle Real-Time Updates with Socket.IO?

- **Files:** `server/src/server.ts`, `server/src/modules/executions/index.ts`, `client/src/services/socketClient.ts`
- **Answer:**
  - Socket.IO namespaces (`/executions`, `/terminal`) authenticate via the same `HttpOnly` JWT cookie during the handshake — unauthenticated sockets are rejected before connecting.
  - Users can only join rooms matching jobs they own (`TC-SEC-P3-06` prevents cross-user IDOR eavesdropping).
  - On admin account suspension, the server immediately revokes sessions **and force-disconnects live Socket.IO connections** (`EC-024`).

---

### Q9. How did you prevent common OWASP Node.js vulnerabilities?

- **NoSQL Injection:** `server/src/core/security/sanitize.ts` strips `$` / `.` Mongo operator keys from incoming payloads + strict Zod schemas reject unexpected shapes.
- **Path Traversal & Zip-Slip:** `shared/src/utils/pathSafe.ts` normalizes POSIX paths and rejects `..`, NUL bytes, Windows drive letters, and case-insensitive collisions; `zipSafety.ts` blocks zip bombs and traversal entries.
- **ReDoS (Regex Denial of Service):** Project file search validates and bounds regex execution so catastrophic backtracking cannot block Node's single-threaded Event Loop.
- **XSS / Clickjacking / MIME Sniffing:** Helmet security headers, isolated `sandbox="allow-scripts"` preview iframe (strictly **without** `allow-same-origin` so preview scripts cannot steal IDE cookies), and zero executable JS in v1 declarative extensions (`ADR-007`).

---

## 4. Three Real Production Debugging Stories (Interview Gold!)

> Interviewers remember **real problems you diagnosed and fixed in production** far more than textbook answers. Keep these 3 crisp stories ready:

### Story 1: Outbound Verification Emails Failing on Railway (`Connection Timeout`)

- **Problem:** Gmail SMTP worked locally, but failed in production on Railway with connection timeouts.
- **Root Cause:** Railway blocks outbound SMTP TCP ports (`25`, `465`, `587`, `2525`) on Free/Hobby tiers to prevent spam abuse.
- **Fix:** Designed a pluggable `Mailer` abstraction (`server/src/core/mail/mailer.ts`) supporting **Brevo / Resend HTTPS REST APIs over port `443`** with automatic fallback to SMTP for local dev/Mailpit, added env validation + Pino redaction + unit tests, and verified real `delivered` webhook/event logs.

### Story 2: Login Looping Back to `/login` in Chrome Incognito

- **Problem:** Users verified their email and signed in on `codeorbit-ide.vercel.app`, MongoDB showed `emailVerified: true`, yet Chrome Incognito bounced right back to `/login`.
- **Root Cause (2-part):**
  1. Calling `railway.app` directly from `vercel.app` made auth cookies **third-party cross-site cookies**, which Chrome Incognito blocks by default (`me: 401`, `refresh: 403`).
  2. A React Query cache race: `LoginPage` navigated to `/dashboard` before `['auth', 'me']` finished refetching.
- **Fix:** Added a **same-origin `/api/:path*` proxy rewrite** in `vercel.json`, updated the backend cookie helper to issue first-party `SameSite=Lax` cookies when `x-vercel-id` is present, and hydrated `AUTH_QUERY_KEY` synchronously inside `loginMutation.onSuccess`. Verified `200 OK` across login, `/me`, `/projects`, and `/refresh` in Incognito.

### Story 3: Making Multi-Framework Dev Servers Work Reliably Inside Stateless Cloud VMs

- **Problem:** Running `cd subfolder` didn't persist across separate exec calls, `pip install` failed on Ubuntu 26.04 (`PEP 668 externally-managed-environment`), and opening Live Preview immediately hit `502 SANDBOX_NOT_LISTENING`.
- **Fix:** Wrapped VM shell commands in `{ cmd } < /dev/null` with cwd capture, injected `PIP_BREAK_SYSTEM_PACKAGES=1`, added a `POST /terminal/sessions/:id/start-dev` auto-bootstrap endpoint with live port probing (`GET /ports`), and pushed Monaco file saves directly into the running VM for live Vite HMR.

---

## 5. 3-Minute Live Demo Script for Your Interview

1. **Open `https://codeorbit-ide.vercel.app`** — Click through the interactive 3-tab Hero workbench (`App.jsx` live HMR counter, `server.ts`, `twoSum.py`) and switch themes (**Cyber Volt** / **Tokyo Brutal** / **Matrix Terminal**).
2. **Sign In & Dashboard** — Point out same-origin `HttpOnly` cookies in Network tab (`SameSite=Lax`), real storage quota bar, and 17 framework templates.
3. **Launch a React Vite or FastAPI Sandbox** — Open the IDE, show File Tree + Monaco + live **Firecracker Terminal** (`node -v`, `npm install`), click **Preview → Install & Start Dev Server**, edit code in Monaco, and watch **HMR update live**.
4. **Show Dual AI + GitHub Secret Scan** — Open AI panel (Gemini / Groq toggle), mention automatic secret redaction, and show **GitHub → Scan Secrets**.
5. **Show DSA Arena + Terminal Tests** — Open a problem in `/practice`, show hidden test isolation + Study Docs tab, and mention `36/36` automated test suites (`115/115` tests) running via Husky pre-push.
