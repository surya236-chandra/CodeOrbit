# CodeArena IDE — Complete Node.js Backend Interview Masterbook (Basic → Advanced)

> **Who this guide is for:** You — preparing to explain **CodeArena IDE** in a Node.js / Backend / Full-Stack engineering interview, from the very basics (_"What is Node.js?"_, _"What is ACID?"_, _"Which file does what?"_) all the way up to senior architecture, error handling, database concurrency, security, and production debugging.
>
> **Every single file path, library, error code, and security mechanism below is 100% verified against this repository (`c:\CodeOrbit`).**

- **Live Production App:** `https://codeorbit-ide.vercel.app`
- **Live Backend Health Check:** `https://codeorbit-api-production.up.railway.app/api/v1/readyz`
- **GitHub Repository:** `https://github.com/surya236-chandra/CodeOrbit`
- **Core Stack:** Node.js 24 · TypeScript (Strict ESM) · Express 4 · MongoDB Atlas (Mongoose 9) · Redis (`ioredis`) · Socket.IO 4 · Zod 4 · Vercel Firecracker microVMs · React 19 + Monaco Editor

---

## Table of Contents

- [0. The 60-Second Elevator Pitch (Memorize This First)](#0-the-60-second-elevator-pitch-memorize-this-first)
- [Level 1 — Very Basic Node.js & Backend Foundations](#level-1--very-basic-nodejs--backend-foundations)
- [Level 2 — How I Built CodeArena: Folder Map, File-by-File Flow & Why I Used Each Library](#level-2--how-i-built-codearena-folder-map-file-by-file-flow--why-i-used-each-library)
- [Level 3 — Complete Error Handling Architecture (End-to-End)](#level-3--complete-error-handling-architecture-end-to-end)
- [Level 4 — ACID, Database Engineering, Indexing & Concurrency](#level-4--acid-database-engineering-indexing--concurrency)
- [Level 5 — High-Level / Senior Node.js Backend, Security & Production War Stories](#level-5--high-level--senior-nodejs-backend-security--production-war-stories)
- [Level 6 — Complete Tech Terms Glossary (45+ Must-Know Backend Terms)](#level-6--complete-tech-terms-glossary-45-must-know-backend-terms)
- [Level 7 — 3-Minute Live Demo Script & Rapid-Fire Questions](#level-7--3-minute-live-demo-script--rapid-fire-questions)

---

## 0. The 60-Second Elevator Pitch (Memorize This First)

> _"I built **CodeArena**, a production-deployed cloud IDE and DSA practice platform built with a **Node.js, TypeScript, Express, MongoDB Atlas, Redis, and Socket.IO** backend and a **React + Monaco Editor** frontend._
>
> _Users sign up with verified email, create multi-file projects from 17 starter templates, edit code with optimistic concurrency conflict resolution, run code and full web servers inside isolated **Linux Firecracker microVMs**, sync repos with **GitHub OAuth**, chat with a **dual-provider AI assistant (Gemini + Groq)**, and solve DSA problems with an automated test-case judge._
>
> _On the backend, I focused on real production engineering: strict layered architecture (`routes → controller → service → repository → model`) with dependency injection, a centralized error-handling pipeline with 34 typed error codes, atomic MongoDB quota updates, rotating `HttpOnly` refresh tokens with reuse-theft detection, fail-closed Redis rate limiting, AES-256-GCM encryption for user tokens, Slowloris-hardened graceful shutdown, and **36 automated test suites (115 tests)** enforcing security and edge cases."_

### High-Level Architecture Diagram

```mermaid
flowchart LR
  USER["Browser (React 19 + Monaco)\nhttps://codeorbit-ide.vercel.app"]
    -->|"Same-Origin /api/* Proxy\n(vercel.json rewrite)"| API["Node.js 24 + Express 4 + Socket.IO\nRailway Production API"]

  API -->|"Mongoose ODM\nAtomic Updates & Indexes"| MONGO[("MongoDB Atlas\nUsers, Projects, Files,\nSessions, Jobs, AuditLogs")]
  API -->|"ioredis\nRate Limits, Guards, Pub/Sub"| REDIS[("Railway Redis 8.2\nIn-Memory Store")]
  API -->|"@vercel/sandbox SDK"| VM["Firecracker Linux microVM\nNode 24 · Python 3.14 · Java 21 · C++"]
  API -->|"HTTPS Port 443"| BREVO["Brevo Email API\nVerify & Reset Emails"]
  API -->|"AES-256-GCM OAuth"| GITHUB["GitHub REST API\nImport & Push"]
  API -->|"Prompt-Hardened Gateway"| AI["Gemini + Groq APIs\nDual AI Assistant"]
```

---

## Level 1 — Very Basic Node.js & Backend Foundations

_Interviewers almost always start with basic questions to check if you actually understand the fundamentals before going deep into your project._

### Q1.1: What is Node.js, and how does it handle thousands of requests with only one JavaScript thread?

**Simple Answer:**
Node.js is a **JavaScript runtime built on Chrome's V8 engine** that lets you run JavaScript on a server instead of a browser.

Even though your JavaScript code runs on a **single main thread**, Node.js uses an underlying C library called **`libuv`** and an **Event Loop** to perform **Non-Blocking Asynchronous I/O**.

**Real-Life Analogy (Restaurant Waiter):**

- **Blocking (Multi-thread) Server:** A waiter takes Table 1's order, walks into the kitchen, and _stands still staring at the stove_ until the food cooks. Meanwhile Tables 2, 3, and 4 wait.
- **Non-Blocking (Node.js Event Loop):** One fast waiter takes Table 1's order, drops the ticket in the kitchen (MongoDB / Redis / Firecracker API), and _immediately_ serves Table 2, 3, and 4. When the kitchen rings the bell (Promise resolves / callback arrives), the Event Loop picks up the food and delivers it to Table 1.

**How this helps in CodeArena:**
When a user runs code inside a Firecracker VM or queries MongoDB Atlas, the network wait takes 50ms–3000ms. Because Node.js is non-blocking, the single server thread stays completely free to serve hundreds of other users' file saves, auth checks, and WebSocket events at the same time.

> **Important interview caveat:** Because JS is single-threaded, you must NEVER run heavy CPU loops (like huge synchronous regexes or compiling user code) directly inside the Node.js process — that blocks the Event Loop for everyone! That's why in CodeArena:
>
> 1. User code runs inside **isolated external Firecracker microVMs**, never in our Node process.
> 2. Regex search validates patterns with `isSafeRegexPattern()` (`shared/src/utils/`) to prevent ReDoS event-loop freezes.

---

### Q1.2: What is `async/await`, and when do you use `Promise.all`?

**Simple Answer:**

- **`Promise`**: An object representing a future result (pending → fulfilled or rejected).
- **`async/await`**: Cleaner syntax built on top of Promises so asynchronous code reads top-to-bottom like normal code without "callback hell".
- **`Promise.all([...])`**: Runs multiple independent async operations **in parallel** instead of waiting one-by-one sequentially.

**Real CodeArena Example (`server/src/middleware/auth.ts`):**
Every protected API request checks TWO things in MongoDB after verifying the JWT:

1. Is the user's account still `'active'` (not suspended/deleted)?
2. Is this login session still active (not logged out/revoked)?

Instead of waiting for query 1 then query 2 (2x latency), we run them together:

```ts
const [userStatus, sessionActive] = await Promise.all([
  statusChecker.getUserStatus(payload.sub),
  statusChecker.isSessionActive(payload.sid)
]);
```

And during server shutdown (`server/src/server.ts`), we use **`Promise.allSettled([...])`** so that even if closing MongoDB throws an error, Redis still gets closed cleanly!

---

### Q1.3: What is Express.js and what is Middleware? Why does middleware order matter?

**Simple Answer:**
**Express** is a minimal, unopinionated HTTP web framework for Node.js that handles routing, request/response parsing, and middleware pipelines.

**Middleware** is simply a function `(req, res, next)` that runs **between** receiving an HTTP request and sending the HTTP response. Each middleware can:

1. Inspect or modify `req` / `res` (e.g., parse JSON, attach `req.requestId` or `req.auth`).
2. Stop the request early and send a response (e.g., reject unauthenticated user with `401`).
3. Call `next()` to pass control to the next middleware, or `next(err)` to jump straight to the error handler.

**Exact Middleware Order in CodeArena (`server/src/app.ts`) — AND WHY THIS ORDER MATTERS:**

| Order | Middleware in `server/src/app.ts`                           | Why It MUST Be in This Exact Position                                                                                                                                                                                           |
| ----- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `app.disable('x-powered-by')` & `app.set('trust proxy', 1)` | Hides Express version header; tells Express to trust Railway's reverse proxy so `req.ip` is the real user IP (not Railway's load balancer IP) and `Secure` cookies work over HTTPS.                                             |
| 2     | `requestIdMiddleware`                                       | Runs FIRST so **every** subsequent log, error, or response (even 400/404/413/500) gets a unique `X-Request-Id` for tracing.                                                                                                     |
| 3     | `createHelmetMiddleware()`                                  | Sets security HTTP headers (CSP, `X-Content-Type-Options`, `frame-ancestors: none`, CORP) on every response.                                                                                                                    |
| 4     | `createCorsMiddleware([env.CLIENT_ORIGIN])`                 | Handles browser `OPTIONS` preflight checks and enforces strict origin allow-listing before body parsing.                                                                                                                        |
| 5     | `cookieParser()`                                            | Parses incoming `Cookie` headers into `req.cookies` so auth & CSRF middleware can read them.                                                                                                                                    |
| 6     | `express.json({ limit: '384kb' })`                          | Parses JSON body while rejecting giant payload DoS attacks (`>384kb` → `413 FILE_TOO_LARGE`).                                                                                                                                   |
| 7     | `noSqlSanitizeMiddleware`                                   | Runs **immediately after** `express.json()` so it can inspect the parsed `req.body`, `req.query`, and `req.params` and block `$gt`, `$ne`, `.` dotted keys, and `__proto__` prototype pollution BEFORE any route sees the data. |
| 8     | `app.use('/api/v1', v1.router)`                             | Mounts all versioned business routes (which add per-route rate limiting, CSRF, JWT auth, RBAC, and Zod validation).                                                                                                             |
| 9     | `notFoundHandler`                                           | Runs ONLY if no route matched → forwards `404 NOT_FOUND`.                                                                                                                                                                       |
| 10    | `createErrorHandler(logger)`                                | **MUST BE LAST** with 4 parameters `(err, req, res, next)` — Express recognizes 4-argument functions as error handlers!                                                                                                         |

---

### Q1.4: What is a REST API? Which HTTP methods & status codes did you use in CodeArena?

**Simple Answer:**
**REST (Representational State Transfer)** is a standard design style for HTTP APIs where URLs represent **resources** (like `/api/v1/projects`, `/api/v1/projects/:id/files`) and HTTP methods represent **actions** on those resources.

**HTTP Methods Used in CodeArena:**

| Method   | Purpose                           | Safe / Idempotent?                             | CodeArena Example                                    |
| -------- | --------------------------------- | ---------------------------------------------- | ---------------------------------------------------- |
| `GET`    | Read data (never modifies DB)     | Safe & Idempotent                              | `GET /api/v1/projects`, `GET /api/v1/readyz`         |
| `POST`   | Create resource or trigger action | Not idempotent (unless `Idempotency-Key` used) | `POST /api/v1/auth/login`, `POST /api/v1/executions` |
| `PUT`    | Replace entire resource           | Idempotent                                     | `PUT /api/v1/users/me/settings`                      |
| `PATCH`  | Partially update resource         | Depends (ours checks `baseVersion`)            | `PATCH /api/v1/projects/:id/files/:fileId`           |
| `DELETE` | Soft-delete or remove resource    | Idempotent                                     | `DELETE /api/v1/projects/:id`                        |

**HTTP Status Codes Used in CodeArena:**

| Code                        | Meaning                                             | Exact CodeArena Trigger                                                                                               |
| --------------------------- | --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `200 OK`                    | Request succeeded                                   | Login, get projects, save file, health check                                                                          |
| `201 Created`               | New resource created                                | Create project, create file, register account                                                                         |
| `400 Bad Request`           | Client sent invalid input or broken JSON            | Zod validation failure, invalid file path (`../etc/passwd`), malformed JSON                                           |
| `401 Unauthorized`          | Not logged in / token expired / invalid credentials | Missing or expired JWT, wrong password, revoked session                                                               |
| `403 Forbidden`             | Logged in, but NOT allowed                          | Missing/invalid CSRF token, normal user trying `/api/v1/admin/*`, suspended account, accessing another user's project |
| `404 Not Found`             | Resource or route doesn't exist                     | Unknown URL, deleted project/file ID                                                                                  |
| `409 Conflict`              | State conflict on server                            | File already exists (`FILE_EXISTS`), duplicate Mongo key (`E11000`), concurrent edit mismatch (`VERSION_CONFLICT`)    |
| `413 Payload Too Large`     | Request body exceeded limit                         | JSON body `> 384kb` or file `> 256kb` (`FILE_TOO_LARGE`)                                                              |
| `429 Too Many Requests`     | Rate limit exceeded                                 | Too many login attempts or code executions (`RATE_LIMITED` + `Retry-After` header)                                    |
| `500 Internal Server Error` | Unexpected server bug                               | Unhandled exception (logged with `pino`, returns generic message + `requestId`)                                       |
| `503 Service Unavailable`   | Dependency down                                     | Redis unavailable (fail-closed rate limiter), MongoDB down on `/readyz`                                               |

---

### Q1.5: How do you manage Environment Variables (`.env`) safely?

**Simple Answer:**
Never hardcode passwords, API keys, or database URLs in source code. Store them in `.env` locally (which is listed in `.gitignore` so it is NEVER committed to GitHub) and in cloud dashboards (Railway Variables / Vercel Env Vars) in production.

**What makes CodeArena production-grade (`server/src/config/env.ts`):**
Instead of letting the app crash 3 hours later because someone forgot `JWT_ACCESS_SECRET`, CodeArena validates **every single environment variable at startup** using **Zod (`envSchema`)** inside `loadEnvOrExit()`:

- Enforces minimum secret lengths (`JWT_ACCESS_SECRET >= 32 chars`, `CSRF_SECRET >= 32 chars`, `ENCRYPTION_KEY_CURRENT` must be an exact 64-character hex string = 32 bytes for AES-256).
- Coerces strings like `'4000'` or `'true'` safely into numbers/booleans.
- Runs a `.superRefine()` cross-field security rule: if `FEATURE_PREVIEW=true`, it **refuses to boot** if `PREVIEW_ORIGIN === CLIENT_ORIGIN` (prevents untrusted HTML preview iframes from running on the same origin and stealing cookies!).
- **Fail-Fast Principle:** If any config is invalid, the server logs the exact missing field and exits immediately (`process.exit(1)`) instead of starting in a broken/insecure state.

---

### Q1.6: Why TypeScript instead of plain JavaScript? And why do `.ts` files import `.js` (`import { app } from './app.js'`)?

**Why TypeScript:**

1. **Catch bugs at compile time, not in production:** Typos in property names, missing `null` checks, or wrong DB types fail `tsc --noEmit` before code is ever pushed.
2. **End-to-End Shared Contract (`@codeorbit/shared`):** Our Zod validation schemas, error codes, and DTO types live in `shared/`. Both the React frontend and Node.js backend import the exact same TypeScript types — if we rename a field in the API, TypeScript immediately flags every frontend and backend file that needs updating.
3. **Self-documenting code & safer refactoring:** Every service interface (`Mailer`, `RateLimitStore`, `RunnerClient`) is explicitly typed, making Dependency Injection clean and effortless.

**Why `.js` extensions inside `.ts` files (Bonus Trick Question!):**
In `server/package.json`, `"type": "module"` enables native **ECMAScript Modules (ESM)**, and `tsconfig.json` uses `"moduleResolution": "NodeNext"`. TypeScript does **not** rewrite import specifiers when compiling `.ts → .js`. Because Node.js ESM strictly requires explicit file extensions at runtime, writing `import { AppError } from './AppError.js'` tells TypeScript to check `AppError.ts` during development AND guarantees the compiled `dist/AppError.js` runs cleanly in Node.js 24 without a bundler!

---

### Q1.7: What is a Monorepo and how did you structure the workspace?

CodeArena is an **npm workspaces monorepo** (configured in root `package.json`) containing 5 packages:

| Workspace           | Package Name                  | Responsibility                                                                                                                  |
| ------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `client/`           | `@codeorbit/client`           | React 19 + Vite 7 + TypeScript + Tailwind v4 + Monaco Editor SPA (deployed on Vercel)                                           |
| `server/`           | `@codeorbit/server`           | Node.js 24 + Express 4 + Mongoose 9 + Socket.IO + Redis API (deployed on Railway)                                               |
| `shared/`           | `@codeorbit/shared`           | Single source of truth for Zod schemas, TypeScript DTOs, 34 error codes, `pathSafe`, `secretScanner`, `aiSafety`, judge helpers |
| `runner/`           | `@codeorbit/runner`           | Optional local Docker execution runner (cloud production uses Vercel Firecracker microVMs)                                      |
| `terminal-service/` | `@codeorbit/terminal-service` | Optional local Docker PTY terminal service (cloud uses Vercel Firecracker microVMs)                                             |

**Why a monorepo?** One `git push`, shared lint/Prettier/Vitest tooling, and zero drift between frontend request shapes and backend validation schemas.

---

## Level 2 — How I Built CodeArena: Folder Map, File-by-File Flow & Why I Used Each Library

_This answers the most common project deep-dive questions: **"Walk me through your folder structure"**, **"Trace one full API request through your files"**, and **"Why did you choose library X?"**_

### Q2.1: How is the backend (`server/src/`) organized? Which file does what?

```text
server/src/
├── server.ts            # ENTRY POINT: loads .env, validates env via Zod, connects MongoDB + Redis,
│                        # creates Slowloris-safe HTTP server, attaches Socket.IO, starts 60s reaper,
│                        # subscribes to Redis force-disconnect Pub/Sub, handles SIGTERM/SIGINT shutdown.
├── app.ts               # EXPRESS FACTORY (`createAppWithServices`): attaches global middleware
│                        # (RequestId → Helmet → CORS → Cookies → JSON 384kb → NoSQL Sanitize),
│                        # mounts /api/v1 router, 404 handler, and central Error Handler.
│                        # Note: does NOT call `.listen()` so Supertest can test it directly!
├── config/              # App-wide configuration:
│   ├── env.ts           #   Zod fail-fast environment schema + cross-field security rules
│   ├── features.ts      #   Runtime feature flags (FEATURE_EXECUTION, FEATURE_AI, etc.)
│   ├── limits.ts        #   Quotas (10 projects, 25MB storage, 256KB file, 10s exec timeout)
│   └── logger.ts        #   Pino structured JSON logger with automatic secret redaction
├── core/                # Reusable infrastructure (ZERO business logic):
│   ├── db/mongo.ts      #   Mongoose connection manager + health ping + clean disconnect
│   ├── redis/client.ts  #   ioredis client setup + ping
│   ├── errors/AppError.ts # Custom operational error class mapped to ERROR_CATALOGUE
│   ├── http/            #   requestId.ts, response.ts (envelope), notFound.ts, errorHandler.ts
│   ├── security/        #   password.ts (bcryptjs), tokens.ts (JWT kid + SHA-256), csrf.ts,
│   │                    #   crypto.ts (AES-256-GCM), rateLimit.ts (Redis fail-closed),
│   │                    #   middleware.ts (Helmet/CORS), sanitize.ts (NoSQL/prototype filter)
│   ├── quota/           #   storageQuota.ts (atomic single-document MongoDB quota reservation)
│   ├── mail/            #   mailer.ts (Brevo HTTPS / Resend HTTPS / SMTP) + templates.ts
│   ├── sandbox/         #   vercelSandboxBase.ts (Firecracker base runtime snapshot manager)
│   ├── audit/           #   auditLog.model.ts (append-only security audit trail)
│   └── utils/           #   fileContent.ts (BOM/CRLF/size checks), zipSafety.ts (Zip-Slip defense)
├── middleware/          # Reusable route-level Express middlewares:
│   ├── auth.ts          #   `createRequireAuth` (JWT + live DB session/status check) & `requireRole`
│   └── validate.ts      #   `validate({ body, params, query })` Zod request parser
├── routes/v1/index.ts   # MASTER ROUTER: wires all 17 modules + injects dependencies
├── modules/             # 17 self-contained business domains (see list below)
├── sockets/             # Real-time Socket.IO namespaces:
│   ├── executionSocket.ts # Authenticated live code execution output streaming
│   └── terminalSocket.ts  # Authenticated interactive Linux shell events
├── seeds/               # 17 starter templates, DSA practice problems, Official Docs Hub catalog
└── scripts/             # CLI utility scripts (checkConnections.ts, seedAdmin.ts, restoreTest.ts)
```

**The 17 Domain Modules inside `server/src/modules/`:**

1. `health` (`/healthz` liveness, `/readyz` Mongo+Redis readiness, `/config/features`)
2. `auth` (signup, verify email, login, rotating refresh, logout, forgot/reset password, sessions, CSRF)
3. `projects` (CRUD, 17 template bootstrapping, fork, soft-delete, ZIP export/import)
4. `files` (CRUD, optimistic concurrency `baseVersion`, 20-version revision history, folder rename, regex search)
5. `workspace-sync` (syncing editor files to live Firecracker workspace)
6. `languages` (runtime metadata for JS, TS, Python, Java, C++)
7. `executions` (isolated code run via Vercel Firecracker / Docker runner, `Idempotency-Key`, Redis concurrency guard)
8. `terminal` (live Firecracker Ubuntu shell, persistent `cwd`, `npm`/`pip` package install, background dev server + port detection)
9. `preview` (live dev server preview proxy & static HTML preview)
10. `practice` (DSA problem catalog, hidden test-case deterministic judge with 8 verdicts, submissions)
11. `github` (GitHub OAuth connect, encrypted token storage, repo import & push with secret scanning)
12. `ai` (dual AI gateway: Gemini + Groq + Ollama fallback, prompt-injection stripping, daily quota)
13. `goals` (coding streaks, daily goals, activity heartbeat analytics)
14. `docs-hub` (curated official documentation & DSA topic links)
15. `extensions` (declarative IDE extension marketplace — snippets, themes, commands)
16. `users` (profile, editor settings, GDPR data export, 7-day soft-delete grace window)
17. `admin` (RBAC admin console, suspend/unsuspend users with live Redis Pub/Sub Socket.IO kick, audit log inspection)

---

### Q2.2: Explain your Layered Architecture (`routes → controller → service → repository → model`). Why split one feature into 5 files?

Inside each module (like `server/src/modules/auth/` or `server/src/modules/files/`), every file has **one strict job** (Separation of Concerns):

| Layer             | File            | What It DOES                                                                                                                                      | What It MUST NEVER Do                                                    |
| ----------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **1. Routes**     | `routes.ts`     | Maps URL + HTTP method (`POST /login`) and plugs in middleware (`rateLimiter`, `requireCsrf`, `requireAuth`, `validate(schema)`).                 | Never write `if/else` business rules or DB queries here.                 |
| **2. Controller** | `controller.ts` | Thin HTTP adapter: reads `req.body` / `req.params` / `req.auth`, calls the Service, sets cookies if needed, and returns `sendSuccess(res, data)`. | Never touch Mongoose models directly; never hold complex business rules. |
| **3. Service**    | `service.ts`    | **The brain.** Contains all business logic, ownership checks, quota checks, crypto, optimistic locking, audit logging, and throws `AppError`.     | Never know about `req`, `res`, or HTTP status codes!                     |
| **4. Repository** | `repository.ts` | Clean database data-access layer wrapping Mongoose queries (`findUserByEmail`, `updateContentWithVersion`, `revokeSessionFamily`).                | Never contain HTTP logic or send emails.                                 |
| **5. Model**      | `model.ts`      | Mongoose `Schema`, TypeScript document interface, and MongoDB indexes (unique, compound, partial, TTL).                                           | Never contain request handling logic.                                    |

**Why interviewers LOVE this pattern:**

1. **Testability (Dependency Injection):** Because `app.ts` uses `createAppWithServices(options)` and services receive interfaces (`Mailer`, `RateLimitStore`, `RunnerClient`) via constructor injection, our 36 Vitest test suites can swap real Brevo email or Vercel Firecracker for in-memory mocks (`MemoryMailer`, `MemoryRateLimitStore`) in 1 millisecond without hitting the internet!
2. **Maintainability:** Need to change an HTTP cookie? Touch `controller.ts`. Need to change a MongoDB query? Touch `repository.ts`. Need to swap MongoDB or Redis? Services barely change.
3. **Zero God-Files:** No 2,000-line `index.js` where routing, SQL/Mongo queries, auth, and error handling are tangled together.

---

### Q2.3: Trace ONE Full Request End-to-End (What happens when a user clicks "Save File"?)

Suppose the user edits `src/App.jsx` in Monaco Editor and presses `Ctrl+S`:

1. **Frontend (`client/src/services/apiClient.ts`):** Sends `PATCH /api/v1/projects/:projectId/files/:fileId` with `{ content, baseVersion: 3 }`, `credentials: 'include'` (sends `HttpOnly` auth cookie), and `X-CSRF-Token` header read from the `codeorbit_csrf` cookie.
2. **Vercel Same-Origin Proxy (`vercel.json`):** Rewrites `/api/:path*` transparently to Railway (`https://codeorbit-api-production.up.railway.app/api/:path*`) so cookies remain **first-party** (works even in Chrome Incognito / Safari ITP!).
3. **Global Express Middleware (`server/src/app.ts`):**
   - `requestIdMiddleware` attaches `req.requestId` (UUID) and sets response header `X-Request-Id`.
   - `helmet` adds security headers; `cors` verifies origin; `cookieParser` reads cookies.
   - `express.json({ limit: '384kb' })` parses JSON body.
   - `noSqlSanitizeMiddleware` verifies no key starts with `$`, contains `.`, or is `__proto__`.
4. **Route-Level Middleware (`server/src/modules/files/routes.ts`):**
   - `requireAuth` (`middleware/auth.ts`): verifies JWT signature using `keyRing` (`kid`), then runs `Promise.all([getUserStatus, isSessionActive])` against MongoDB. Attaches `req.auth = { userId, role, sessionId }`.
   - `requireCsrf` (`core/security/csrf.ts`): verifies `cookieToken === headerToken` using `crypto.timingSafeEqual` AND validates the HMAC-SHA256 signature.
   - `validate({ params, body })` (`middleware/validate.ts`): runs shared Zod schema from `@codeorbit/shared`, rejecting bad types or missing `baseVersion` with `400 VALIDATION_FAILED`.
5. **Controller (`files/controller.ts`):** Calls `filesService.updateFile(req.auth.userId, projectId, fileId, req.body)`.
6. **Service (`files/service.ts`):**
   - Verifies the authenticated user owns this project (`assertWritableProject` → prevents IDOR).
   - Validates UTF-8 text, strips UTF-8 BOM, enforces `<= 256KB` size limit (`validateTextContent`).
   - If the file grew (`deltaBytes > 0`), calls `reserveUserStorage()` (`storageQuota.ts`) — an **atomic MongoDB `findOneAndUpdate`** enforcing the 25MB user storage cap.
   - Calls `repo.updateContentWithVersion()` matching `{ _id: fileId, projectId, version: baseVersion, deletedAt: null }` and atomically setting `$set: { content, size }` and `$inc: { version: 1 }`.
   - **If `null` (another tab already saved version 4!):** Immediately rolls back the reserved quota (`releaseUserStorage`) and throws `new AppError('VERSION_CONFLICT', ..., { details: { serverFile: latest } })` → `409`!
   - If succeeded: adjusts project byte counter and saves a snapshot in `FileRevisionModel` (pruning older than 20 revisions).
7. **Response (`core/http/response.ts`):** Sends uniform JSON envelope:
   ```json
   {
     "success": true,
     "data": { "file": { "id": "...", "version": 4, "size": 512, "...": "..." }, "hadBom": false },
     "error": null,
     "requestId": "9f8c2a..."
   }
   ```
8. **If an error happened at ANY step:** Express jumps straight to `createErrorHandler` (`core/http/errorHandler.ts`), which formats the error into the exact same envelope `{ success: false, data: null, error: { code, message, details }, requestId }`.

---

### Q2.4: What Libraries Did You Use in `server/package.json` — and WHY Each One (vs Alternatives)?

| Library (Exact Version)                              | Where Used in CodeArena                                          | Why I Chose It (vs Alternatives)                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`express` (`4.21.2`)**                             | `app.ts`, all 17 route modules                                   | Battle-tested, tiny footprint, universal middleware ecosystem, easy to pair with Socket.IO and Supertest. _(vs NestJS: Express gave me full transparent control over every security middleware without decorator magic; vs Fastify: Express has the widest ecosystem for `helmet`/`cookie-parser`/`socket.io`.)_ |
| **`mongoose` (`9.13.6`)**                            | All `model.ts` & `repository.ts` files                           | Enforces strict schemas, TypeScript types, validation, and declarative indexes (TTL, partial unique) on top of MongoDB. _(vs raw MongoDB driver: prevents accidental schema drift and centralizes index definitions in code.)_                                                                                   |
| **`ioredis` (`5.6.0`)**                              | `core/redis/`, `rateLimit.ts`, `server.ts`, `executions/`        | High-performance Redis client with automatic reconnect, clean Promise API, Lua/atomic commands (`INCR`/`EXPIRE`), and dedicated Pub/Sub connection support for cross-instance user disconnect. _(vs `node-redis`: `ioredis` has mature cluster/sentinel & Pub/Sub ergonomics.)_                                  |
| **`socket.io` (`4.8.1`)**                            | `sockets/executionSocket.ts`, `terminalSocket.ts`                | Built-in namespaces (`/executions`, `/terminal`), room isolation, cookie auth middleware, automatic reconnection, and HTTP long-polling fallback. _(vs raw `ws`: avoids re-inventing heartbeats, rooms, and reconnects.)_                                                                                        |
| **`zod` (`4.6.7`)**                                  | `config/env.ts`, `middleware/validate.ts`, `shared/src/schemas/` | TypeScript-first runtime validation — one schema validates API requests, validates `.env`, AND infers static TypeScript types (`z.infer<typeof schema>`) shared with React! _(vs `Joi`: Joi doesn't infer TS types cleanly or share smoothly with React.)_                                                       |
| **`jsonwebtoken` (`9.0.2`)**                         | `core/security/tokens.ts`                                        | Industry-standard JWT signing/verification with explicit algorithm pinning (`HS256`), `kid` header support for zero-downtime key rotation, and `clockTolerance: 30`.                                                                                                                                             |
| **`bcryptjs` (`3.0.2`)**                             | `core/security/password.ts`                                      | Pure-JS adaptive bcrypt hashing (12 rounds = 4,096 iterations) with zero native C++ `node-gyp` build issues on Windows/Railway Linux containers. Paired with a precomputed `DUMMY_BCRYPT_HASH` for timing-safe login.                                                                                            |
| **`helmet` (`8.1.0`)**                               | `core/security/middleware.ts`                                    | Sets 10+ defensive HTTP headers (`Content-Security-Policy`, `X-Content-Type-Options`, `Strict-Transport-Security`, `frame-ancestors: 'none'`) in one audited middleware.                                                                                                                                         |
| **`cors` (`2.8.5`)**                                 | `core/security/middleware.ts`                                    | Strictly allow-lists `CLIENT_ORIGIN` with `credentials: true` and denies unlisted origins cleanly (`callback(null, false)`) without throwing 500 errors.                                                                                                                                                         |
| **`cookie-parser` (`1.4.7`)**                        | `app.ts`                                                         | Parses incoming `Cookie` headers so `HttpOnly` JWT/refresh cookies and CSRF double-submit cookies are readable via `req.cookies`.                                                                                                                                                                                |
| **`pino` (`9.6.0`)**                                 | `config/logger.ts`, `errorHandler.ts`                            | One of the fastest structured JSON loggers in Node.js with built-in **`redact` path censoring** (`password`, `token`, `cookie`, `apiKey`, `JWT_ACCESS_SECRET` → `[Redacted]`). _(vs `console.log` / `winston`: structured JSON is searchable in cloud logs and 5x faster than Winston.)_                         |
| **`nodemailer` (`10.6.8`) + Brevo HTTPS API**        | `core/mail/mailer.ts`                                            | Supports local SMTP (Mailpit / Gmail) in development AND automatically switches to **Brevo / Resend HTTPS API (port 443)** in production because Railway blocks outbound SMTP ports 25/465/587.                                                                                                                  |
| **`fflate` (`0.8.2`)**                               | `core/utils/zipSafety.ts`, `projects/`                           | Fast, pure-JS streaming ZIP library with zero native bindings, letting us strictly check entry counts, total uncompressed size (ZIP bomb defense), and path traversal (Zip-Slip defense) before extracting.                                                                                                      |
| **`@vercel/sandbox` (`5.4.1`)**                      | `core/sandbox/`, `executions/`, `terminal/`                      | Spins up hardware-isolated **Firecracker Linux microVMs** (dedicated Linux kernel per sandbox, pre-baked with Node 24, Python 3.14, Java 21, GCC, Bun) on demand with live port forwarding.                                                                                                                      |
| **`vitest` + `supertest` + `mongodb-memory-server`** | `server/src/**/__tests__/*.test.ts`                              | Runs **36 test suites (115 tests)** against real Express routes and a real in-memory MongoDB engine — fast, deterministic, zero external cloud dependency during CI/pre-push.                                                                                                                                    |

---

## Level 3 — Complete Error Handling Architecture (End-to-End)

_This is one of the BIGGEST differentiators between a junior developer (who writes `try { ... } catch (e) { res.status(500).json(e) }`) and a production Node.js engineer._

### Q3.1: How do you handle errors in CodeArena? Walk me through your entire error pipeline!

CodeArena uses a **Centralized Operational Error Pipeline** across 5 small, clean files:

1. **`shared/src/constants/index.ts` (`ERROR_CATALOGUE`):** Defines **34 canonical error codes** (e.g., `VALIDATION_FAILED` → 400, `UNAUTHENTICATED` → 401, `ACCOUNT_SUSPENDED` → 403, `NOT_FOUND` → 404, `FILE_EXISTS` → 409, `VERSION_CONFLICT` → 409, `FILE_TOO_LARGE` → 413, `STORAGE_QUOTA_EXCEEDED` → 413, `RATE_LIMITED` → 429, `TOKEN_REUSED` → 401, `SERVICE_UNAVAILABLE` → 503, `INTERNAL_ERROR` → 500).
2. **`server/src/core/errors/AppError.ts`:** Custom error class extending `Error` that carries:
   - `code` (one of the 34 typed `ErrorCode` values)
   - `httpStatus` (automatically looked up from `ERROR_CATALOGUE`)
   - `message` (safe, user-appropriate message)
   - `details` (optional structured payload, e.g., field validation errors or `serverFile` on `409 VERSION_CONFLICT`)
   - `retryAfterSec` (optional, automatically sets HTTP `Retry-After` header on `429`/`503`)
3. **`server/src/core/http/requestId.ts`:** Assigns a unique `req.requestId` (preserving valid client `X-Request-Id` or generating a UUID) and sets it on the response header so frontend support tickets can be matched 1-to-1 with backend logs.
4. **`server/src/core/http/notFound.ts`:** Catches any unmatched URL and calls `next(new AppError('NOT_FOUND', 'Route not found'))`.
5. **`server/src/core/http/errorHandler.ts` (`createErrorHandler(logger)`):** Single 4-argument Express error middleware `(err, req, res, next)` mounted LAST in `app.ts`.

### Q3.2: What are ALL 6 Types of Errors `createErrorHandler` Catches?

| #     | Error Type Caught                                         | Example Cause                                                                                       | HTTP Status & Code Returned                                                                                                        | Logged?                                                                             |
| ----- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| **1** | **`AppError`** (expected operational error)               | Wrong password, `VERSION_CONFLICT`, `RATE_LIMITED`, `QUOTA_EXCEEDED`, `INVALID_PATH`                | `err.httpStatus` + `err.code` + optional `Retry-After` header                                                                      | Expected client errors aren't noisy 500s; security events go to `AuditLog`          |
| **2** | **`ZodError`**                                            | Missing required field, invalid email format, negative number                                       | `400 VALIDATION_FAILED` with clean `details: [{ path: "body.email", message: "Invalid email" }]`                                   | No stack leak                                                                       |
| **3** | **Body too large (`err.type === 'entity.too.large'`)**    | Client POSTs a 5MB JSON payload (exceeds Express `384kb` limit)                                     | `413 FILE_TOO_LARGE`                                                                                                               | Safe rejection                                                                      |
| **4** | **Malformed JSON (`err.type === 'entity.parse.failed'`)** | Client sends broken JSON `{"name": `                                                                | `400 VALIDATION_FAILED` (`"Malformed JSON body"`)                                                                                  | Safe rejection                                                                      |
| **5** | **MongoDB Duplicate Key (`err.code === 11000`)**          | Two parallel requests try creating the exact same filename at the exact same millisecond (`EC-148`) | `409 FILE_EXISTS`                                                                                                                  | Race safely converted to clean 409                                                  |
| **6** | **Everything Else (Unexpected bug / crash)**              | Null pointer bug, unhandled third-party crash                                                       | `500 INTERNAL_ERROR` (`"An unexpected error occurred"`) — **NEVER leaks stack traces, SQL/Mongo queries, or secrets to the user!** | **YES!** Logged via `pino` with `{ err, requestId, method, path }` (auto-redacted!) |

**Uniform JSON Response Contract (`server/src/core/http/response.ts`):**
Every single API response — whether success or failure — has the **exact same 4 fields**:

```json
// Success
{
  "success": true,
  "data": { "project": { "id": "..." } },
  "error": null,
  "requestId": "c1a9f0c2-..."
}

// Error
{
  "success": false,
  "data": null,
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "File has been modified on the server",
    "details": { "serverFile": { "version": 4, "content": "..." } }
  },
  "requestId": "c1a9f0c2-..."
}
```

Why? Frontend code NEVER has to guess _"is the error in `res.msg`, `res.error`, or `res.message`?"_

### Q3.3: How do you handle `async` errors in Express 4?

In Express 4, an unhandled `throw` inside an `async (req, res, next)` route handler does NOT automatically reach the error middleware unless caught and passed to `next(err)`.

- In CodeArena, every controller/middleware wraps async work in `try { ... } catch (err) { next(err); }` (or uses an `asyncHandler` wrapper), ensuring every rejected Promise cleanly enters `createErrorHandler` and never crashes the Node.js process with `UnhandledPromiseRejection`.

### Q3.4: How do you prevent secrets from leaking into logs?

In `server/src/config/logger.ts`, our `pino` logger defines a strict `REDACT_PATHS` allow-block list:
`password`, `*.password`, `passwordHash`, `token`, `refreshToken`, `accessToken`, `encryptedToken`, `req.headers.authorization`, `req.headers.cookie`, `apiKey`, `secret`, `privateKey`, `SMTP_PASS`, `BREVO_API_KEY`, `JWT_ACCESS_SECRET`, `CSRF_SECRET`, `ENCRYPTION_KEY_CURRENT`, `RUNNER_SERVICE_TOKEN`.
Even if a developer accidentally logs an object containing a token or header, `pino` automatically replaces the value with `"[Redacted]"`.

### Q3.5: What is **Fail-Closed** vs **Fail-Open (Graceful Degradation)**? Give real CodeArena examples!

- **Fail-Closed (Security First):** If a security dependency fails, **block the request** instead of letting attackers bypass protection.
  - _CodeArena Example (`server/src/core/security/rateLimit.ts`, `EC-019`):_ If Redis goes down during login/execution rate limiting, `createRateLimiter` catches the Redis error and returns **`503 SERVICE_UNAVAILABLE`** (`Retry-After: 5`) instead of disabling rate limits and allowing brute-force attacks!
- **Graceful Degradation (Availability First):** If a non-critical external dependency hiccups, **don't crash the user's primary action**.
  - _CodeArena Example (`server/src/modules/auth/service.ts` — `sendEmailSafely`):_ If the email provider times out during signup, the error is logged safely without crashing the request with a `500`, and the user can click "Resend Verification" once email recovers.

### Q3.6: How does the Frontend handle API & Runtime Errors?

1. **`ApiClientError` (`client/src/services/apiClient.ts`):** Every failed HTTP response is parsed into a typed `ApiClientError` containing `{ status, code, message, requestId, details }`.
2. **Automatic Single-Flight Refresh on `401`:** When an access JWT expires after 15 minutes, `apiClient.ts` transparently calls `POST /api/v1/auth/refresh` ONCE (using a shared `inFlightRefresh` Promise so 5 simultaneous API calls don't trigger 5 conflicting refreshes!), retries the original request, and only logs the user out if refresh truly fails.
3. **Human-Readable Error Copy (`client/src/copy/errors.ts`):** Maps backend codes (`VERSION_CONFLICT`, `RATE_LIMITED`, `ACCOUNT_SUSPENDED`) to clear UI toasts/banners — and displays the `requestId` on 500s for debugging.
4. **Conflict Resolution Modal (`ConflictModal.tsx`):** On `409 VERSION_CONFLICT`, shows the user their local draft vs the server's newer copy so no code is ever silently lost.

---

## Level 4 — ACID, Database Engineering, Indexing & Concurrency

_Interviewers LOVE asking about **ACID**, **race conditions**, **MongoDB vs SQL**, and **indexes**. Memorize this entire section!_

### Q4.1: What does ACID mean? (Plain English + Real-Life Analogy + CodeArena Examples)

**ACID** stands for the 4 guarantees that keep a database reliable even when servers crash or 100 users edit data at the exact same millisecond:

| Letter | Full Name       | Plain-English Meaning                                                                                                         | Everyday Analogy (Bank Transfer ₹500 A → B)                                                                                                    | How CodeArena Applies It                                                                                                                                                                                                                                                                                                                                            |
| ------ | --------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A**  | **Atomicity**   | **"All or nothing."** Either the entire operation succeeds, or NONE of it takes effect (no half-finished corruption).         | If ₹500 is deducted from A, but the server crashes before adding ₹500 to B, the deduction MUST roll back so ₹500 doesn't vanish into thin air. | In `storageQuota.ts`, checking `usedBytes <= maxBytes - deltaBytes` AND incrementing `usedBytes` happen inside ONE atomic MongoDB `findOneAndUpdate`. And in `files/service.ts`, if inserting/updating the file fails after reserving quota, the `catch` block immediately runs `releaseUserStorage()` (compensating rollback).                                     |
| **C**  | **Consistency** | Every write must leave the database obeying **all rules, schemas, types, and constraints**.                                   | Account balance can never go below ₹0; total money across A + B stays the same.                                                                | Mongoose schemas (`min: 0`, `enum`, `required`), unique indexes (`email`, `projectId + pathLower`), storage quota cap (`usedBytes <= 25MB`), and `releaseUserStorage` using `$max: [0, { $subtract: ... }]` so `usedBytes` can **never** go negative!                                                                                                               |
| **I**  | **Isolation**   | Concurrent requests running at the same time must **not step on each other** or read half-written data.                       | If 2 ATMs withdraw ₹500 from an account with ₹600 at the exact same millisecond, only ONE succeeds — not both!                                 | 1) **Atomic quota check** (`storageQuota.ts`) prevents 2 concurrent uploads from overshooting the 25MB cap. 2) **Optimistic Locking** (`baseVersion` in `files/service.ts`) prevents 2 open browser tabs from overwriting each other's code (`409 VERSION_CONFLICT`). 3) **Atomic token rotation** (`markSessionRotated`) prevents double-use of one refresh token. |
| **D**  | **Durability**  | Once the database says _"Saved!"_, the data is written safely to disk/replicas and **survives power cuts or server crashes**. | Once the bank app says _"Transfer Complete"_, restarting the bank server will NOT undo your transfer.                                          | MongoDB Atlas writes to a **3-node Replica Set** with wiredTiger write-ahead journaling (`w: "majority"`), so committed users, files, and audit logs survive node restarts.                                                                                                                                                                                         |

---

### Q4.2: Wait — MongoDB is NoSQL. Does MongoDB support ACID? How did YOU handle concurrency without race conditions?

**Killer Interview Answer:**

> _"Yes! Many people still have the outdated myth that MongoDB isn't ACID. In reality:_
>
> 1. _MongoDB has **always** been fully ACID at the **single-document level**._
> 2. _Since MongoDB 4.0+, MongoDB also supports **multi-document ACID transactions** across collections using replica set sessions (`session.withTransaction()`)._
>
> _In CodeArena, I intentionally combined **4 proven concurrency patterns** so we get strict safety AND high throughput without holding heavy database locks:"_

#### Pattern 1 — Atomic Conditional Update (`server/src/core/quota/storageQuota.ts`, `EC-007`)

**The Bug Naive Developers Write (TOCTOU Race Condition):**

```ts
// BAD! Two simultaneous uploads both read usedBytes = 24MB and both pass!
const quota = await StorageQuotaModel.findOne({ userId });
if (quota.usedBytes + deltaBytes > maxBytes) throw new Error('Quota exceeded');
await StorageQuotaModel.updateOne({ userId }, { $inc: { usedBytes: deltaBytes } });
```

**How CodeArena Actually Does It (100% Race-Free):**

```ts
const updated = await StorageQuotaModel.findOneAndUpdate(
  {
    userId,
    usedBytes: { $lte: maxBytes - deltaBytes } // Check AND update in ONE atomic DB operation!
  },
  { $inc: { usedBytes: deltaBytes } },
  { new: true }
);
if (!updated) {
  throw new AppError('STORAGE_QUOTA_EXCEEDED');
}
```

And if the subsequent `FileModel.create(...)` fails (for example, duplicate filename `E11000`), `files/service.ts` runs a **compensating rollback** `await releaseUserStorage(userId, sizeBytes)` which uses a MongoDB aggregation pipeline update (`$max: [0, { $subtract: ['$usedBytes', deltaBytes] }]`) so quota never leaks AND never drops below zero!

#### Pattern 2 — Optimistic Concurrency Control / Optimistic Locking (`server/src/modules/files/service.ts`, `EC-003`)

- **Problem:** User opens `index.js` (version 3) in Tab A and Tab B. Tab A saves (becomes version 4). Tab B clicks Save still thinking it's editing version 3. Without locking, Tab B silently wipes out Tab A's work (_"Lost Update Problem"_).
- **CodeArena Solution:** Every file has an integer `version`. Saving requires `{ content, baseVersion }`. The repository runs an atomic conditional update:
  `findOneAndUpdate({ _id: fileId, projectId, version: baseVersion, deletedAt: null }, { $set: { content, size }, $inc: { version: 1 } })`.
  If the document's version already moved to `4`, MongoDB modifies `0` rows → Service throws **`409 VERSION_CONFLICT`** returning the authoritative server copy so the user can merge or overwrite deliberately in `ConflictModal.tsx`.
- **Why Optimistic instead of Pessimistic Locking?** Pessimistic locks hold a DB lock while a human types for 10 minutes (terrible for web apps — deadlocks if browser closes). Optimistic locking holds zero locks while editing and resolves rare collisions cleanly at save time.

#### Pattern 3 — Idempotency Keys (`server/src/modules/executions/model.ts`)

- **Problem:** User clicks "Run Code" twice on slow Wi-Fi, or the client retries after a network timeout. Without idempotency, the backend spawns TWO Firecracker microVMs and double-charges the user's daily execution quota!
- **CodeArena Solution:** Client sends an `Idempotency-Key` header. `ExecutionJobModel` enforces a **compound unique index `{ userId: 1, idempotencyKey: 1 }`**. A duplicate retry returns the existing job instead of executing twice.

#### Pattern 4 — Atomic One-Time Consumption (`server/src/modules/auth/`)

- Email verification/reset tokens (`consumeEmailToken`) and refresh token rotation (`markSessionRotated`) atomically check `usedAt: null` / `rotatedAt: null` inside the update filter, so two parallel requests racing with the same token can NEVER both succeed.

---

### Q4.3: Explain Every MongoDB Index You Created in CodeArena (and WHY!)

_Without indexes, MongoDB performs a **Collection Scan (`COLLSCAN`)** — reading every single document in the table (`O(N)`). With a B-Tree index, lookups drop to **`O(log N)`**._

| Collection (`model.ts`)                 | Exact Index Definition                                                                           | Index Type                        | Why It Exists                                                                                                                                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users` (`auth/model.ts`)               | `{ email: 1 }, { unique: true }`                                                                 | **Unique Index**                  | Prevents duplicate accounts even under concurrent signups + instant `O(log N)` login lookup.                                                                                                                                                             |
| `users` (`auth/model.ts`)               | `{ emailCanonical: 1 }`                                                                          | **Single-Field Index**            | Fast normalized email lookup (`gmail` dot/plus canonicalization).                                                                                                                                                                                        |
| `sessions` (`auth/model.ts`)            | `{ tokenHash: 1 }, { unique: true }`                                                             | **Unique Index**                  | Instant lookup of SHA-256 hashed refresh token on `/auth/refresh`.                                                                                                                                                                                       |
| `sessions` (`auth/model.ts`)            | `{ family: 1 }`                                                                                  | **Single-Field Index**            | Instant family-wide revocation when stolen refresh token reuse is detected (`EC-021`).                                                                                                                                                                   |
| `sessions` & `emailtokens`              | `{ expiresAt: 1 }, { expireAfterSeconds: 0 }`                                                    | **TTL (Time-To-Live) Index**      | MongoDB's background thread **automatically deletes expired sessions & tokens** — zero manual cleanup cron needed!                                                                                                                                       |
| `files` (`files/model.ts`)              | `{ projectId: 1, pathLower: 1 }, { unique: true, partialFilterExpression: { deletedAt: null } }` | **Partial Unique Compound Index** | **Great interview flex!** Enforces case-insensitive unique file paths (`App.js` vs `app.js` cannot collide, `EC-004`) ONLY among _active_ (`deletedAt: null`) files — so soft-deleted files in trash NEVER block creating a new file with the same name! |
| `filerevisions` (`files/model.ts`)      | `{ fileId: 1, version: -1 }`                                                                     | **Sorted Compound Index**         | Instant newest-first version history lookup without in-memory sorting.                                                                                                                                                                                   |
| `executionjobs` (`executions/model.ts`) | `{ userId: 1, idempotencyKey: 1 }, { unique: true }`                                             | **Compound Unique Index**         | Guarantees idempotent execution retries per user.                                                                                                                                                                                                        |
| `executionjobs`                         | `{ status: 1, lastHeartbeatAt: 1 }`                                                              | **Compound Index**                | Lets the 60s background reaper find stuck/orphaned jobs in milliseconds.                                                                                                                                                                                 |
| `executionjobs`                         | `{ expiresAt: 1 }, { expireAfterSeconds: 0 }`                                                    | **TTL Index**                     | Auto-purges old execution logs after 30 days to keep DB storage bounded.                                                                                                                                                                                 |

> **Bonus Schema Security Detail (`auth/model.ts`):** `passwordHash` has `select: false`. That means `UserModel.findById(id)` will **never** return the password hash unless login explicitly opts in with `.select('+passwordHash')`!

---

### Q4.4: Why MongoDB + Redis instead of PostgreSQL? (Honest Engineering Trade-off)

- **Why MongoDB fit CodeArena well:**
  1. Our core entities are naturally **document-shaped** (projects with variable file trees, nested execution metrics `{ compileMs, runMs, memoryKb }`, flexible DSA test cases, declarative extension JSON manifests, audit log `meta` blobs).
  2. Native **TTL indexes** and **partial unique indexes** simplified session/token/job expiration and soft-delete path uniqueness.
  3. Zero-config free tier on **MongoDB Atlas** with automatic 3-node replica set durability.
- **Why we ALSO added Redis (`ioredis`):**
  - MongoDB is disk-backed (5–30ms); Redis is **in-memory** (<1ms) and supports atomic `INCR`/`EXPIRE` counters and **Pub/Sub** messaging.
  - We use Redis strictly for **hot ephemeral state**: fail-closed rate limiting (`rl:<prefix>:<key>`), concurrent execution guards, and cross-instance Socket.IO force-disconnect Pub/Sub (`codeorbit:user:disconnect`).
- **When I WOULD choose PostgreSQL instead (shows seniority!):**
  - If I were building a double-entry financial ledger, e-commerce inventory with complex multi-table SQL joins, or strict foreign-key relational reporting, I would choose PostgreSQL.

---

### Q4.5: Quick Database Theory Questions (CAP, BASE, Sharding vs Replication)

- **CAP Theorem:** In a distributed data store during a **Network Partition (`P`)**, you must choose between **Consistency (`C`)** (every read sees the latest write, or errors) and **Availability (`A`)** (every request gets a non-error response, possibly slightly stale). Because network partitions always happen in the real world, systems are realistically **CP** (MongoDB primary writes, banking) or **AP** (DNS, Dynamo-style caches).
- **BASE (contrast to ACID):** _Basically Available, Soft state, Eventual consistency_ — used in high-scale read caches/analytics where slight delay (e.g., 1 second) is acceptable for speed.
- **Replication vs Sharding:**
  - **Replication** = copying the **same** data across multiple servers (Primary + Secondaries) for **high availability, failover, and read scaling** (MongoDB Atlas uses a 3-node Replica Set).
  - **Sharding** = splitting **different** chunks of data across multiple servers (e.g., Users A–M on Shard 1, N–Z on Shard 2) for **horizontal write & storage scaling** when one machine's disk/CPU isn't enough.
- **Connection Pooling:** Opening a fresh TCP + TLS handshake to MongoDB Atlas on every HTTP request takes ~100ms. Mongoose keeps a **reusable pool of open connections** (`mongo.ts`), so queries reuse warm sockets in ~5ms.
- **N+1 Query Problem:** Fetching 20 projects in 1 query, then looping and running 20 separate queries to get each project's file count (= 21 queries!). Fix: store denormalized counters (like `storageBytes` on Project) or batch with `$in` / aggregation `$lookup`.

---

## Level 5 — High-Level / Senior Node.js Backend, Security & Production War Stories

_These are the answers that make interviewers stop taking notes and say "okay, this person has actually built real production backends."_

### Q5.1: Walk me through your Authentication & Session Architecture (`auth/service.ts`, `middleware/auth.ts`, `core/security/tokens.ts`)

1. **Dual-Token `HttpOnly` Cookie Design:**
   - **Access Token (JWT, HS256, 15-min TTL):** Stored in `codeorbit_access` (`HttpOnly`, `Secure` in prod, `SameSite=Lax`). Because it is `HttpOnly`, even if an attacker finds an XSS bug, `document.cookie` **cannot steal the token**.
   - **Refresh Token (32-byte cryptographically random opaque token, 7-day TTL):** Stored in `codeorbit_refresh`. Only its **SHA-256 hash (`hashToken`)** is saved in MongoDB's `sessions` collection — even if someone dumped our database, raw refresh tokens cannot be reconstructed!
2. **JWT Key Rotation (`kid`) & Clock Skew (`tokens.ts`):**
   - Access tokens include a `kid` (Key ID) header (`EC-063`). Our `JwtKeyRing` can verify tokens signed by the current OR previous key so rotating secrets doesn't kick out active users.
   - `clockTolerance: 30` seconds (`EC-064`) prevents false `401` errors caused by tiny clock drift between cloud containers.
3. **Instant Revocation Despite Stateless JWTs (`middleware/auth.ts`):**
   - Classic JWT weakness: _"If I ban a user, their JWT still works for 15 minutes!"_
   - CodeArena fix: `requireAuth` verifies the JWT signature AND runs `Promise.all([getUserStatus(sub), isSessionActive(sid)])`. Suspended or logged-out users are blocked **immediately** on their very next request!
4. **Refresh Token Rotation + Reuse Theft Detection (`EC-021`):**
   - Every `/auth/refresh` issues a brand-new refresh token and marks the old session `rotatedAt = now`. All tokens in a login chain share a UUID `family`.
   - If an attacker steals an older refresh token and replays it AFTER the real user already rotated it, the server sees `existing.rotatedAt !== null`, **revokes the ENTIRE session family immediately**, writes an `auth.refresh_token_reused` `AuditLog`, and returns `401 TOKEN_REUSED`!
5. **Multi-Tab Race Grace Window (`EC-022`):**
   - Real-world edge case: What if a legitimate user has 2 browser tabs open and BOTH tabs fire `/auth/refresh` at the exact same second when the access token expires? Without protection, Tab 2 looks like token theft and logs the user out!
   - CodeArena solves this at **two levels**:
     - **Frontend (`apiClient.ts`):** Single-flight `inFlightRefresh` promise lock + `BroadcastChannel('codeorbit:auth')` syncs login/logout across tabs.
     - **Backend (`auth/service.ts`):** A 5-second `refreshGraceCache` coalesces legitimate concurrent tab refreshes while still revoking the whole family if reused after 5 seconds!

---

### Q5.2: How do you prevent Timing Attacks and Email Enumeration?

- **Email Enumeration (`EC-053`):** If `/register` says `"Email already exists"` or `/forgot-password` says `"No account found"`, attackers can scrape your entire user database. CodeArena always returns the exact same generic message (`"If this email is eligible, a verification link has been sent."`) and quietly sends an out-of-band notice to existing emails.
- **Login Timing Side-Channel (`core/security/password.ts`):** `bcrypt.compare` takes ~150–250ms. If you skip `bcrypt.compare` when an email isn't found in MongoDB, failed logins for non-existent emails return in 5ms while existing emails take 200ms — letting attackers guess valid emails by measuring response time!
  - **CodeArena Fix:** `verifyPasswordTimingSafe` runs `bcrypt.compare(password, DUMMY_BCRYPT_HASH)` even when `user === null`, making response times uniform!
- **Constant-Time Signature Comparison (`core/security/csrf.ts`):** CSRF HMAC signatures are compared using `crypto.timingSafeEqual(a, b)` instead of `===` so attackers cannot guess signatures byte-by-byte via timing differences.

---

### Q5.3: Complete OWASP & Backend Security Defense Matrix

| Threat / Vulnerability                      | How Attack Works                                                              | Exact Defense in CodeArena                                                                                                                                                                                                    |
| ------------------------------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **XSS (Cross-Site Scripting)**              | Malicious JS runs in browser to steal tokens                                  | `HttpOnly` auth cookies, strict `helmet` CSP (`script-src 'self'`), isolated `PREVIEW_ORIGIN` enforced at boot (`EC-047`)                                                                                                     |
| **CSRF (Cross-Site Request Forgery)**       | Evil site tricks logged-in browser into POSTing to our API                    | Signed double-submit CSRF cookie (`nonce.hmac_sig` in `codeorbit_csrf` echoed in `X-CSRF-Token`, verified with `timingSafeEqual`) + `SameSite=Lax` (`core/security/csrf.ts`)                                                  |
| **NoSQL Injection & Prototype Pollution**   | Attacker sends `{"email": {"$ne": ""}}` or `{"__proto__": {"role": "admin"}}` | Global `noSqlSanitizeMiddleware` (`core/security/sanitize.ts`) recursively rejects keys starting with `$`, containing `.`, or matching `__proto__`/`constructor`/`prototype` (depth capped at 20) + strict Zod schema parsing |
| **IDOR (Insecure Direct Object Reference)** | User A calls `DELETE /projects/<UserB_ProjectId>`                             | Every project/file/execution query filters by `ownerId === req.auth.userId` (`ProjectOwnershipBridge` in `files/service.ts`)                                                                                                  |
| **Brute Force / API Abuse**                 | Bot hammers `/auth/login` or `/executions`                                    | Fail-closed Redis rate limiter (`core/security/rateLimit.ts`) returning `429` + `Retry-After` (or `503` if Redis is down)                                                                                                     |
| **Path Traversal & Zip-Slip**               | Attacker creates file `../../.env` or uploads malicious ZIP                   | `pathSafe()` (`shared/src/utils/pathSafe.ts`) rejects `..`, NUL bytes, Windows reserved names, control chars; `zipSafety.ts` validates every ZIP entry and uncompressed size                                                  |
| **ReDoS (Regex Denial of Service)**         | Evil regex `(a+)+$` freezes Node's single Event Loop                          | `isSafeRegexPattern()` rejects catastrophic backtracking patterns before workspace regex search                                                                                                                               |
| **Slowloris DoS**                           | Attacker opens 10,000 connections sending 1 byte/minute to exhaust sockets    | `createHttpServer` (`server.ts`, `EC-154`) sets strict `keepAliveTimeout = 5s`, `headersTimeout = 10s`, `requestTimeout = 30s`                                                                                                |
| **Secret Exposure at Rest**                 | Database dump exposes users' GitHub OAuth tokens or BYO AI keys               | **`EnvelopeCrypto` (`core/security/crypto.ts`)** encrypts sensitive tokens with **AES-256-GCM** (unique 12-byte random IV + 16-byte authentication tag + `keyVersion` key-ring rotation) before saving to MongoDB             |
| **Accidental GitHub Secret Push**           | User accidentally tries pushing `.env` or AWS/Stripe/OpenAI keys to GitHub    | `secretScanner.ts` (`shared/src/utils/`) runs regex signatures + **Shannon Entropy** detection before GitHub push                                                                                                             |

---

### Q5.4: How does Server Startup, Background Reaping, Redis Pub/Sub, and Graceful Shutdown work (`server/src/server.ts`)?

1. **Startup Sequence:** Load `.env` → `loadEnvOrExit()` (Zod fail-fast) → connect MongoDB Atlas + Redis → verify sandbox/mailer transports → bind HTTP server with Slowloris timeouts → attach Socket.IO namespaces (`/executions`, `/terminal`) → start 60s background reaper.
2. **Background Reaper (`reaperTimer.unref()`):** Runs every 60 seconds to clean up:
   - Stuck execution jobs whose heartbeats stopped (`reapStuckJobs`)
   - Idle expired terminal sessions (`reapExpiredSessions`)
   - GDPR deleted accounts past their 7-day recovery window (`purgeExpiredDeletedUsers`)
   - **Senior Node.js Detail:** Calling `reaperTimer.unref()` tells Node's Event Loop _"do NOT keep the process alive just for this interval timer when shutting down!"_
3. **Cross-Instance Force Disconnect via Redis Pub/Sub (`EC-024`):**
   - When an Admin suspends a user, the API revokes all sessions AND publishes `{ userId }` to Redis channel `codeorbit:user:disconnect`. Every running backend instance subscribes to this channel and immediately disconnects that user's live Socket.IO execution & terminal sockets!
4. **Graceful Shutdown (`SIGTERM` / `SIGINT`):**
   - When Railway redeploys or restarts a container, it sends `SIGTERM`. Instead of killing mid-flight HTTP requests abruptly:
     1. Stop the background reaper interval.
     2. Close Socket.IO connections cleanly.
     3. Stop HTTP server from accepting new connections (`httpServer.close()`).
     4. Drain active jobs / terminal sandboxes.
     5. Close MongoDB and both Redis clients cleanly via `Promise.allSettled`.
     6. Exit `0`.

---

### Q5.5: Why Firecracker microVMs (`@vercel/sandbox`) instead of Docker containers for running user code?

_(Documented in `docs/adr/` as `ADR-004` and `ADR-008`)_

- **The Risk with Docker:** Containers share the **host machine's Linux kernel**. If an attacker runs untrusted C++/Python code and exploits a Linux kernel vulnerability (container escape) — or if the Node API container mounts `/var/run/docker.sock` — they can take over the entire host server!
- **Why Firecracker microVMs are superior for multi-tenant code execution:**
  - Every Firecracker microVM boots its own **dedicated Linux kernel** inside a hardware-virtualized KVM sandbox (the same tech powering AWS Lambda & AWS Fargate).
  - Our Node API never touches `docker.sock` — it communicates strictly over authenticated HTTPS with Vercel's Firecracker Sandbox SDK (`@vercel/sandbox`).
  - We pre-bake a reusable base snapshot (`codeorbit-base-runtimes` in region `bom1` Mumbai) containing **Node 24, Python 3.14, OpenJDK 21, GCC/G++, Bun, `uv`, and Git**, so user sandboxes boot in seconds instead of installing runtimes every run.

---

### Q5.6: How do WebSockets / Socket.IO work in CodeArena?

- Regular HTTP is **request → response** (client must ask). For live code output streaming and an interactive shell, the server needs to **push output chunks in real time**.
- `server/src/sockets/executionSocket.ts` and `terminalSocket.ts` attach two dedicated Socket.IO namespaces (`/executions` and `/terminal`).
- **Security:** During the WebSocket handshake, our Socket.IO middleware parses the `HttpOnly` `codeorbit_access` cookie, verifies the JWT + live session status (reusing the exact same `keyRing` and `authStatusChecker` as REST!), and joins the socket ONLY to rooms owned by `userId` (preventing eavesdropping on another user's stdout).

---

### Q5.7: How do you test and maintain code quality?

- **36 Automated Test Suites / 115 Passing Tests** (`npm test`) covering unit, integration, security, and governance checks.
- **No Fake DB Mocks:** Integration tests boot a real **`mongodb-memory-server`** and hit real Express middleware via **`supertest`** against `createAppWithServices()`, verifying real status codes, cookies, CSRF tokens, MongoDB unique/TTL indexes, optimistic lock `409`s, and rate-limiter `503` fail-closed behavior!
- **Automated Pre-Push Guardrails (Husky):** Before any code reaches GitHub `main`, automated checks verify:
  1. TypeScript strict typecheck across all 5 workspaces (`tsc --noEmit`).
  2. ESLint with zero errors (plus `governanceAudit.test.ts` forbidding `eslint-disable`, `@ts-ignore`, or skipped `.only` tests!).
  3. Full Vitest suite passing 100%.

---

### Q5.8: 3 Real Production Bugs I Debugged & Fixed (Use the STAR Format!)

_Interviewers ALWAYS ask: **"Tell me about a tough production bug you faced and how you solved it."** Pick any of these 3 real war stories from building CodeArena:_

#### War Story 1: Verification Emails Timed Out in Production on Railway

- **Situation:** Signup emails worked locally via Gmail SMTP, but silently failed once deployed to Railway.
- **Task:** Diagnose why production users weren't receiving verification emails without slowing down or breaking signup.
- **Action:** Investigated Railway egress policies and discovered Railway blocks outbound SMTP ports (`25`, `465`, `587`) on Free/Hobby tiers to stop spam. I refactored `server/src/core/mail/mailer.ts` into a transport-agnostic `Mailer` interface that automatically uses **Brevo's HTTPS REST API over port 443** in production while keeping SMTP for local development — AND wrapped delivery in `sendEmailSafely()` so email outages gracefully degrade instead of throwing 500s.
- **Result:** Instant, reliable transactional email delivery in production with custom HTML templates and zero signup crashes.

#### War Story 2: Login Worked in Normal Chrome, Failed with `401/403` in Chrome Incognito & Safari

- **Situation:** Frontend was hosted on `codeorbit-ide.vercel.app` and API on `codeorbit-api-production.up.railway.app` (different top-level domains). In Chrome Incognito, users got stuck in a login loop even after verifying their email!
- **Task:** Fix `HttpOnly` auth & CSRF cookies across all browsers without sacrificing XSS security (i.e., without moving tokens to `localStorage`).
- **Action:** Inspected DevTools Network tab and saw Incognito's **third-party cookie blocking** dropping cookies set by `.up.railway.app`. Instead of weakening auth to `localStorage`, I configured a **same-origin reverse proxy rewrite** in `vercel.json` (`/api/:path* → Railway`) and updated `apiClient.ts` to use relative `/api/v1/*` URLs on Vercel with `SameSite=Lax`.
- **Result:** Auth cookies became strictly **first-party**, eliminating CORS preflight overhead and working flawlessly in Chrome Incognito, Safari ITP, and Firefox Strict!

#### War Story 3: Interactive Terminal & Live React Preview Failing Inside Stateless Firecracker Commands

- **Situation:** Running `cd src` followed by `ls` in the Firecracker terminal reset back to `/vercel/workspace`, `pip install` failed with Debian's PEP 668 `externally-managed-environment` error, and Vite preview returned `502 SANDBOX_NOT_LISTENING`.
- **Task:** Make the cloud Linux sandbox feel like a real local VS Code terminal + live dev server.
- **Action:** Tracked persistent `cwd` per shell tab in `vercelTerminalSandbox.ts`, injected `--break-system-packages` / virtualenv handling for Python 3.14, enforced `--host 0.0.0.0` binding + port readiness polling when starting dev servers, and synced generated `package.json`/`node_modules` changes cleanly back to the workspace.
- **Result:** One-click React/Next/Vue/FastAPI live previews with hot-module reload (`HMR`) running smoothly inside isolated Firecracker VMs.

---

## Level 6 — Complete Tech Terms Glossary (45+ Must-Know Backend Terms)

_Scan this table 15 minutes before any interview — every single buzzword explained in 1–2 plain-English sentences + where it lives in CodeArena._

### A. Core Node.js & Web Terms

| Term                            | Plain-English Meaning                                                                                                                                            | Where in CodeArena                                           |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **Event Loop**                  | Node's loop that delegates I/O (DB/network) to `libuv` and executes callbacks when results arrive, keeping the single thread non-blocking.                       | Runs the entire `server/` process                            |
| **Middleware**                  | A `(req, res, next)` function that runs before/after routes to log, secure, parse, validate, or catch errors.                                                    | `server/src/app.ts`, `server/src/middleware/`                |
| **REST API**                    | HTTP API organized around resources (`/projects/:id`) and standard verbs (`GET`/`POST`/`PATCH`/`DELETE`).                                                        | `server/src/routes/v1/index.ts`                              |
| **Reverse Proxy**               | A server sitting in front of your backend that forwards client requests (e.g., Vercel forwarding `/api/*` to Railway).                                           | `vercel.json`, `app.set('trust proxy', 1)`                   |
| **Load Balancer**               | Distributes incoming traffic across multiple backend server instances so no single server gets overloaded.                                                       | Railway edge proxy in front of `server/`                     |
| **DTO (Data Transfer Object)**  | A clean, safe shape of data sent over the wire — strips internal fields like `passwordHash` or `__v`.                                                            | `toPublicUser()` in `auth/service.ts`, `shared/src/schemas/` |
| **Dependency Injection (DI)**   | Passing dependencies (`mailer`, `rateLimitStore`, `runnerClient`) into functions/classes from outside instead of hardcoding them inside, making testing trivial. | `createAppWithServices()` in `app.ts`                        |
| **WebSocket / Socket.IO**       | Persistent full-duplex connection allowing the server to push real-time events to the browser without polling.                                                   | `sockets/executionSocket.ts`, `terminalSocket.ts`            |
| **Pub/Sub (Publish/Subscribe)** | Messaging pattern where one server publishes an event to a channel and all subscribed servers receive it in real time.                                           | Redis `codeorbit:user:disconnect` in `server.ts`             |
| **ESM vs CommonJS**             | Modern JS module system (`import/export`, `"type": "module"`) vs legacy Node (`require/module.exports`).                                                         | Full ESM (`NodeNext`) across `server/` & `shared/`           |

### B. Database, ACID & Concurrency Terms

| Term                        | Plain-English Meaning                                                                                                                        | Where in CodeArena                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **ACID**                    | **Atomicity, Consistency, Isolation, Durability** — the 4 guarantees that keep database transactions reliable under concurrency and crashes. | Atomic quota (`storageQuota.ts`), Atlas replica set                   |
| **Atomicity**               | All steps of an operation succeed together or none happen at all.                                                                            | Single-document `findOneAndUpdate` + rollback in `files/service.ts`   |
| **Race Condition / TOCTOU** | Bug where two requests read stale state at the same time (_Time-Of-Check to Time-Of-Use_) and corrupt data.                                  | Prevented in `storageQuota.ts`, `files/service.ts`, `auth/service.ts` |
| **Optimistic Locking**      | Include a `version` number in updates; fail with `409 Conflict` if someone else modified the record first.                                   | `baseVersion` check (`EC-003`) in `files/service.ts`                  |
| **Pessimistic Locking**     | Lock a DB row upfront so nobody else can touch it until you finish (bad for long human editing sessions).                                    | Deliberately avoided for file editing in favor of optimistic locking  |
| **Idempotency**             | Making the exact same request multiple times produces the exact same result without duplicating side effects.                                | `Idempotency-Key` + unique index in `executions/model.ts`             |
| **Database Index**          | Sorted B-Tree lookup structure that speeds queries from `O(N)` full scan to `O(log N)`.                                                      | Defined in every `*.model.ts`                                         |
| **Compound Index**          | Single index covering 2+ fields together (e.g., `{ userId: 1, idempotencyKey: 1 }`).                                                         | `files/model.ts`, `executions/model.ts`                               |
| **Partial Index**           | Index that only indexes documents matching a filter (e.g., only non-deleted files `deletedAt: null`).                                        | `files/model.ts` (`pathLower` uniqueness)                             |
| **TTL Index**               | MongoDB index that automatically deletes documents once their `expiresAt` date passes.                                                       | `sessions`, `emailtokens`, `executionjobs`                            |
| **Soft Delete**             | Setting `deletedAt = new Date()` instead of immediately removing rows, allowing undo/grace recovery and audit trails.                        | `users`, `projects`, `files` (7-day GDPR grace purge)                 |
| **Connection Pooling**      | Reusing a pool of already-open DB TCP connections instead of reconnecting on every HTTP request.                                             | Managed by Mongoose in `core/db/mongo.ts`                             |
| **CAP Theorem**             | Under a network partition (`P`), a distributed DB trades off strict Consistency (`C`) vs Availability (`A`).                                 | MongoDB Atlas primary writes favor `CP`                               |
| **Replication vs Sharding** | Replication copies the same data for high availability; Sharding splits data across nodes for massive scale.                                 | MongoDB Atlas 3-node replica set                                      |

### C. Security & Authentication Terms

| Term                                   | Plain-English Meaning                                                                                                                                                           | Where in CodeArena                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Authentication vs Authorization**    | **AuthN** = _Who are you?_ (login/JWT). **AuthZ** = _What are you allowed to do?_ (RBAC role / project owner).                                                                  | `requireAuth` vs `requireRole` (`middleware/auth.ts`)                      |
| **JWT (JSON Web Token)**               | Signed token (`header.payload.signature`) carrying claims (`sub`, `role`, `sid`) verifiable without storing the token itself.                                                   | `core/security/tokens.ts` (15m HS256 + `kid`)                              |
| **Opaque Token**                       | Random unguessable byte string (contains zero readable data); validated by hashing and looking up in DB.                                                                        | 7-day refresh tokens & email verify/reset tokens                           |
| **Hashing vs Encryption**              | **Hashing** is one-way (`bcryptjs` for passwords, `SHA-256` for tokens — cannot be reversed). **Encryption** is two-way (`AES-256-GCM` — can be decrypted with the secret key). | `password.ts` + `tokens.ts` (hashing) vs `crypto.ts` (encryption)          |
| **AES-256-GCM (Envelope Encryption)**  | Authenticated symmetric encryption using a 256-bit key, random 12-byte **IV/Nonce**, and 16-byte **AuthTag** (detects tampering!).                                              | `EnvelopeCrypto` in `core/security/crypto.ts` for GitHub/AI keys           |
| **`HttpOnly` / `Secure` / `SameSite`** | Cookie flags: `HttpOnly` blocks JS (`document.cookie`) theft; `Secure` requires HTTPS; `SameSite=Lax` stops cross-site CSRF sending.                                            | Auth cookies in `modules/auth/controller.ts`                               |
| **CORS**                               | Browser security policy controlling which frontend domains can read responses from your API.                                                                                    | `createCorsMiddleware` (`core/security/middleware.ts`)                     |
| **CSRF**                               | Attack where a malicious site tricks your logged-in browser into submitting a state-changing request.                                                                           | Signed double-submit token in `core/security/csrf.ts`                      |
| **XSS**                                | Attack injecting malicious JavaScript into a web page to hijack sessions or steal data.                                                                                         | Defended via `HttpOnly` cookies, CSP (`helmet`), separate `PREVIEW_ORIGIN` |
| **NoSQL Injection**                    | Injecting MongoDB operators like `{"$ne": null}` into JSON inputs to bypass queries.                                                                                            | Blocked globally in `core/security/sanitize.ts` + Zod                      |
| **IDOR**                               | Accessing/modifying another user's resource just by guessing its ID in the URL.                                                                                                 | Blocked by ownership checks (`ownerId === req.auth.userId`)                |
| **Rate Limiting**                      | Capping how many requests an IP/user can make in a time window to stop brute-force & DDoS.                                                                                      | Redis fail-closed `createRateLimiter` (`core/security/rateLimit.ts`)       |
| **RBAC**                               | Role-Based Access Control (`'user'` vs `'admin'`) restricting privileged routes.                                                                                                | `requireRole('admin')` in `middleware/auth.ts`                             |
| **Timing Attack**                      | Inferring secrets (like valid emails or HMAC signatures) by measuring tiny millisecond response differences.                                                                    | `DUMMY_BCRYPT_HASH` (`password.ts`), `crypto.timingSafeEqual` (`csrf.ts`)  |
| **Slowloris**                          | DoS attack keeping HTTP connections open forever by dripping headers 1 byte at a time.                                                                                          | `keepAliveTimeout`/`headersTimeout`/`requestTimeout` in `server.ts`        |
| **Shannon Entropy**                    | Mathematical measure of randomness in a string used to detect high-entropy leaked API keys.                                                                                     | `shared/src/utils/secretScanner.ts`                                        |
| **Audit Log**                          | Append-only tamper-evident record of security-critical actions (logins, token reuse, admin bans).                                                                               | `server/src/core/audit/auditLog.model.ts`                                  |

### D. Architecture, Cloud & Reliability Terms

| Term                                               | Plain-English Meaning                                                                                                                                         | Where in CodeArena                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **Liveness (`/healthz`) vs Readiness (`/readyz`)** | **Liveness**: _"Is the Node process alive?"_ (restarts container if dead). **Readiness**: _"Are MongoDB & Redis reachable so we can safely receive traffic?"_ | `server/src/modules/health/`                                               |
| **Graceful Shutdown**                              | On `SIGTERM`, stop taking new traffic, finish in-flight work, close DB/Redis/sockets cleanly, then exit.                                                      | `server/src/server.ts`                                                     |
| **Fail-Closed vs Fail-Open**                       | Fail-Closed blocks requests when a security check breaks; Fail-Open lets traffic continue gracefully.                                                         | Rate limiter = Fail-Closed (`503`); Email = Graceful Degrade               |
| **Feature Flags**                                  | Boolean config switches enabling/disabling capabilities at runtime without redeploying code.                                                                  | `server/src/config/features.ts` (6 flags)                                  |
| **MicroVM vs Container**                           | Container shares the host Linux kernel (lighter, weaker isolation); MicroVM runs its own kernel via KVM (strong multi-tenant security).                       | Firecracker via `@vercel/sandbox` (`ADR-008`)                              |
| **Monorepo**                                       | Single Git repository hosting multiple tightly related packages (`client`, `server`, `shared`).                                                               | Root `package.json` npm workspaces                                         |
| **CI/CD & Git Hooks**                              | Automated checks and deployments on every push/PR so broken code never hits production.                                                                       | Husky pre-push (typecheck + lint + 115 tests) + Railway/Vercel auto-deploy |

---

## Level 7 — 3-Minute Live Demo Script & Rapid-Fire Questions

### 3-Minute Screen-Share Demo Flow

1. **Open `https://codeorbit-ide.vercel.app`** (15s): Point out the instant-load Cyber Brutalism landing page and live system status.
2. **Open `/api/v1/readyz` in a tab** (15s): Show real JSON `{"status":"ready","dependencies":{"mongo":"up","redis":"up"}}` + inspect `X-Request-Id` and `Helmet` headers in DevTools.
3. **Sign in & Create a React Vite or Python Project** (45s): Show the 17 starter templates, Monaco editor, live Firecracker Ubuntu terminal, and run a command or code snippet.
4. **Show Production Engineering under the Hood** (60s):
   - Open DevTools → Application → Cookies: point out `codeorbit_access` (`HttpOnly`, `SameSite=Lax`) and `codeorbit_csrf` (same-origin via Vercel proxy!).
   - Open `server/src/app.ts`, `server/src/core/http/errorHandler.ts`, and `server/src/core/quota/storageQuota.ts` in VS Code to show clean layered TypeScript + atomic MongoDB quota protection.
5. **Show DSA Practice Judge or Dual AI Panel** (45s): Run a solution against hidden test cases (deterministic verdict) or ask Gemini/Groq to explain a bug.

### Rapid-Fire Interviewer Follow-Ups (1-Sentence Answers)

1. **"How would you scale CodeArena to 100,000 active users?"**
   _Because the API is stateless (sessions in MongoDB, rate limits & Pub/Sub in Redis, user code offloaded to Firecracker microVMs), I can horizontally scale multiple Railway/Kubernetes API replicas behind a load balancer, add the `@socket.io/redis-adapter` for multi-node WebSockets, move execution queuing onto Redis Streams/BullMQ workers, and enable MongoDB read replicas + sharding on `files`/`executionjobs` by `userId`._
2. **"Why didn't you store JWTs in `localStorage`?"**
   _Any XSS vulnerability or compromised third-party script can execute `localStorage.getItem('token')` and exfiltrate credentials; `HttpOnly` cookies paired with signed double-submit CSRF tokens completely eliminate JS token theft._
3. **"What happens if a user uploads a 10MB JSON payload or a ZIP bomb?"**
   _Express rejects JSON bodies over `384kb` with `413 FILE_TOO_LARGE` before any route executes, individual files are capped at `256kb`, total user storage is atomically capped at `25MB` in MongoDB, and `zipSafety.ts` aborts ZIP bombs and `../` Zip-Slip entries before extraction._
4. **"What happens if Redis crashes in production?"**
   _`/api/v1/readyz` immediately flips to `503` so the load balancer stops routing traffic, and security rate limiters fail **closed** (`503 SERVICE_UNAVAILABLE`) so attackers cannot exploit a Redis outage to brute-force logins._
5. **"Why did you build a separate `shared/` package?"**
   _It acts as the single source of truth for Zod schemas, TypeScript DTOs, error codes, and path/secret safety helpers — guaranteeing frontend and backend contracts can never drift out of sync._
6. **"How do you stop an infinite loop like `while(true){}` submitted by a user?"**
   _User code never runs inside Node.js — it runs inside an isolated Firecracker microVM with hard wall-clock execution timeouts (`LIMIT_EXEC_TIMEOUT_SEC=10s`), `256MB` memory ceilings, and `64KB` output truncation._
7. **"How do you prevent a user from reading another user's private project?"**
   _Every repository query scopes by both `_id` and `ownerId: req.auth.userId` (`ProjectOwnershipBridge`), verified by automated negative IDOR tests in Vitest._
8. **"Why separate `app.ts` and `server.ts`?"**
   _`app.ts` constructs the Express app without binding a TCP port, allowing `supertest` to run 115 integration tests concurrently without port conflicts, while `server.ts` owns process lifecycle (`.env`, DB/Redis boot, Slowloris timeouts, reaper, and `SIGTERM` graceful shutdown)._
