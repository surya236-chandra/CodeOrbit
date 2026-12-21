# 03 — CodeOrbit Graphical Architecture, Diagrams & Visual Flows (Phase 0 → Phase 8)

> **Repository:** `surya236-chandra/CodeOrbit` · **Owner:** Surya · **Baseline Source of Truth:** [`PROJECT_PLAN.md`](../PROJECT_PLAN.md)
> **Image Assets:** 6 verified vector SVG diagrams stored in [`docs/images/`](./images/) (zero AI text hallucinations — every label, collection, phase tag, and limit matches `PROJECT_PLAN.md` verbatim) plus phase-by-phase Mermaid diagrams.
> **Companion Docs:** [01 Architecture](./01-architecture.md) · [02 Security Rules](./02-security-rules.md) · [04 Anti-Hallucination & Instructions](./04-anti-hallucination-instructions.md) · [05 Memory Update & Recall](./05-memory-update-recall.md)

---

## Table of Contents

1. [Graphical Image Gallery (6 Master SVG Diagrams)](#1-graphical-image-gallery-6-master-svg-diagrams)
2. [Phase-by-Phase Visual Flows (Phase 0 → Phase 8 Mermaid Diagrams)](#2-phase-by-phase-visual-flows-phase-0--phase-8-mermaid-diagrams)
3. [Phase-by-Phase Visual, Diagram & UI-State Test Cases](#3-phase-by-phase-visual-diagram--ui-state-test-cases)

---

## 1. Graphical Image Gallery (6 Master SVG Diagrams)

### Image 1 — System Architecture & Trust Boundaries (TB-1 → TB-6)

![CodeOrbit System Architecture and Trust Boundaries](./images/01-system-architecture-trust-boundaries.svg)

- **File:** [`docs/images/01-system-architecture-trust-boundaries.svg`](./images/01-system-architecture-trust-boundaries.svg)
- **Covers:** Browser SPA (`CLIENT_ORIGIN`), isolated Preview origin (`PREVIEW_ORIGIN`), Express Modular Monolith (`server/` — 17 modules, zero `docker.sock`), isolated `runner/` & `terminal-service/`, `shared/` package, MongoDB (source of truth), Local Redis vs Upstash (C7), Mailpit/SMTP, GitHub & AI providers.

---

### Image 2 — Phase 0 → Phase 8 Build Roadmap, Scope Tiers & Release Gates

![CodeOrbit Phase 0 to Phase 8 Build Roadmap and Release Gates](./images/02-phase-roadmap-gates.svg)

- **File:** [`docs/images/02-phase-roadmap-gates.svg`](./images/02-phase-roadmap-gates.svg)
- **Covers:** Sequential Phase 0 → Phase 8 gates, MVP / v1.0 / v1.1 scope tiers (§5), feature-flagged surfaces (ADR-012), and exact release tags (`p1-foundation` through `v1.0.0`).

---

### Image 3 — Loop Engineering Workflow & Strict Module Layering Contract

![Loop Engineering Cycle and Strict Module Layering Contract](./images/03-loop-engineering-and-layering.svg)

- **File:** [`docs/images/03-loop-engineering-and-layering.svg`](./images/03-loop-engineering-and-layering.svg)
- **Covers:** 9-step Module Loop (§3.1), 3-retry Step Loop cap (§3.2), directional Backend Module Contract (`routes → controller → service → repository → model`, §3.4 & §7), and Frontend state split (`TanStack Query` vs `Redux Toolkit`, §8).

---

### Image 4 — Auth Refresh Rotation & Offline-First Autosave Concurrency

![Auth Refresh Rotation and Offline-First Autosave Concurrency Flows](./images/04-auth-rotation-and-autosave-sync.svg)

- **File:** [`docs/images/04-auth-rotation-and-autosave-sync.svg`](./images/04-auth-rotation-and-autosave-sync.svg)
- **Covers:** Phase 1 rotating refresh token family revocation (`EC-021`, `EC-022`, ADR-003) and Phase 2 serial per-file save queue, IndexedDB offline replay, `409 VERSION_CONFLICT` 3-way dialog, and `BroadcastChannel` multi-tab sync (`EC-001`, `EC-003`, `EC-049`).

---

### Image 5 — Execution Sandbox, DSA Judge Verdict Ladder & Workspace Sync

![Sandboxed Execution Engine, Workspace Sync, and DSA Judge Verdict Pipeline](./images/05-execution-sandbox-and-judge-pipeline.svg)

- **File:** [`docs/images/05-execution-sandbox-and-judge-pipeline.svg`](./images/05-execution-sandbox-and-judge-pipeline.svg)
- **Covers:** Phase 3 non-interactive Docker sandbox & job state machine, Phase 4 DSA judge output comparers & strict verdict precedence (`CE > RE > TLE > MLE > OLE > WA > ACCEPTED` + `INTERNAL_EXECUTION_ERROR`), and ADR-006 Workspace Sync (DB ↔ ephemeral disk).

---

### Image 6 — MongoDB 24-Collection Domain Map & 6-Layer Security Defense

![CodeOrbit 24-Collection MongoDB Domain Map and 6-Layer Security Defense](./images/06-data-model-and-security-defense-layers.svg)

- **File:** [`docs/images/06-data-model-and-security-defense-layers.svg`](./images/06-data-model-and-security-defense-layers.svg)
- **Covers:** All 24 formal MongoDB collections (§10) grouped across 6 domains, Phase 8.2 cascade deletion order (`EC-025`), and the 6 concentric security layers (§13).

---

## 2. Phase-by-Phase Visual Flows (Phase 0 → Phase 8 Mermaid Diagrams)

### Phase 0 — Monorepo Boot, Env Fail-Fast & CI Pipeline

```mermaid
flowchart LR
    DEV["Fresh Clone (main)"] --> CI1["npm ci (5 Workspaces)"]
    CI1 --> HOOK["Husky + lint-staged + gitleaks"]
    HOOK --> ENV{"Zod config/env.js"}
    ENV -- "Missing / Invalid" --> EXIT["Exit Code 1 (EC-051)"]
    ENV -- "Valid" --> BOOT["Express app.js + Docker Compose"]
    BOOT --> H1["GET /api/v1/healthz (200)"]
    BOOT --> H2{"GET /api/v1/readyz"}
    H2 -- "Mongo + Redis UP" --> OK["200 Ready"]
    H2 -- "Dependency DOWN" --> FAIL["503 SERVICE_UNAVAILABLE (EC-020)"]
```

### Phase 1 (`p1-foundation`) — Auth Login, Refresh Rotation & Multi-Tab Logout

```mermaid
sequenceDiagram
    participant Tab1 as "Browser Tab 1"
    participant Tab2 as "Browser Tab 2"
    participant API as "server/auth"
    participant DB as "MongoDB (Sessions)"
    participant Cache as "Redis Revocation"

    Tab1->>API: "POST /auth/refresh (Cookie + CSRF)"
    Tab2->>API: "Concurrent POST /auth/refresh"
    API->>DB: "Lookup hashed refresh token + family"
    alt "Valid or inside multi-tab grace window (EC-022)"
        API->>DB: "Rotate token hash in same family"
        API-->>Tab1: "200 Fresh Access (15m) + Refresh (7d)"
        API-->>Tab2: "200 Coalesced Refresh"
    else "Rotated token reused outside grace (EC-021)"
        API->>DB: "Revoke ENTIRE Sessions.family + AuditLogs"
        API->>Cache: "Cache family revocation"
        API-->>Tab1: "401 TOKEN_REUSED + Clear Cookies"
        Tab1->>Tab2: "BroadcastChannel: LOGOUT"
    end
```

### Phase 2 (`p2-core-ide`) — File Save, Quota Guard & Offline Replay State Machine

```mermaid
stateDiagram-v2
    [*] --> Saved
    Saved --> Dirty: "User edits in Monaco"
    Dirty --> OfflineBuffered: "Network drops (EC-001)"
    OfflineBuffered --> Saving: "Reconnect (replay by fileId+baseVersion)"
    Dirty --> Saving: "Debounce fires (1 in-flight/file)"
    Saving --> Saved: "200 OK (version = base+1) + FileRevision"
    Saving --> Conflict409: "409 VERSION_CONFLICT (EC-003)"
    Saving --> ErrorState: "413 QUOTA_EXCEEDED / 5xx"
    Conflict409 --> Saving: "Keep Mine (rebased) or Diff Merge"
    Conflict409 --> Saved: "Take Theirs (load server copy)"
    ErrorState --> Saving: "User Retry / Backoff"
```

### Phase 3 (`p3-execution`) — Execution Job State Machine & Sandbox Lifecycle

```mermaid
stateDiagram-v2
    [*] --> queued: "POST /executions + Idempotency-Key"
    queued --> cancelled: "Cancel before start (EC-018)"
    queued --> running: "Runner claims job + spawns Docker"
    running --> succeeded: "Exit 0 within limits"
    running --> failed: "Non-zero exit / Compile Error"
    running --> timeout: "10s Watchdog SIGKILL (EC-010)"
    running --> memory: "Cgroup OOM Kill (EC-011)"
    running --> cancelled: "User cancel -> SIGKILL container"
    running --> error: "Runner crash / missing heartbeat (EC-015)"
    succeeded --> [*]
    failed --> [*]
    timeout --> [*]
    memory --> [*]
    cancelled --> [*]
    error --> [*]
```

### Phase 4 (`p4-dsa`) — Practice Judge & Hidden Test Isolation

```mermaid
flowchart TD
    SUB["POST /problems/:id/submit (code <= 64KB, Idempotency-Key)"] --> FETCH["Load Problem + Hidden TestCases (Server Only)"]
    FETCH --> RAND["Randomize Hidden Test Order (EC-106)"]
    RAND --> RUN["Stream Input File into Ephemeral Sandbox (EC-107)"]
    RUN --> CHK{"Special Checker Configured?"}
    CHK -- "Yes" --> SP["Run Sandboxed Special Checker (EC-109)"]
    CHK -- "No" --> CMP["Normalize CRLF/Space + Float Epsilon (EC-044/045)"]
    SP --> MAP["Apply Precedence: CE > RE > TLE > MLE > OLE > WA > AC"]
    CMP --> MAP
    MAP --> DTO["Strip Hidden Inputs/Outputs from DTO (EC-036)"]
    DTO --> UI["Return Verdict + Public Test Diff Only"]
```

### Phase 5 (`p5-devtools`) — GitHub Push Gate & Isolated Static Preview

```mermaid
flowchart LR
    subgraph GIT["5.1 GitHub Workflow (FEATURE_GITHUB_PUSH)"]
        DB1["MongoDB Files"] --> SYNC["Workspace Sync Materialize"]
        SYNC --> DIFF["Runner git diff / stage / commit"]
        DIFF --> SCAN{"Secret Scanner (Regex + Entropy)"}
        SCAN -- "Match (EC-032)" --> BLK["422 SECRET_DETECTED (Masked)"]
        BLK -- "Explicit Override + Audit" --> CONF["Explicit Push Confirmation"]
        SCAN -- "Clean" --> CONF
        CONF --> PUSH["git push (NEVER force-push)"]
    end
    subgraph PRV["5.2 Live Preview (TB-4)"]
        REQ["Signed Preview URL"] --> ORG["PREVIEW_ORIGIN (*.preview.localhost)"]
        ORG --> IFR["iframe sandbox (NO allow-same-origin)"]
        IFR -- "Origin-checked postMessage" --> CON["IDE Console Panel"]
    end
```

### Phase 6 (`p6-goals-ai`) — Timezone Heartbeats & AI Allow-List Gateway

```mermaid
flowchart TB
    subgraph GOALS["6.1 Goals & Timezone Analytics"]
        ACT["Tab Visible + Recent Input"] --> HB["30s Heartbeat"]
        HB --> CLAMP["Server Clamp + Multi-Tab Dedupe (EC-141)"]
        CLAMP --> TZ["IANA TZ Midnight Split & DST (EC-040/041)"]
        TZ --> DS["DailyStats Rollup -> Heatmap & Streak"]
    end
    subgraph AI["6.2 AI Assistant (FEATURE_AI)"]
        CTX["Allow-List Context Builder (Selection/File Only)"] --> NOHT["Physically Exclude TestCases (C9)"]
        NOHT --> SENS{"Sensitive File (.env / key)?"}
        SENS -- "No Consent" --> DENY["403 AI_CONTEXT_DENIED"]
        SENS -- "Approved / Safe" --> GW["Provider Gateway (Ollama / BYO AES-GCM)"]
        GW -- "Circuit Open / Down" --> DEG["503 AI_UNAVAILABLE (IDE Unaffected)"]
        GW -- "Streamed Diff" --> VER["Re-check baseVersion Before Apply (EC-037)"]
    end
```

### Phase 7 (`p7-terminal-ext`) — Isolated Terminal Container & Declarative Extensions

```mermaid
flowchart LR
    subgraph TERM["7.1 Terminal Service (FEATURE_TERMINAL)"]
        WS["Authenticated Socket.IO Handshake"] --> OWN{"Session Owned by req.user?"}
        OWN -- "No (EC-026)" --> REJ["Reject Connection"]
        OWN -- "Yes" --> CTR["1 Per-User Container (<= 3 Shells, C4)"]
        CTR --> BUF["60s Reconnect Ring Buffer (EC-027)"]
        CTR --> REAP["Reaper: 4m Warn / 5m Idle / 60m Max (EC-028)"]
    end
    subgraph EXT["7.2 Declarative Extensions (FEATURE_EXTENSIONS)"]
        MAN["Upload Manifest JSON"] --> ZOD{"Zod apiVersion + Size + Depth"}
        ZOD -- "Invalid (EC-038)" --> M422["422 MANIFEST_INVALID"]
        ZOD -- "Valid" --> PERM["Permission Allow-List + Re-Consent (EC-138)"]
        PERM --> MON["Apply Themes/Snippets/Keys (Plain Text XSS Safe)"]
    end
```

### Phase 8 (`v1.0.0`) — Admin Instant Revocation & Account Deletion Saga

```mermaid
flowchart TD
    ADM["Admin CLI Bootstrap -> requireRole('admin')"] --> ACT{"Admin Action"}
    ACT -- "Suspend User (EC-024)" --> REV["Revoke Sessions + Cancel Jobs + Kill Terminals"]
    REV --> PUB["Redis Pub/Sub -> Drop Live Sockets"]
    PUB --> AUD["Write Append-Only AuditLogs"]
    ACT -- "Account Delete (7-Day Grace, EC-025)" --> S1["1. Sessions -> 2. ExecutionJobs -> 3. Submissions"]
    S1 --> S2["4. AIConversations -> 5. Files/Revisions -> 6. Projects"]
    S2 --> S3["7. GitConnections -> 8. Activities -> 9. User"]
    S3 --> S4["Anonymize Retained AuditLogs"]
```

---

## 3. Phase-by-Phase Visual, Diagram & UI-State Test Cases

These test cases verify both the **graphical architecture artifacts themselves** (SVG validity, links, zero-drift parity with `PROJECT_PLAN.md`) AND the **UI visual/rendering behaviors** depicted across Phases 0–8.

### Phase 0 — Diagram Asset & Repo Visual Integrity

| Test ID          | EC Ref | Layer       | Target Test Name & Assertion                                                                                                   | Expected Result                                                                               |
| ---------------- | ------ | ----------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| **TC-VIS-P0-01** | —      | Asset / XML | `it('all 6 SVG files in docs/images parse as valid well-formed XML with viewBox and role=img')`                                | Zero XML parse errors; every `<svg>` has `viewBox`, `<title>`, and `<desc>` for accessibility |
| **TC-VIS-P0-02** | —      | Docs Lint   | `it('every relative image link in docs/03-graphical-architecture.md resolves to an existing file')`                            | All 6 `./images/*.svg` paths exist on disk and are non-empty                                  |
| **TC-VIS-P0-03** | —      | Parity      | `it('every SVG and Mermaid diagram references only valid error codes, collection names, and phase tags from PROJECT_PLAN.md')` | Zero invented endpoints, collections, or phase labels                                         |

### Phase 1 — Design System, Skeletons & Auth Visual States (`p1-foundation`)

| Test ID          | EC Ref   | Layer      | Target Test Name & Assertion                                                                       | Expected Result                                                                             |
| ---------------- | -------- | ---------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| **TC-VIS-P1-01** | `EC-092` | Component  | `it('EC-092 loading skeleton delays 150ms before displaying to prevent fast-network flicker')`     | Response under 100 ms shows zero skeleton flash; response >150 ms shows accessible skeleton |
| **TC-VIS-P1-02** | `EC-087` | A11y / E2E | `it('EC-087 dark theme tokens, reduced-motion media query, and modal focus rings pass axe audit')` | Zero dark-mode flash on load; focus ring visible across keyboard tab order                  |
| **TC-VIS-P1-03** | —        | Visual E2E | `it('/dev/ui showcase renders loading, empty, error, retry, and toast states cleanly')`            | All 4 async states verifiable without backend hacks                                         |

### Phase 2 — IDE Layout, Monaco, Responsive Clamp & Error Boundaries (`p2-core-ide`)

| Test ID          | EC Ref   | Layer     | Target Test Name & Assertion                                                                                        | Expected Result                                                                  |
| ---------------- | -------- | --------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **TC-VIS-P2-01** | `EC-082` | Component | `it('EC-082 Monaco worker load failure falls back to main thread and displays non-blocking warning banner')`        | Editor stays editable; warning logged once                                       |
| **TC-VIS-P2-02** | `EC-073` | Component | `it('EC-073 minified file with extremely long single line disables minimap/tokenization and shows warning banner')` | Browser tab remains responsive without UI freeze                                 |
| **TC-VIS-P2-03** | `EC-090` | E2E       | `it('EC-090 panel layout restored from wider monitor clamps panel dimensions to current viewport')`                 | Explorer, editor, and bottom panels stay visible and draggable on smaller screen |
| **TC-VIS-P2-04** | `EC-086` | E2E       | `it('EC-086 mobile/tablet viewport activates simplified layout with split view and terminal disabled')`             | Clean read/edit UI without horizontal overflow                                   |
| **TC-VIS-P2-05** | `EC-089` | Unit      | `it('EC-089 disabled or full localStorage degrades cleanly to in-memory layout store without crash')`               | Workspace still opens and renders normally                                       |

### Phase 3 — Execution Panel Visual Streaming & Truncation Banner (`p3-execution`)

| Test ID          | EC Ref   | Layer     | Target Test Name & Assertion                                                                                      | Expected Result                                                                    |
| ---------------- | -------- | --------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **TC-VIS-P3-01** | `EC-012` | E2E       | `it('EC-012 execution hitting 64KB output cap displays visible truncation banner and [output truncated] marker')` | User clearly sees output was truncated; UI memory flat                             |
| **TC-VIS-P3-02** | `EC-099` | Component | `it('EC-099 cold runtime image pull renders Preparing runtime status with queue position and ETA')`               | Status transitions visually: `queued → preparing → running → succeeded` (`EC-101`) |

### Phase 4 — Practice Workspace, Verdict Badges & Hint Layering (`p4-dsa`)

| Test ID          | EC Ref   | Layer     | Target Test Name & Assertion                                                                                   | Expected Result                                                                      |
| ---------------- | -------- | --------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **TC-VIS-P4-01** | —        | Component | `it('each of the 8 judge verdicts renders distinct accessible color badge and label')`                         | `ACCEPTED` through `INTERNAL_EXECUTION_ERROR` distinguishable by color + icon + text |
| **TC-VIS-P4-02** | `EC-134` | E2E       | `it('EC-134 progressive hints reveal layer-by-layer (nudge -> approach -> pseudo-code) without full spoiler')` | Switching languages preserves per-language editor drafts visually                    |

### Phase 5 — Git Diff/Conflict, Secret Modal & Preview Viewport Switcher (`p5-devtools`)

| Test ID          | EC Ref   | Layer | Target Test Name & Assertion                                                                                  | Expected Result                                                        |
| ---------------- | -------- | ----- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| **TC-VIS-P5-01** | `EC-032` | E2E   | `it('EC-032 secret scanner warning modal renders masked findings and requires explicit push confirmation')`   | Raw secret string never printed in full; push disabled until confirmed |
| **TC-VIS-P5-02** | `EC-030` | E2E   | `it('EC-030 git merge conflict opens conflict editor highlighting conflicted file paths')`                    | User sees conflicted files and keeps local changes intact              |
| **TC-VIS-P5-03** | —        | E2E   | `it('live preview viewport switcher toggles desktop/tablet/mobile frames and shows console bridge messages')` | Separate-origin iframe updates cleanly without parent CSS/DOM bleed    |

### Phase 6 — Heatmap, Goal Progress & AI Diff Review UI (`p6-goals-ai`)

| Test ID          | EC Ref   | Layer     | Target Test Name & Assertion                                                                                  | Expected Result                                                              |
| ---------------- | -------- | --------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **TC-VIS-P6-01** | `EC-144` | Component | `it('EC-144 new user with no goals sees empty state with starter suggestions and empty heatmap grid')`        | Zero fabricated activity cells; real `DailyStats` cells render accurately    |
| **TC-VIS-P6-02** | `EC-034` | E2E       | `it('EC-034 AI panel shows inline Unavailable/Retry notice when disabled or down while editor stays intact')` | Side-by-side Monaco diff-before-apply modal displays before any edit applies |

### Phase 7 — Terminal Status, Reconnect Banner & Extension Theme Fallback (`p7-terminal-ext`)

| Test ID          | EC Ref   | Layer     | Target Test Name & Assertion                                                                                   | Expected Result                                                               |
| ---------------- | -------- | --------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **TC-VIS-P7-01** | `EC-027` | E2E       | `it('EC-027 terminal shows Reconnecting banner during 60s window and Session expired banner after timeout')`   | Idle warning toast appears at minute 4 before minute 5 termination (`EC-028`) |
| **TC-VIS-P7-02** | `EC-088` | Component | `it('EC-088 invalid theme colors from an extension fail validation and fall back to default CodeOrbit theme')` | Editor contrast and readability remain intact                                 |

### Phase 8 — Admin Dashboards, Queue Graphs & Release Visual Sign-Off (`v1.0.0`)

| Test ID          | EC Ref | Layer      | Target Test Name & Assertion                                                                                           | Expected Result                                                                                            |
| ---------------- | ------ | ---------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **TC-VIS-P8-01** | —      | E2E / A11y | `it('admin queue monitor, audit log viewer, and user moderation tables pass axe accessibility and pagination checks')` | Cursor pagination loads cleanly; suspended user screen renders immediately on forced disconnect (`EC-024`) |
| **TC-VIS-P8-02** | —      | Release    | `it('all 6 architecture SVG diagrams match final v1.0.0 deployed modules, flags, and limits')`                         | Zero stale diagram drift at `v1.0.0` tag                                                                   |
