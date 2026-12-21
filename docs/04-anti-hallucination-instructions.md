# 04 — Anti-Hallucination & Strict Instruction-Following Protocol (Phase 0 → Phase 8)

> **Repository:** `surya236-chandra/CodeOrbit` · **Owner:** Surya · **Baseline Source of Truth:** [`PROJECT_PLAN.md`](../PROJECT_PLAN.md)
> **Purpose:** Hard operational rules for every AI coding agent and contributor working on CodeOrbit. **Zero guessing, zero fabricated APIs/data/tests, strict phase-by-phase execution per instructions.**
> **Companion Docs:** [01 Architecture](./01-architecture.md) · [02 Security Rules](./02-security-rules.md) · [03 Graphical Architecture](./03-graphical-architecture.md) · [05 Memory Update & Recall](./05-memory-update-recall.md)

---

## Table of Contents

1. [Source-of-Truth Precedence Hierarchy](#1-source-of-truth-precedence-hierarchy)
2. [The 10 Absolute Anti-Hallucination Laws (AH-01 → AH-10)](#2-the-10-absolute-anti-hallucination-laws-ah-01--ah-10)
3. [Strict Instruction-Following Execution Workflow](#3-strict-instruction-following-execution-workflow)
4. [Forbidden Anti-Patterns & Red Flags](#4-forbidden-anti-patterns--red-flags)
5. [Phase-by-Phase Anti-Hallucination Guardrails (Phase 0 → Phase 8)](#5-phase-by-phase-anti-hallucination-guardrails-phase-0--phase-8)
6. [Phase-by-Phase Anti-Hallucination & Spec-Compliance Test Cases](#6-phase-by-phase-anti-hallucination--spec-compliance-test-cases)

---

## 1. Source-of-Truth Precedence Hierarchy

Whenever two statements appear to conflict, resolve strictly in this order — **never invent a compromise from memory**:

| Priority            | Authority                                                                         | Governing Rule                                                                                                                                                                                                         |
| ------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1 (Highest)**     | **Explicit User Instruction** (current prompt from Surya)                         | Direct scope, overrides, or explicit architectural decisions made by Surya in the active session (must then be recorded in the Decision Log & Memory Note).                                                            |
| **2**               | **Verified Workspace State** (`git status`, files read on disk, live test output) | Only files, exports, packages, routes, and passing tests **actually observed** in the current checkout are real. Memory never overrides disk truth.                                                                    |
| **3**               | **[`PROJECT_PLAN.md`](../PROJECT_PLAN.md)**                                       | Master plan of record. Explicitly overrides `CodeOrbit_IDE.pdf` on every conflict (`C1–C10`, §4).                                                                                                                      |
| **4**               | **Companion Specs (`docs/01`–`05`)**                                              | Derived operational guides aligned to `PROJECT_PLAN.md`. Must be updated whenever `PROJECT_PLAN.md` changes.                                                                                                           |
| **5 (Not in Repo)** | `CodeOrbit_IDE.pdf`                                                               | Referenced by `PROJECT_PLAN.md` but **NOT committed in this repository**. **NEVER** claim to have read `CodeOrbit_IDE.pdf` directly or fabricate details from it that are not explicitly written in `PROJECT_PLAN.md`. |

---

## 2. The 10 Absolute Anti-Hallucination Laws (AH-01 → AH-10)

| Law ID    | Rule                                          | Mandatory Verification Action                                                                                                                                                                                                                                                                    |
| --------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **AH-01** | **Verify Before Referencing**                 | Never cite a file path, function, schema, route, or npm package without first checking it exists on disk or in `package.json`.                                                                                                                                                                   |
| **AH-02** | **Canonical Vocabulary Only**                 | Use ONLY the 34 error codes (`PROJECT_PLAN.md` §22), 8 judge verdicts (§22), 24 collections (§10), 6 feature flags (§18), and env var names (§18). Never invent ad-hoc error strings (`'BAD_REQ'`, `'ERR_404'`). New additions require an ADR update first.                                      |
| **AH-03** | **Never Fake Green Tests or Suppress Errors** | Never claim tests pass unless you executed them and observed exit code `0`. Never weaken assertions, skip failing tests (`.skip`), or add `eslint-disable` / `@ts-ignore` / empty `catch {}` to force green (§3.2, spec rule 15).                                                                |
| **AH-04** | **Zero Hardcoded or Fabricated Data**         | Never hardcode fake dashboard numbers, dummy streaks, mock solved counts, or pre-marked "available" languages. Dashboard widgets show honest empty states until real DB modules land (Phase 1.4, §7). Languages become `available` ONLY after real `verify()` smoke tests pass (Phase 3.1).      |
| **AH-05** | **Strict Phase & Gate Discipline**            | Work **one module at a time** in phase order (`Phase 0 → 8`). Never start Phase N+1 until Phase N's Gate checklist is green and tagged. Never move Phase 7 Terminal into Phase 3 (C1). Never build v1 Non-Goals (real-time collab, VS Code `.vsix` extensions, paid billing, mobile native).     |
| **AH-06** | **Enforce 9-Step Module Loop & 3-Fix Cap**    | Follow `SLICE → CONTRACT → TEST-FIRST → BUILD → VERIFY → HARDEN → GATE → FREEZE → RETRO` (§3.1). Inside `BUILD`, cap retries at **3 fix iterations** (§3.2). After 3 failures: STOP, revert/stash to last green state, re-read the contract, and examine the design instead of guessing patches. |
| **AH-07** | **Ask Instead of Guessing Open Decisions**    | When an unresolved project decision blocks implementation (e.g., TS vs JS in ADR-002, prod email provider Resend vs Brevo, deployment host), **stop and ask Surya** — never silently invent a decision and pretend it was approved.                                                              |
| **AH-08** | **Honest Security & Capability Reporting**    | Never claim Docker containers are safe for hostile public multi-tenant execution (ADR-008 requires documenting gVisor/Firecracker upgrade path). Never hide a failing dependency, skipped check, or Windows/WSL2 limitation (G6).                                                                |
| **AH-09** | **Original Content & Licensing Only**         | Never copy copyrighted DSA problem statements (e.g., LeetCode) or scrape full third-party docs. Problems require original/licensed text + mandatory `license` field (Phase 4.1); Docs Hub stores links + short original summaries only (Phase 5.3).                                              |
| **AH-10** | **Evidence-Backed Completion Claims**         | Every PR or session summary MUST report exact modified file paths, exact commands run, observed pass/fail counts, covered `EC-XXX` IDs, and explicit `handled / partial / deferred` status in `docs/edge-cases.md` (§21.4). Never say "should work" or "verified mentally".                      |

---

## 3. Strict Instruction-Following Execution Workflow

Execute this 4-stage checklist on **every single coding task**:

### Stage A — Pre-Task Grounding (Before Writing Any Code)

1. Read [`docs/05-memory-update-recall.md`](./05-memory-update-recall.md) to load exact current phase, last green tag, and open decisions.
2. Read the exact module section in [`PROJECT_PLAN.md`](../PROJECT_PLAN.md) (§12), its architecture rules ([`01-architecture.md`](./01-architecture.md)), and its security rules ([`02-security-rules.md`](./02-security-rules.md)).
3. Confirm the **previous phase/module Gate is green** (`git tag -l`, `git status`, `PROJECT_PLAN.md` §20).
4. List the exact `EC-XXX` edge-case IDs owned by this module from `PROJECT_PLAN.md` §15 and §21.
5. Verify no open decision blocks this module; if one does, ask Surya first.

### Stage B — Contract & Test-First Execution (Module Loop Steps 1–4)

1. **Slice:** Define the smallest end-to-end vertical slice (`DB → API → UI`).
2. **Contract First:** Write Zod schemas (`shared/schemas/`), error codes (`shared/constants/errorCodes.js`), API contract, and UI error copy (`client/src/copy/errors.js`) BEFORE business logic.
3. **Test-First:** Write failing Vitest unit + Supertest integration + named `it('EC-XXX ...')` tests BEFORE writing implementation code.
4. **Thin Build:** Implement minimum clean code strictly adhering to `routes → controller → service → repository → model` and `TanStack Query vs Redux Toolkit` rules. Track fix count (`1/3`, `2/3`, `3/3` → hard stop & design review if still failing).

### Stage C — Verification & Hardening (Module Loop Steps 5–7)

1. Run actual commands: `lint`, `typecheck`, `unit`, `integration`, `build` (plus abuse/E2E/a11y where required by the phase).
2. Walk every `EC-XXX` row for the module and verify each has a passing named test.
3. Walk every applicable control in [`02-security-rules.md`](./02-security-rules.md) §3.
4. Confirm **zero** `eslint-disable`, `@ts-ignore`, `.skip`, `.only`, hardcoded limits, or fake stats exist in `git diff`.

### Stage D — Freeze, Retro & Memory Sync (Module Loop Steps 8–9)

1. Update `PROJECT_PLAN.md` §20 (Progress tracker & Decision log), §21.4 edge-case counts, and `docs/edge-cases.md`.
2. Update [`docs/05-memory-update-recall.md`](./05-memory-update-recall.md) with exact commit hash, tag, test evidence, and next active module.
3. Never push to `origin` unless Surya explicitly requests a push.

---

## 4. Forbidden Anti-Patterns & Red Flags

Immediately **halt and correct** if any of these patterns appear during implementation or review:

| Red Flag                                                            | Why It Violates Instructions                            | Required Correction                                                      |
| ------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------ |
| Hardcoded quota (`if (size > 256000)`)                              | Violates ADR-011 (all limits from validated env/config) | Read `limits.maxFileKb` from `server/src/config/limits.js`               |
| Inline error string (`res.status(400).json({ error: 'bad path' })`) | Violates §7.5 & §22 single error catalogue              | Throw `new AppError('INVALID_PATH', 400, ...)`                           |
| Returning `403` for another user's project/file                     | Violates §11 & `EC-008` anti-enumeration policy         | Return `404 NOT_FOUND` via central ownership repository helper           |
| Importing another module's `model.js` or `repository.js`            | Violates §3.3 & §7 layering contract                    | Import exported service from `<module>/index.js` only                    |
| Storing fetched projects/files/problems in Redux                    | Violates §8 state ownership rule                        | Store server entities exclusively in TanStack Query                      |
| Using `docker` CLI or mounting `docker.sock` in `server/`           | Violates ADR-004 & Gap G5                               | Dispatch jobs exclusively via `runner/` service + `RUNNER_SERVICE_TOKEN` |
| Putting BullMQ / job queue on Upstash Free                          | Violates Conflict C7 & ADR-005                          | Use local Docker Redis for queues/locks                                  |
| Returning `TestCases` in problem detail or AI context               | Violates Conflict C9 & `EC-036`                         | Keep hidden fields `select: false` + AI allow-list test                  |
| Enabling interactive terminal in Phase 3                            | Violates Conflict C1                                    | Defer terminal to Phase 7 behind `FEATURE_TERMINAL`                      |
| Enabling arbitrary JS code in v1 extensions                         | Violates ADR-007 & Phase 7.2                            | Declarative JSON manifests only in v1                                    |
| Auto-applying AI diff without `baseVersion` check                   | Violates `EC-037` & `EC-128`                            | Require user diff approval + re-validate `baseVersion`                   |
| Claiming "all tests pass" without running them                      | Violates AH-03 & AH-10                                  | Run the test runner and report exact command + output                    |

---

## 5. Phase-by-Phase Anti-Hallucination Guardrails (Phase 0 → Phase 8)

| Phase       | High-Risk Hallucination Traps to Prevent                                                                                                                                                                 | Mandatory Grounding Check                                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 0** | Inventing scripts/dependencies not in `package.json`; skipping fail-fast Zod env check; assuming Linux commands work identically on Windows without `.gitattributes` / WSL2 notes                        | Run clean-clone verification (`npm ci`, `docker compose up -d`, `npm test`) before closing Phase 0                                                                          |
| **Phase 1** | Hardcoding fake dashboard counters ("12 projects", "5-day streak") before Phases 2/4/6 exist; silently guessing TS vs JS (ADR-002); returning user-exists hints on signup                                | Confirm ADR-002 decision with Surya; verify Dashboard renders real empty states only; verify `EC-053` generic registration                                                  |
| **Phase 2** | Skipping `baseVersion` optimistic concurrency and silently last-write-wins overwriting files; ignoring Windows reserved names (`CON`, `NUL`) or NFD/NFC unicode duplicates; skipping Monaco worker setup | Fuzz `pathSafe()` before routes; test `409 VERSION_CONFLICT`; test Playwright offline toggle (`EC-001`)                                                                     |
| **Phase 3** | Mounting `docker.sock` in `server/`; marking Python/Java/C++ "available" without running `verify()`; shipping Run UI before the sandbox abuse suite passes; pulling interactive terminal into Phase 3    | Run abuse suite FIRST; inspect `docker ps -a` = 0 leaked containers; confirm `GET /languages` reflects real `verifiedAt`                                                    |
| **Phase 4** | Copying LeetCode problem statements; returning hidden `TestCases` in API responses; passing test stdin via shell args; blaming runner crashes on user code as `RUNTIME_ERROR`                            | Assert mandatory `license` on every problem seed; run contract snapshot test for `EC-036`; assert `INTERNAL_EXECUTION_ERROR` retries once                                   |
| **Phase 5** | Running `git` commands directly on API host without Workspace Sync; allowing `git push --force`; serving preview on same origin as IDE or with `allow-same-origin`; scraping third-party docs text       | Verify git runs inside runner workspace; assert `422 SECRET_DETECTED`; run cross-origin cookie/DOM access failure test (`EC-047`)                                           |
| **Phase 6** | Using manual `+ 86400000 ms` math instead of IANA timezone library (breaks on DST); letting AI read `TestCases` or `.env` silently; letting AI crash break the editor                                    | Run table-driven 23h/25h DST fixtures (`EC-041`); run AI hidden-test leakage test (`EC-036`); test full IDE usability with `FEATURE_AI=false`                               |
| **Phase 7** | Running `node-pty` directly on host OS instead of isolated per-user container; allowing arbitrary JS execution in v1 extensions; forgetting 1-container / 3-shell cap (C4)                               | Reuse full Phase 3 abuse suite on terminal container; reject executable code in extension manifests; test idle & max-lifetime reapers                                       |
| **Phase 8** | Exposing a public "create admin" HTTP route; forgetting to kill active sockets when suspending a user; skipping `mongodump` restore drill; claiming Docker is hostile multi-tenant safe                  | Verify admin bootstrap is CLI-only; verify Redis pub/sub socket disconnect (`EC-024`); execute actual `restore:test` drill (`EC-151`); verify honest ADR-008 README section |

---

## 6. Phase-by-Phase Anti-Hallucination & Spec-Compliance Test Cases

These automated governance, static-analysis, and contract tests ensure no agent or developer drifts from `PROJECT_PLAN.md` or hallucinates unverified behavior.

### Phase 0 — Tooling, Env & Canonical Constants Guard

| Test ID         | Rule / EC Ref | Layer         | Target Test Name & Assertion                                                                                  | Expected Result                                                                   |
| --------------- | ------------- | ------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **TC-AH-P0-01** | `AH-02`       | Contract      | `it('shared/constants/errorCodes.js contains the exact 34 error codes and 8 verdicts from PROJECT_PLAN §22')` | Exact key + HTTP status parity; zero undocumented ad-hoc codes                    |
| **TC-AH-P0-02** | `AH-03`       | Static / CI   | `it('CI fails if eslint-disable, @ts-ignore, .only, or undocumented .skip appears in committed code')`        | Prevents suppressing linters or bypassing failing tests                           |
| **TC-AH-P0-03** | `AH-05`       | Static / Arch | `it('all 6 FEATURE_* flags and 10 LIMIT_* defaults in config match PROJECT_PLAN §18')`                        | Config keys and defaults match spec verbatim; fail-fast on missing env (`EC-051`) |
| **TC-AH-P0-04** | `AH-01`       | Docs / CI     | `it('every file path referenced in docs/ exists on disk (or is explicitly labeled Planned Target)')`          | Prevents hallucinated file references in documentation                            |

### Phase 1 — Honest UI States & Strict Auth Contract (`p1-foundation`)

| Test ID         | Rule / EC Ref | Layer        | Target Test Name & Assertion                                                                  | Expected Result                                                                                                |
| --------------- | ------------- | ------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **TC-AH-P1-01** | `AH-04`       | Component    | `it('Phase 1 Dashboard renders strictly API-backed data and zero hardcoded numeric metrics')` | New user dashboard displays empty states; mocking `[]` renders `0`, never fake placeholder counts              |
| **TC-AH-P1-02** | `AH-02`       | Contract     | `it('every auth error response maps to canonical §22 error codes with requestId envelope')`   | Zero raw Mongoose/JWT exception strings in HTTP response bodies                                                |
| **TC-AH-P1-03** | `AH-06`       | Process Gate | `it('Phase 1 gate verifies all Phase 1 EC-XXX tests exist by exact ID in test files')`        | Automated grep verifies `EC-021`, `EC-022`, `EC-023`, `EC-053`–`EC-058`, `EC-062`–`EC-065`, `EC-087`, `EC-092` |

### Phase 2 — Real Concurrency, Copy Externalization & Boundary Enforcement (`p2-core-ide`)

| Test ID         | Rule / EC Ref | Layer         | Target Test Name & Assertion                                                                                       | Expected Result                                                             |
| --------------- | ------------- | ------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **TC-AH-P2-01** | `AH-02`       | Static        | `it('UI error messages resolve through client/src/copy/errors.js keyed by §22 error codes, not hardcoded inline')` | Ensures §21.4 item 3 compliance across all Phase 2 screens                  |
| **TC-AH-P2-02** | `AH-05`       | Static / Lint | `it('no client feature imports another feature directly and Redux store contains zero server entities')`           | Enforces §8 frontend isolation rules                                        |
| **TC-AH-P2-03** | `AH-04`       | Integration   | `it('file quota and max-file checks read live limits from config/limits.js rather than hardcoded literals')`       | Lowering `LIMIT_MAX_FILE_KB` in test env immediately enforces new threshold |

### Phase 3 — Verified Runtimes & Runner Isolation Verification (`p3-execution`)

| Test ID         | Rule / EC Ref | Layer        | Target Test Name & Assertion                                                                                             | Expected Result                                                             |
| --------------- | ------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **TC-AH-P3-01** | `AH-04`       | Integration  | `it('unverified language in Languages collection is never reported available until verify() smoke test succeeds')`       | Prevents claiming runtime support that is not installed/verified (`EC-016`) |
| **TC-AH-P3-02** | `AH-05`       | Static / Sec | `it('server/ workspace contains zero imports of dockerode/docker CLI and compose never mounts docker.sock into server')` | Automated check guarantees ADR-004 & Gap G5 compliance                      |
| **TC-AH-P3-03** | `AH-05`       | Scope Guard  | `it('Phase 3 execution endpoints reject interactive/PTY flags and keep terminal deferred to Phase 7 (C1)')`              | Prevents scope creep & conflict regression                                  |

### Phase 4 — Content Licensing & Hidden Test Non-Leakage (`p4-dsa`)

| Test ID         | Rule / EC Ref | Layer       | Target Test Name & Assertion                                                                                         | Expected Result                                     |
| --------------- | ------------- | ----------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **TC-AH-P4-01** | `AH-09`       | Seed / Unit | `it('every seeded problem in server/seeds/problems/ has non-empty original license metadata and >= 1 test case')`    | Blocks unlicensed or incomplete problem seeds       |
| **TC-AH-P4-02** | `AH-02`       | Contract    | `it('all judge submission verdicts strictly belong to the 8 canonical verdicts in PROJECT_PLAN §22')`                | Rejects non-canonical verdict labels                |
| **TC-AH-P4-03** | `AH-08`       | Integration | `it('runner infrastructure fault produces INTERNAL_EXECUTION_ERROR and auto-retries once rather than blaming user')` | Guarantees honest system-fault reporting (`EC-015`) |

### Phase 5 — Honest Git Operations, Preview Origin & Docs Attribution (`p5-devtools`)

| Test ID         | Rule / EC Ref | Layer        | Target Test Name & Assertion                                                                                         | Expected Result                                                                    |
| --------------- | ------------- | ------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **TC-AH-P5-01** | `AH-05`       | Static / Int | `it('github module never invokes --force or --force-with-lease and requires explicit push confirmation token')`      | Prevents silent destructive git operations                                         |
| **TC-AH-P5-02** | `AH-09`       | Seed / Unit  | `it('docs-hub catalog entries contain only title, external URL, and short original summary (no scraped full docs)')` | Enforces copyright & attribution rule (Phase 5.3)                                  |
| **TC-AH-P5-03** | `AH-08`       | Integration  | `it('live preview fails closed if PREVIEW_ORIGIN matches CLIENT_ORIGIN')`                                            | Startup/config check prevents accidental same-origin preview deployment (`EC-047`) |

### Phase 6 — Real Timezone Math & Honest AI Degradation (`p6-goals-ai`)

| Test ID         | Rule / EC Ref | Layer       | Target Test Name & Assertion                                                                                             | Expected Result                                                  |
| --------------- | ------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| **TC-AH-P6-01** | `AH-04`       | Integration | `it('with FEATURE_AI=false, all editor, file, execution, practice, and goal flows pass 100% E2E')`                       | Proves IDE never depends on AI availability (`EC-034`)           |
| **TC-AH-P6-02** | `AH-02`       | Unit        | `it('AI response parser rejects hallucinated file paths not belonging to active project before offering diff apply')`    | Prevents AI from proposing edits to nonexistent files (`EC-037`) |
| **TC-AH-P6-03** | `AH-05`       | Unit        | `it('goals streak calculator uses IANA timezone library and passes spring-forward (23h) and fall-back (25h) DST tests')` | Eliminates naive 24h millisecond hallucination (`EC-041`)        |

### Phase 7 — Declarative Extension Boundary & Terminal Scope (`p7-terminal-ext`)

| Test ID         | Rule / EC Ref | Layer        | Target Test Name & Assertion                                                                                    | Expected Result                                 |
| --------------- | ------------- | ------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| **TC-AH-P7-01** | `AH-05`       | Unit         | `it('extension validator rejects any manifest containing script/main/eval/executable entries in v1 (ADR-007)')` | Guarantees strictly declarative extensions only |
| **TC-AH-P7-02** | `AH-05`       | Static / Int | `it('terminal-service never spawns host shell outside isolated workspace container')`                           | Guarantees container boundary for `node-pty`    |

### Phase 8 — Release Truthfulness, Edge-Case Audit & Honest Security Docs (`v1.0.0`)

| Test ID         | Rule / EC Ref | Layer        | Target Test Name & Assertion                                                                                                  | Expected Result                                                  |
| --------------- | ------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **TC-AH-P8-01** | `AH-10`       | Audit / CI   | `it('every EC-001 through EC-160 row in docs/edge-cases.md maps to a real test file path and honest status')`                 | Zero broken links or unverified "handled" claims in §21.4 ledger |
| **TC-AH-P8-02** | `AH-08`       | Docs / Audit | `it('README.md explicitly states ADR-008 Docker boundary limits and gVisor/Firecracker upgrade path')`                        | Prevents overclaiming multi-tenant security                      |
| **TC-AH-P8-03** | `AH-10`       | Release Gate | `it('fresh clone on clean environment passes npm ci, compose up, migrations, seed, tests, and build with zero manual hacks')` | Verifies Definition of Done (§19) end-to-end                     |
