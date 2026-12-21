# 02 — CodeOrbit Security Rules & Defense Controls (Phase 0 → Phase 8)

> **Repository:** `surya236-chandra/CodeOrbit` · **Owner:** Surya · **Baseline Source of Truth:** [`PROJECT_PLAN.md`](../PROJECT_PLAN.md) (§13, §15, §16, §18, §21, §22)
> **Rule of Law:** Security controls are **fail-closed** and **never bolted on later**. A phase gate CANNOT pass if any security rule or security test for that phase is failing, skipped, or weakened.
> **Companion Docs:** [01 Architecture](./01-architecture.md) · [03 Graphical Architecture](./03-graphical-architecture.md) · [04 Anti-Hallucination & Instructions](./04-anti-hallucination-instructions.md) · [05 Memory Update & Recall](./05-memory-update-recall.md)

---

## Table of Contents

1. [Non-Negotiable Global Security Invariants](#1-non-negotiable-global-security-invariants)
2. [Trust Boundaries & Honest Threat Model (ADR-008)](#2-trust-boundaries--honest-threat-model-adr-008)
3. [Mandatory PR Security Checklist (§13 Master Control Matrix)](#3-mandatory-pr-security-checklist-13-master-control-matrix)
4. [Phase-by-Phase Security Rules (Phase 0 → Phase 8)](#4-phase-by-phase-security-rules-phase-0--phase-8)
5. [Secrets, Cryptography & PII Redaction Policy](#5-secrets-cryptography--pii-redaction-policy)
6. [Container Sandbox Hardening Specification](#6-container-sandbox-hardening-specification)
7. [Phase-by-Phase Security & Abuse Test Cases](#7-phase-by-phase-security--abuse-test-cases)

---

## 1. Non-Negotiable Global Security Invariants

These 12 rules apply to **every commit in every phase** without exception:

1. **Fail Closed on Security Infrastructure:** If Redis or MongoDB is unreachable, auth checks, rate limiters, quota guards, and sandbox limits MUST return `503 SERVICE_UNAVAILABLE` — never silently allow requests through (`EC-019`, `EC-020`).
2. **Validate Everything With Strict Zod:** Every Express route validates `body`, `params`, and `query` via Zod `.strict()` schemas from `shared/schemas/`. Unknown keys are rejected with `400 VALIDATION_FAILED`.
3. **Strip NoSQL Injection Vectors:** Apply `$` and `.` key stripping (`express-mongo-sanitize` + strict Zod validation) before any MongoDB query. Never interpolate user input into `$where` or raw operators.
4. **Centralized Ownership + 404 Anti-Enumeration:** Every user-owned resource query scopes by `{ _id, ownerId: req.user.id }` via a central ownership helper. Unauthorized cross-user access MUST return `404 NOT_FOUND` (not `403`) so resource existence is never leaked (`EC-008`).
5. **Zero `docker.sock` in the API Process:** The `server/` API container/process NEVER mounts `/var/run/docker.sock` and NEVER spawns Docker CLI commands directly. Only the isolated `runner/` and `terminal-service/` workers invoke Docker, authenticated by `RUNNER_SERVICE_TOKEN` (ADR-004, G5).
6. **Zero Credentials in the Runner:** The `runner/` worker holds ZERO MongoDB URIs, GitHub tokens, AI API keys, or JWT secrets.
7. **Zero Secrets in Code, Logs, URLs, or Client Bundles:** Never log `password`, `token`, `authorization`, `cookie`, `encryptedToken`, or API keys (`EC-156`). Never pass JWTs or reset/verify tokens in URL query parameters to third-party referrers; enforce `gitleaks` in pre-commit and CI.
8. **100% Unit Coverage on Security-Critical Utilities:** `pathSafe()`, auth token/rotation logic, and judge verdict/hidden-test isolation require **100% test coverage** (§14).
9. **SSRF Defense on Outbound Server Fetches:** Any server-side HTTP fetch (webhooks, link checker, AI providers, OAuth) MUST block loopback, link-local, RFC1918 private IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`), enforce explicit timeouts (`AbortController`), and cap redirects.
10. **Strict Per-Route Body Size & Server Timeouts:** Enforce per-route JSON/upload body caps (`413 FILE_TOO_LARGE`) and Node HTTP `headersTimeout` / `requestTimeout` against Slowloris (`EC-153`, `EC-154`).
11. **Feature-Flag Kill Switch:** High-risk surfaces (`FEATURE_EXECUTION`, `FEATURE_TERMINAL`, `FEATURE_AI`, `FEATURE_GITHUB_PUSH`, `FEATURE_EXTENSIONS`, `FEATURE_PREVIEW`) must be immediately disableable via config without code changes (ADR-012).
12. **No Raw Exception Leakage:** Never expose stack traces, Mongoose internals, host filesystem paths, or raw Docker stderr to clients. Always map to the 34 error codes in `shared/constants/errorCodes.js` plus `requestId`.

---

## 2. Trust Boundaries & Honest Threat Model (ADR-008)

| Boundary                                   | Untrusted Side                            | Trusted Side                                | Enforced Control                                                                                                                                                                                         |
| ------------------------------------------ | ----------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TB-1: Browser ↔ API**                    | Public browser / client JS                | `server/` Express API + WS                  | TLS, strict CORS allow-list, Helmet + CSP, HttpOnly/Secure/SameSite cookies, CSRF double-submit token, Zod `.strict()`, tiered rate limits                                                               |
| **TB-2: API ↔ Runner**                     | Signed job payload from API               | `runner/` Docker controller                 | `RUNNER_SERVICE_TOKEN` service auth (never user JWT), narrow internal API, one-way result channel, zero DB/provider secrets in runner                                                                    |
| **TB-3: Runner ↔ Ephemeral Container**     | Untrusted user code / PTY                 | Runner host OS / Docker daemon              | Non-root UID, `--network none`, `--read-only`, size-capped `tmpfs`, `--pids-limit`, `--memory`, `--cpus`, `--cap-drop ALL`, `no-new-privileges`, seccomp default, wall-clock `SIGKILL`, 64 KB output cap |
| **TB-4: App Origin ↔ Preview Origin**      | User-authored HTML/JS preview             | Main CodeOrbit IDE origin (`CLIENT_ORIGIN`) | Separate origin (`PREVIEW_ORIGIN`, e.g., `*.preview.localhost`), `<iframe sandbox>` **without** `allow-same-origin`, strict preview CSP, short-lived signed preview URLs, origin-checked `postMessage`   |
| **TB-5: User Context ↔ AI / Hidden Tests** | Code/README (possible prompt injection)   | AI Gateway + `TestCases` collection         | Delimited data blocks (no autonomous tool execution), explicit allow-list context builder, `TestCases` physically excluded (`select: false`), explicit user consent for `.env`/key files                 |
| **TB-6: User ↔ Admin Plane**               | Regular authenticated user (`role: user`) | Admin routes (`/admin/*`)                   | Backend `requireRole('admin')` middleware, CLI-only admin bootstrap (never a public signup route), mandatory `AuditLogs`, last-admin guard                                                               |

> **Honest Security Disclosure (Required by §13 & ADR-008):** Standard Docker containers (even rootless with `--cap-drop ALL` and seccomp) share the host Linux kernel and are **NOT** a hardened boundary against hostile multi-tenant attackers. Public open sign-ups MUST NOT be enabled on untrusted infrastructure until execution is upgraded to **gVisor (`runsc`)** or **Firecracker microVMs**. Portfolio demos MUST run invite-only / allow-listed with strict quotas.

---

## 3. Mandatory PR Security Checklist (§13 Master Control Matrix)

| Control ID | Control Description                                                                                                             | Owner Phase / Module  | Automated Proof                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------ |
| **SEC-01** | Helmet headers, strict CORS allow-list, CSP (avoid `unsafe-inline`)                                                             | Phase 0 / 1.1 / 8.3   | Integration header & CORS tests (`EC-155`)                                           |
| **SEC-02** | `HttpOnly; Secure; SameSite=Lax` cookies + double-submit CSRF on state-changing routes                                          | Phase 1.2             | Auth CSRF negative tests                                                             |
| **SEC-03** | Argon2id (or bcrypt cost ≥12), password length cap (≤128 chars, no NUL), timing-safe compare                                    | Phase 1.2             | Auth unit tests (`EC-057`)                                                           |
| **SEC-04** | Strict Zod validation on every route (`body`, `params`, `query`), unknown keys rejected                                         | Phase 0+ (all)        | Contract & validation tests                                                          |
| **SEC-05** | NoSQL injection defense (`$` / `.` sanitization + Zod strictness)                                                               | Phase 0+ (all)        | Injection payload integration tests                                                  |
| **SEC-06** | Central ownership helper (`ownerId === req.user.id`) returning `404` on mismatch                                                | Phase 2+ (all)        | Cross-user 404 test suite (`EC-008`)                                                 |
| **SEC-07** | Tiered rate limits (`auth`, `write`, `read`, `execute`, `ai`), login throttling, fail-closed on Redis down                      | Phase 1.2 / 3.3 / 6.2 | Rate-limit + kill-Redis tests (`EC-019`, `EC-058`)                                   |
| **SEC-08** | WebSocket authentication at handshake AND per-room/per-session authorization                                                    | Phase 3.4 / 7.1       | Unauthorized WS handshake/room tests (`EC-026`)                                      |
| **SEC-09** | GitHub OAuth `state` (signed short-lived cookie) + PKCE + webhook HMAC verification + delivery dedupe                           | Phase 5.1             | OAuth state/replay & webhook tests (`EC-059`, `EC-122`)                              |
| **SEC-10** | Encrypted provider credentials (`AES-256-GCM`, `keyVersion`, rotation script)                                                   | Phase 5.1 / 6.2       | Crypto round-trip + key rotation tests (`EC-132`)                                    |
| **SEC-11** | Secret scanner (regex + entropy) blocks git push until explicit override + audit; redacts chat secrets                          | Phase 5.1 / 6.2       | Secret scanner fixture tests (`EC-032`, `EC-130`)                                    |
| **SEC-12** | File & ZIP upload defense: ≤256 KB, UTF-8 text-only (magic-byte/NUL check), ZIP entry count/size/ratio/symlink/traversal limits | Phase 2.1 / 2.2 / 5.1 | `pathSafe` fuzz + zip bomb suite (`EC-005`, `EC-006`, `EC-048`)                      |
| **SEC-13** | SSRF protection on all outbound server fetches                                                                                  | Phase 5.1 / 5.3 / 6.2 | Private-IP/redirect SSRF unit tests                                                  |
| **SEC-14** | Hardened execution & terminal container flags + orphan container reaper                                                         | Phase 3.2 / 7.1       | Sandbox abuse test suite (`EC-010`–`EC-013`)                                         |
| **SEC-15** | Separate-origin `PREVIEW_ORIGIN` + `sandbox` iframe (no `allow-same-origin`) + origin-checked `postMessage`                     | Phase 5.2             | Cross-origin DOM/cookie isolation E2E (`EC-047`)                                     |
| **SEC-16** | Declarative-only extension manifests, permission allow-list, re-consent on permission upgrade, sanitized rendering              | Phase 7.2             | Malicious manifest + XSS + permission tests (`EC-038`, `EC-039`, `EC-135`, `EC-138`) |
| **SEC-17** | Structured Pino logs with strict secret/PII redaction                                                                           | Phase 0 / 8.3         | Log redaction fixture test (`EC-156`)                                                |
| **SEC-18** | Append-only `AuditLogs` for admin, auth reuse, git push overrides, account deletes                                              | Phase 1.2 / 5.1 / 8.1 | Audit presence + secret-absence tests                                                |
| **SEC-19** | CI dependency audit (`npm audit`), committed lockfiles, `gitleaks` pre-commit + CI                                              | Phase 0 / 8.3         | CI pipeline required checks                                                          |
| **SEC-20** | Honest ADR-008 boundary documentation + legal/acceptable-use notice for code execution                                          | Phase 8.3             | Release checklist review                                                             |

---

## 4. Phase-by-Phase Security Rules (Phase 0 → Phase 8)

### Phase 0 — Tooling, Env Validation & Secret Hygiene

- Validate all environment variables via `server/src/config/env.js` using Zod; refuse startup (`exit 1`) if any secret or limit is missing/weak (`EC-051`).
- Commit `.env.example` with placeholders only; add `.env*` to `.gitignore`; enable `gitleaks` in Husky pre-commit and GitHub Actions.
- Configure `pino` logger redaction paths (`req.headers.authorization`, `req.headers.cookie`, `*.password`, `*.token`, `*.apiKey`, `*.secret`, `*.encryptedToken`).
- Enable Helmet, strict environment-specific CORS allow-list (`EC-155`), body size limits (`EC-153`), and HTTP server timeouts (`EC-154`).

### Phase 1 — Authentication, Sessions & Anti-Abuse (`p1-foundation`)

- Hash passwords with **Argon2id** (or bcrypt cost ≥12); cap password length at **128 chars** and reject NUL bytes to prevent hashing DoS (`EC-057`).
- Access JWT TTL = `15 min`; Refresh token TTL = `7 days`, stored **hashed** in `Sessions` with `family` ID (ADR-003, C8).
- **Refresh Reuse Detection:** If a previously rotated refresh token is presented outside the short multi-tab single-flight grace window, immediately revoke the entire `family`, clear cookies, return `401 TOKEN_REUSED`, and write an `AuditLogs` entry (`EC-021`, `EC-022`).
- **Anti-Enumeration:** Registration with an existing email returns the exact same generic response as new registration (send "account already exists" email out-of-band) (`EC-053`). Login returns identical generic errors for wrong email vs wrong password.
- **Email Normalization & Abuse Controls:** Trim + lowercase, store `emailCanonical`, reject mixed-script Unicode homoglyphs (`EC-054`), enforce disposable-email policy (`EC-055`), throttle login by `(IP + email)` with progressive delay and temporary lock (`EC-058`).
- **Single-Use Tokens:** Email verification and password reset tokens are hashed in `EmailTokens`, single-use, TTL-bound; reuse/expiry returns `410 TOKEN_EXPIRED` (`EC-056`). Password reset immediately revokes ALL user sessions (`EC-023`).
- **CSRF Protection:** All cookie-authenticated state-changing endpoints require valid double-submit CSRF header verified against `CSRF_SECRET`.
- **Self-Revoke Guard:** Session management UI highlights current session and requires explicit confirmation before revoking self (`EC-065`).

### Phase 2 — Filesystem Safety, Path Traversal & Quota Integrity (`p2-core-ide`)

- Every file create, rename, move, import, or search MUST pass through central `pathSafe()`:
  - Reject `..`, leading `/` or `\`, Windows drive prefixes, NUL bytes, backslash tricks, trailing dots/spaces, path length >255 / excessive depth (`EC-005`, `EC-069`).
  - Normalize Unicode to **NFC** before uniqueness checks (`EC-070`).
  - Enforce case-insensitive collision rejection (`A.java` vs `a.java` → `409 FILE_EXISTS`, `EC-004`).
  - Reject reserved names: `CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`, `.git`, `node_modules` (`EC-068`).
  - Reject moving a folder into its own descendant (`400 INVALID_MOVE`, `EC-067`).
- **File Content Guard:** Enforce `LIMIT_MAX_FILE_KB=256`, UTF-8 validity, and NUL/magic-byte rejection of binary files (`415 UNSUPPORTED_FILE_TYPE`, `413 FILE_TOO_LARGE`, `EC-006`, `EC-072`).
- **ZIP Import Safety (`EC-048`):** Stream extraction with strict hard caps on entry count, uncompressed total bytes, compression ratio (zip-bomb defense), reject symlinks/hardlinks/device files, run `pathSafe()` on every archive entry, fail with `422 ARCHIVE_REJECTED`.
- **Atomic Quota Guard (`EC-007`):** Guard `storageBytes` with atomic conditional `$inc` (`storageBytes + delta <= quota`) so parallel uploads cannot overshoot quota.
- **ReDoS Defense (`EC-081`):** Project search defaults to literal search; regex mode enforces pattern length cap, safe-regex check, and execution timeout.

### Phase 3 — Sandboxed Execution & Socket Security (`p3-execution`)

- Enforce every container isolation flag listed in [§6 Container Sandbox Hardening Specification](#6-container-sandbox-hardening-specification).
- Build and pass the **Abuse Test Suite FIRST** before enabling Phase 3 Run UI (fork bomb, infinite loop, memory bomb, disk fill, output flood, network egress, `/proc` probing, env leak, symlink escape).
- Never mount `docker.sock` in `server/`; authenticate `server → runner` calls using `RUNNER_SERVICE_TOKEN`.
- Strip host paths from compiler/runtime errors (`EC-017`); replace invalid UTF-8 and strip dangerous ANSI control sequences in non-terminal output (`EC-094`); reject source containing NUL bytes (`EC-095`).
- Enforce Socket.IO handshake JWT/cookie verification AND per-job room ownership authorization (`EC-026`).
- Enforce per-user concurrent execution lock (`LIMIT_CONCURRENT_EXEC_PER_USER=1`) and daily execution quota (`LIMIT_DAILY_EXECUTIONS=100`) in Redis — fail closed if Redis is down (`EC-019`, `EC-102`).

### Phase 4 — Judge Integrity & Hidden Test Isolation (`p4-dsa`)

- Mark hidden `TestCases` input/expectedOutput fields `select: false` in Mongoose and enforce explicit DTO projection so hidden test cases NEVER serialize in public/user endpoints (`EC-036`).
- Stream large test inputs from read-only files mounted into the sandbox — NEVER pass test inputs through shell command-line arguments (`EC-107`).
- Run custom multi-answer **special checkers** inside their own restricted sandbox container (`EC-109`).
- Cap submission code at `64 KB` (`EC-110`), randomize hidden test execution order (`EC-106`), and require `license` metadata on every problem to prevent copyright infringement.

### Phase 5 — GitHub OAuth/Secrets & Live Preview Isolation (`p5-devtools`)

- **OAuth & Webhooks:** Use signed short-lived `state` cookie + PKCE (`EC-059`); enforce unique `accountId` so one GitHub account cannot link to multiple CodeOrbit users (`EC-060`); require verified GitHub email (`EC-061`); verify webhook HMAC signature and dedupe by delivery ID (`EC-122`).
- **Token Encryption:** Encrypt GitHub tokens at rest with `AES-256-GCM`, storing `keyVersion` alongside ciphertext for zero-downtime key rotation (G18).
- **Pre-Push Secret Scanner:** Scan staged diffs using regex + Shannon entropy rules; return `422 SECRET_DETECTED` with masked findings; require explicit user override confirmation logged to `AuditLogs`; **never allow force-push** (`EC-032`).
- **Preview Sandbox (`EC-047`):** Serve previews strictly from `PREVIEW_ORIGIN` (distinct origin from `CLIENT_ORIGIN`), inside `<iframe sandbox="allow-scripts">` (NO `allow-same-origin`, NO `allow-top-navigation`), strict preview CSP, short-lived signed URLs, and strict `event.origin` verification on `postMessage` console bridge.

### Phase 6 — Telemetry Anti-Spoofing & AI Prompt-Injection Defense (`p6-goals-ai`)

- **Heartbeat Anti-Spoofing (`EC-141`, `EC-143`):** Server clamps credited coding time per heartbeat window, dedupes multi-tab windows, and rejects unbounded back-dated heartbeats.
- **AI Allow-List Context Builder (C9, `EC-036`):** Context builder is strictly allow-listed (current selection/file only by default), explicitly excludes `TestCases`, and detects sensitive files (`.env`, private keys, tokens) — returning `403 AI_CONTEXT_DENIED` unless user grants explicit consent.
- **Prompt Injection Containment (`EC-126`, `EC-127`):** Wrap all user code/README snippets inside delimited untrusted data blocks; AI has **zero** autonomous tool execution powers (never auto-edits files or auto-runs terminal commands; all changes go through explicit diff review + `baseVersion` check).
- **BYO Key & Chat Redaction (`EC-130`, `EC-132`):** Validate BYO keys with a cheap probe, store encrypted via AES-256-GCM, never return plaintext keys to the client; detect and redact accidentally pasted API keys before persisting `AIConversations`.

### Phase 7 — Interactive Terminal Isolation & Extension Sandboxing (`p7-terminal-ext`)

- **Terminal Isolation:** PTY runs inside a dedicated ephemeral per-user container (`terminal-service`), NEVER on the API host; default to **no-network / read-only** first, unlocking package-registry allow-list only behind feature flags.
- **Session Hijack & Abuse Prevention (`EC-026`, `EC-027`, `EC-028`):** Cryptographically random unguessable session IDs bound to `req.user.id`; enforce handshake auth + per-session ownership; apply full sandbox abuse suite to terminal containers; enforce 5-min idle & 60-min max lifetime reapers + output backpressure.
- **Declarative-Only Extensions (ADR-007, `EC-038`, `EC-039`):** Zero executable user JS in v1; strict Zod validation of `apiVersion`, schema size, and nesting depth (`EC-137`, `EC-140`); enforce permission allow-list at runtime (`403 PERMISSION_DENIED_EXT`); sanitize all extension names/descriptions/snippets as plain text to prevent XSS (`EC-135`, `EC-088`); auto-disable on permission-escalating updates until user re-consents (`EC-138`); allow moderators to force-disable installed extensions (`EC-139`).

### Phase 8 — Admin Plane, Instant Revocation & Account Purge (`v1.0.0`)

- **Admin Bootstrap (G15):** First admin created ONLY via local CLI seed script — NEVER an HTTP signup or promotion endpoint.
- **Immediate Suspension Enforcement (`EC-024`):** Suspending a user cancels active execution jobs, kills terminal sessions, revokes refresh sessions, and broadcasts a Redis pub/sub event that immediately disconnects live Socket.IO connections; next API call returns `403 ACCOUNT_SUSPENDED`.
- **Last-Admin Lock (`EC-050`):** Transactionally block demoting or suspending the last remaining active admin.
- **Mandatory Admin Audit (`AuditLogs`):** Every admin mutation writes an immutable, secret-free audit record.
- **GDPR Export & Cascade Purge (`EC-025`):** 7-day grace period, then ordered saga deletion retaining only anonymized audit entries.

---

## 5. Secrets, Cryptography & PII Redaction Policy

| Asset                                   | Algorithm / Storage                                                                     | Rotation & Exposure Rule                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| User Passwords                          | Argon2id (or bcrypt cost ≥12)                                                           | Max 128 chars; `select: false`; never returned or logged                                                            |
| Refresh Tokens & Email Tokens           | Cryptographic random ≥256-bit, stored as SHA-256 hash in MongoDB                        | Single-use / rotating; `Sessions.family` revoked on reuse                                                           |
| Access JWTs                             | HS256/RS256 with `kid` header (`15 min` TTL, `30 s` skew leeway)                        | Old `kid` accepted only during TTL window (`EC-063`, `EC-064`)                                                      |
| GitHub OAuth / App Tokens & AI BYO Keys | `AES-256-GCM` with unique IV + auth tag, `keyVersion` field                             | Keys in `ENCRYPTION_KEY_CURRENT` + `ENCRYPTION_KEYS_PREVIOUS`; rotation script re-encrypts old `keyVersion` records |
| Structured Logs (`pino`)                | Redact `password`, `token`, `authorization`, `cookie`, `secret`, `apiKey`, `privateKey` | Verified by automated log-redaction fixture test (`EC-156`)                                                         |
| Git Commits & CI                        | `gitleaks` pre-commit hook + GitHub Actions check                                       | Blocks any committed credential or `.env` file                                                                      |

---

## 6. Container Sandbox Hardening Specification

Every execution container (Phase 3) and terminal workspace container (Phase 7) MUST launch with these baseline Docker flags:

| Flag / Mechanism                        | Required Setting                                                                                 | Threat Mitigated                                      |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `--user`                                | Non-root numeric UID/GID (e.g., `10001:10001`)                                                   | Container root escalation                             |
| `--network`                             | `none` (execution); package-registry allow-list or `none` (terminal)                             | Data exfiltration, SSRF, C2, crypto-mining pools      |
| `--read-only`                           | Root filesystem read-only                                                                        | Persistent binary tampering                           |
| `--tmpfs /workspace`                    | `rw,noexec` (where applicable) or `rw,nosuid,nodev,size=64m`                                     | Disk-fill bombs & setuid binaries                     |
| `--pids-limit`                          | Strict cap (e.g., `64` for run jobs)                                                             | Fork bombs (`EC-013`)                                 |
| `--memory` & `--memory-swap`            | Per-language cap (`256m` default; `512m` JVM), swap disabled (`--memory-swap == --memory`)       | Memory bombs / OOM host starvation (`EC-011`)         |
| `--cpus`                                | Per-language CPU quota (e.g., `0.5`–`1.0`)                                                       | CPU starvation                                        |
| `--cap-drop=ALL`                        | Drop every Linux capability                                                                      | Privilege escalation & kernel attack surface          |
| `--security-opt=no-new-privileges:true` | Prevent setuid/file-cap privilege gain                                                           | Local privilege escalation                            |
| `--security-opt=seccomp=default`        | Docker default (or tighter custom) seccomp profile                                               | Dangerous syscalls                                    |
| Wall-clock watchdog                     | Hard `SIGKILL` at `LIMIT_EXEC_TIMEOUT_SEC` (10 s) for runs; 5 min idle / 60 min max for terminal | Infinite loops & hung containers (`EC-010`, `EC-028`) |
| Output byte cap                         | Runner stream reader aborts & kills container at `LIMIT_OUTPUT_KB` (64 KB)                       | Memory/DB/UI flood (`EC-012`)                         |
| Container labels + reaper               | Unique job label (`codeorbit.jobId`) + startup/cron orphan killer                                | Zombie container leaks (`EC-015`, `EC-158`)           |

---

## 7. Phase-by-Phase Security & Abuse Test Cases

Every test below is mandatory at its corresponding phase gate. Security-critical utility tests MUST hit **100% branch coverage**.

### Phase 0 — Baseline Security Guardrails

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                 | Expected Result                                                                                                |
| ---------------- | -------- | ----------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **TC-SEC-P0-01** | `EC-155` | Integration | `it('EC-155 CORS rejects unlisted origins and allows only configured CLIENT_ORIGIN')`        | Disallowed `Origin` receives no `Access-Control-Allow-Origin` header; Helmet CSP/nosniff/frame headers present |
| **TC-SEC-P0-02** | `EC-153` | Integration | `it('EC-153 oversized JSON request body is rejected with 413 FILE_TOO_LARGE')`               | Payload above route cap rejected before handler runs                                                           |
| **TC-SEC-P0-03** | —        | Integration | `it('NoSQL operator injection payload ($gt/$ne) in query or body is stripped and rejected')` | `{ email: { $ne: null } }` fails Zod validation with `400 VALIDATION_FAILED`                                   |
| **TC-SEC-P0-04** | `EC-156` | Unit        | `it('EC-156 pino logger redacts passwords, cookies, Authorization headers, and API keys')`   | Captured log stream contains `[Redacted]` and zero occurrences of fixture secret strings                       |

### Phase 1 — Authentication & Session Security (`p1-foundation`)

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                                  | Expected Result                                                                                 |
| ---------------- | -------- | ----------- | ------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **TC-SEC-P1-01** | `EC-053` | Integration | `it('EC-053 duplicate email registration returns identical generic response to prevent account enumeration')` | Status code, timing band, and response body match new-account registration                      |
| **TC-SEC-P1-02** | `EC-054` | Unit        | `it('EC-054 email normalizer trims, lowercases, and rejects mixed-script unicode homoglyphs')`                | Cyrillic/Latin spoofed email fails with `400 VALIDATION_FAILED`                                 |
| **TC-SEC-P1-03** | `EC-056` | Integration | `it('EC-056 expired or already-used email verification/reset token returns 410 TOKEN_EXPIRED')`               | Second use of same token fails; cannot reset password twice                                     |
| **TC-SEC-P1-04** | `EC-057` | Unit        | `it('EC-057 password > 128 chars or containing NUL byte is rejected before Argon2id hashing')`                | Immediate `400 VALIDATION_FAILED` (no CPU DoS)                                                  |
| **TC-SEC-P1-05** | `EC-058` | Integration | `it('EC-058 brute-force login attempts trigger per-(IP+email) throttling and 429 RATE_LIMITED')`              | Exceeding threshold returns `429 RATE_LIMITED` with `Retry-After` and generic message           |
| **TC-SEC-P1-06** | `EC-021` | Integration | `it('EC-021 stolen rotated refresh token reuse revokes full session family and writes AuditLogs')`            | `401 TOKEN_REUSED`; victim and attacker refresh cookies both invalidated                        |
| **TC-SEC-P1-07** | `EC-023` | Integration | `it('EC-023 password reset immediately invalidates all active sessions across devices')`                      | Previously valid refresh tokens on other devices return `401 UNAUTHENTICATED`                   |
| **TC-SEC-P1-08** | —        | Integration | `it('cookie-authenticated POST/PATCH/DELETE without valid CSRF token returns 403 FORBIDDEN')`                 | Missing or tampered `X-CSRF-Token` rejected; auth cookies have `HttpOnly; Secure; SameSite=Lax` |

### Phase 2 — Filesystem, Upload & Cross-User Authorization Security (`p2-core-ide`)

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                                            | Expected Result                                                                                                                                                                                  |
| ---------------- | -------- | ----------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **TC-SEC-P2-01** | `EC-005` | Unit (Fuzz) | `it('EC-005 pathSafe rejects traversal, absolute paths, NUL, backslashes, trailing dots, and reserved names')`          | 100% branch coverage across fuzz corpus (`../etc/passwd`, `/etc/shadow`, `a\..\b`, `foo\0.js`, `CON.txt`, `.git/config`, `node_modules/x`, >255 chars) → `400 INVALID_PATH` (`EC-068`, `EC-069`) |
| **TC-SEC-P2-02** | `EC-006` | Integration | `it('EC-006 file upload > 256KB returns 413 FILE_TOO_LARGE and binary/NUL file returns 415 UNSUPPORTED_FILE_TYPE')`     | PNG/EXE disguised as `.js` rejected via magic-byte/NUL check                                                                                                                                     |
| **TC-SEC-P2-03** | `EC-008` | Integration | `it('EC-008 user B accessing, updating, or deleting user A project or file receives 404 NOT_FOUND')`                    | Never returns `403`; zero metadata leaked across users                                                                                                                                           |
| **TC-SEC-P2-04** | `EC-048` | Security    | `it('EC-048 ZIP import rejects zip bombs, excessive entries, symlinks, and traversal paths with 422 ARCHIVE_REJECTED')` | Malicious ZIP fixtures aborted mid-stream with zero files written to DB or disk                                                                                                                  |
| **TC-SEC-P2-05** | `EC-081` | Unit        | `it('EC-081 project search rejects catastrophic backtracking regex patterns (ReDoS)')`                                  | Evil regex `(a+)+$` rejected immediately without hanging event loop                                                                                                                              |

### Phase 3 — Sandbox Abuse Suite & Execution Isolation (`p3-execution`)

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                                    | Expected Result                                                                                                                                  |
| ---------------- | -------- | ----------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **TC-SEC-P3-01** | `EC-010` | Abuse       | `it('EC-010 infinite loop program is SIGKILLed at timeout with verdict TIME_LIMIT and zero leaked containers')` | Killed at 10 s; `docker ps -a` shows 0 leftover containers                                                                                       |
| **TC-SEC-P3-02** | `EC-011` | Abuse       | `it('EC-011 memory bomb allocating beyond language cgroup cap terminates with MEMORY_LIMIT')`                   | Container OOM-killed cleanly; host unaffected                                                                                                    |
| **TC-SEC-P3-03** | `EC-012` | Abuse       | `it('EC-012 stdout/stderr output flood stops at 64KB cap, kills container, and sets OUTPUT_LIMIT')`             | Stored output ≤64 KB + `[output truncated]`                                                                                                      |
| **TC-SEC-P3-04** | `EC-013` | Abuse       | `it('EC-013 fork bomb is contained by --pids-limit and returns RUNTIME_ERROR without host impact')`             | PID limit caps spawned processes; container cleanly removed                                                                                      |
| **TC-SEC-P3-05** | —        | Abuse       | `it('sandbox blocks outbound network egress, host /proc probing, disk fill, env leakage, and symlink escape')`  | Socket connect fails (`--network none`), `env` contains zero API/DB secrets, tmpfs fill stops at size cap, `/etc/shadow` & host root unreachable |
| **TC-SEC-P3-06** | `EC-026` | Security    | `it('EC-026 unauthenticated WS client or user B subscribing to user A job room is rejected')`                   | Handshake rejected or room join denied with zero output streamed                                                                                 |
| **TC-SEC-P3-07** | —        | Integration | `it('runner internal API rejects requests without valid RUNNER_SERVICE_TOKEN')`                                 | User JWT or missing service token receives `401 UNAUTHENTICATED`                                                                                 |
| **TC-SEC-P3-08** | `EC-094` | Unit        | `it('EC-094 non-terminal output sanitizes invalid UTF-8 and dangerous ANSI escape sequences')`                  | Terminal escape injection neutralized cleanly (`EC-095` NUL source rejected)                                                                     |

### Phase 4 — Judge & Hidden Test Security (`p4-dsa`)

| Test ID          | EC Ref   | Layer    | Target Test Name & Assertion                                                                                      | Expected Result                                                             |
| ---------------- | -------- | -------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **TC-SEC-P4-01** | `EC-036` | Security | `it('EC-036 user cannot extract hidden TestCases via problem endpoints, submission details, or error messages')`  | Hidden inputs/expected outputs never present in HTTP responses or WS events |
| **TC-SEC-P4-02** | `EC-107` | Security | `it('EC-107 test input containing shell metacharacters ($(whoami), ; rm -rf) is streamed via file stdin safely')` | Zero command injection in runner                                            |
| **TC-SEC-P4-03** | `EC-109` | Abuse    | `it('EC-109 malicious or crashing special checker is isolated inside sandbox container')`                         | Checker respects CPU/memory/timeout/no-network caps                         |

### Phase 5 — GitHub Security, SSRF & Preview Isolation (`p5-devtools`)

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                                        | Expected Result                                                                                                     |
| ---------------- | -------- | ----------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **TC-SEC-P5-01** | `EC-059` | Security    | `it('EC-059 GitHub OAuth callback with missing, tampered, or replayed state cookie aborts and audits')`             | Rejected before token exchange; `AuditLogs` entry recorded                                                          |
| **TC-SEC-P5-02** | `EC-060` | Integration | `it('EC-060 linking a GitHub account already bound to another user is refused')`                                    | Returns typed conflict without overwriting existing owner's link (`EC-061` unverified email blocked)                |
| **TC-SEC-P5-03** | `EC-032` | Unit/Int    | `it('EC-032 pre-push secret scanner detects AWS/GitHub/JWT/high-entropy keys and blocks with 422 SECRET_DETECTED')` | Findings masked in UI; override requires explicit confirmation + writes `AuditLogs`                                 |
| **TC-SEC-P5-04** | `EC-122` | Integration | `it('EC-122 GitHub webhook rejects forged HMAC signature and deduplicates replayed delivery IDs')`                  | Invalid signature → `401`; replayed `X-GitHub-Delivery` ignored idempotently                                        |
| **TC-SEC-P5-05** | `EC-047` | E2E/Sec     | `it('EC-047 preview iframe script attempting document.cookie, localStorage, or parent DOM access is blocked')`      | Separate `PREVIEW_ORIGIN` + sandbox throws `SecurityError`; spoofed `postMessage` origin ignored                    |
| **TC-SEC-P5-06** | —        | Unit        | `it('SSRF guard blocks 127.0.0.1, 169.254.169.254, RFC1918 IPs, IPv6 ::1, and redirect-to-private-IP')`             | Outbound fetcher throws SSRF security error before opening socket                                                   |
| **TC-SEC-P5-07** | —        | Unit        | `it('AES-256-GCM credential helper encrypts with keyVersion and decrypts cleanly after key rotation')`              | Ciphertext fails tamper test (modified auth tag rejected); old `keyVersion` decrypts via `ENCRYPTION_KEYS_PREVIOUS` |

### Phase 6 — AI Context Boundary & Prompt-Injection Security (`p6-goals-ai`)

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                                        | Expected Result                                                                         |
| ---------------- | -------- | ----------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **TC-SEC-P6-01** | `EC-036` | Security    | `it('EC-036 AI assistant invoked inside DSA practice workspace never receives hidden TestCases in prompt payload')` | Mocked AI provider payload inspected → zero hidden test strings present                 |
| **TC-SEC-P6-02** | —        | Integration | `it('AI request referencing .env or private key file returns 403 AI_CONTEXT_DENIED without explicit consent')`      | Sensitive file blocked until explicit user approval flag sent                           |
| **TC-SEC-P6-03** | `EC-126` | Security    | `it('EC-126 prompt injection inside code comments cannot trigger file writes, git push, or shell execution')`       | Context is delimited text only; AI gateway exposes zero auto-execution tools (`EC-127`) |
| **TC-SEC-P6-04** | `EC-130` | Unit/Int    | `it('EC-130 API key pasted in AI chat message is detected, warned, and redacted before MongoDB persistence')`       | Stored `AIConversations` document contains redacted placeholder                         |
| **TC-SEC-P6-05** | `EC-132` | Integration | `it('EC-132 BYO AI key is encrypted at rest and never returned in settings or provider GET responses')`             | Response returns masked indicator (`configured: true`) only                             |
| **TC-SEC-P6-06** | `EC-141` | Integration | `it('EC-141 spoofed high-frequency or back-dated coding heartbeats are clamped by server')`                         | Credited time cannot exceed elapsed real wall-clock window (`EC-143`)                   |

### Phase 7 — Terminal & Extension Security (`p7-terminal-ext`)

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                                     | Expected Result                                                                                        |
| ---------------- | -------- | ----------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **TC-SEC-P7-01** | `EC-026` | Security    | `it('EC-026 user B cannot attach to user A terminal sessionId via Socket.IO even if ID is known')`               | Handshake/join rejected; unguessable CSPRNG session IDs verified                                       |
| **TC-SEC-P7-02** | —        | Abuse       | `it('terminal container passes full Phase 3 abuse suite (fork bomb, OOM, egress block, host FS escape)')`        | Host untouched; container reaped cleanly on idle/max-lifetime expiry                                   |
| **TC-SEC-P7-03** | `EC-135` | Security    | `it('EC-135 malicious extension manifest with <script> in name, description, or snippet renders as inert text')` | Zero script execution in React UI or Monaco snippet insertion (`EC-088` invalid theme rejected)        |
| **TC-SEC-P7-04** | `EC-039` | Integration | `it('EC-039 extension attempting undeclared capability is blocked with 403 PERMISSION_DENIED_EXT and logged')`   | Host runtime enforces strict permission allow-list                                                     |
| **TC-SEC-P7-05** | `EC-138` | Integration | `it('EC-138 extension update requesting new permissions auto-disables until user re-consents')`                  | Upgraded version stays inactive until explicit re-consent; moderator removal force-disables (`EC-139`) |

### Phase 8 — Admin Authorization & Production Hardening (`v1.0.0`)

| Test ID          | EC Ref   | Layer       | Target Test Name & Assertion                                                                                                  | Expected Result                                                                       |
| ---------------- | -------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **TC-SEC-P8-01** | —        | Security    | `it('non-admin user calling any /api/v1/admin/* endpoint receives 403 FORBIDDEN')`                                            | Tested across all admin routes; no public admin bootstrap route exists                |
| **TC-SEC-P8-02** | `EC-024` | Integration | `it('EC-024 suspending a user revokes sessions, cancels active jobs, drops live sockets, and returns 403 ACCOUNT_SUSPENDED')` | Active socket receives forced disconnect via Redis pub/sub; immediate API call denied |
| **TC-SEC-P8-03** | —        | Security    | `it('every admin mutation creates an append-only AuditLogs record free of secrets')`                                          | Audit log captures `actorId`, `action`, `resourceId`, `ip`, `timestamp`               |
| **TC-SEC-P8-04** | —        | CI / Audit  | `it('npm audit reports zero critical/high unaddressed vulnerabilities and gitleaks passes full git history')`                 | CI security stage green before tagging `v1.0.0`                                       |
