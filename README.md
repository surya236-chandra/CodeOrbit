# CodeOrbit IDE

**A production-engineered, cloud-native browser IDE & DSA platform built with Node.js 24, Express 4, MongoDB, Redis, Socket.IO, React 19, TypeScript, and Firecracker Linux microVMs.**

[![Live Demo](https://img.shields.io/badge/Live_App-codeorbit--ide.vercel.app-c8ff00?style=flat-square&logo=vercel&logoColor=black)](https://codeorbit-ide.vercel.app)
[![Node.js](https://img.shields.io/badge/Node.js-24_LTS-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict_ESM-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tests](https://img.shields.io/badge/Tests-36_Suites_%7C_115_Passing-00f0ff?style=flat-square)](./docs/INTERVIEW_GUIDE.md)

> **Quick Navigation:**
> [`Live App`](https://codeorbit-ide.vercel.app) · [`Codebase Map (5-Second Guide)`](./docs/CODEBASE_MAP.md) · [`Node.js Interview Guide`](./docs/INTERVIEW_GUIDE.md) · [`Architecture`](./docs/01-architecture.md) · [`Security Rules`](./docs/02-security-rules.md) · [`OpenAPI 3.1 Spec`](./docs/openapi.yaml)

---

## Why This Project Stands Out (Engineering Highlights)

- **Hardened Node.js Auth & Session Lifecycle:** Rotating `HttpOnly` + `SameSite=Lax` refresh tokens with **token-family reuse detection** (instant family revocation on theft), **multi-tab refresh grace-window coalescing**, double-submit CSRF protection, Redis-backed per-`(IP + email)` brute-force throttling, and Brevo HTTPS (`443`) transactional email delivery.
- **Real Concurrency & Data Integrity:** Optimistic file versioning (`baseVersion` → `409 VERSION_CONFLICT` with side-by-side 3-way Monaco Diff), atomic MongoDB storage quota reservations (`25 MB`/user), IndexedDB offline edit buffering, BroadcastChannel multi-tab sync, and `Idempotency-Key` deduplication.
- **Hardware-Isolated Cloud Sandboxes + Live HMR:** Runs JavaScript, TypeScript, Python 3.14, Java 21, and C++ 17 plus **17 full-stack starter templates** (React, Next.js, Vue, Svelte, Express, FastAPI, Flask, MERN) inside **Vercel Firecracker Ubuntu microVMs** with live interactive terminals, package installation (`npm`/`pnpm`/`pip`), and 1-click live dev previews.
- **DSA Practice Arena & Judge:** 36 original CC-BY-4.0 algorithmic & real-world challenges judged across **8 canonical verdicts** with strict hidden test isolation, per-language draft persistence, and contextual official study docs.
- **Security-First Developer Tools:** Pre-push & pre-AI secret scanning (regex + Shannon entropy), AES-256-GCM encrypted GitHub OAuth & BYO AI keys (supporting key rotation), ReDoS-safe project search, Dual AI (**Google Gemini + Groq**), declarative zero-JS v1 IDE extensions, and append-only security `AuditLogs`.
- **Cyber Brutalism Sharp-Edge UI:** 100% `0px` sharp geometry across every route with 4 synchronized UI + Monaco Editor themes (`Cyber Volt`, `Tokyo Brutal`, `Mocha Grid`, `Matrix Terminal`) and automated zero-rounded-class regression tests.

---

## Production Architecture

```mermaid
flowchart LR
  CLIENT["React 19 + Monaco SPA\nVercel Edge CDN"] -->|/api/* Same-Origin Rewrite| API["Node.js 24 + Express 4 + Socket.IO\n17-Module Modular Monolith (Railway)"]
  API --> MONGO["MongoDB Atlas\nUsers · Projects · Files\nRevisions · Submissions · Audits"]
  API --> REDIS["Railway Redis\nRate Limits · Concurrency Locks\nGrace Windows"]
  API --> VM["Vercel Firecracker microVMs\nUbuntu 26.04 Isolated Runtimes\nLive Preview Ports"]
  API --> SERVICES["Cloud Integrations\nBrevo HTTPS Email · GitHub OAuth\nGemini & Groq AI"]
  SHARED["@codeorbit/shared\nZod Schemas · 34 Error Codes\nSecret Scanner · Path Safety"] -. shared contract .-> CLIENT
  SHARED -. shared contract .-> API
```

---

## Workspaces Monorepo

CodeOrbit is organized as an npm workspaces monorepo ([`docs/01-architecture.md`](./docs/01-architecture.md)):

| Workspace           | Package                       | Responsibility                                                                                                                                                                                                                                                                   |
| ------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/`           | `@codeorbit/shared`           | Single source of truth for Zod contracts, 34 canonical error codes, 8 judge verdicts, `pathSafe()`, secret scanner, IANA DST calendar math, AI safety fencing, and declarative extension validation                                                                              |
| `server/`           | `@codeorbit/server`           | Modular monolith API (`auth`, `projects`, `files`, `languages`, `executions`, `practice`, `workspace-sync`, `github`, `preview`, `docs-hub`, `goals`, `ai`, `terminal`, `extensions`, `admin`, `users`) — **zero `dockerode` / `docker.sock` access (ADR-004)**                  |
| `client/`           | `@codeorbit/client`           | React 19 SPA with lazy-loaded Monaco Editor, Cyber Brutalism 0px design system, IndexedDB offline edit buffer & 3-way conflict diff, DSA Practice, Isolated Preview, Dual AI Assistant, Live Terminal, Official Docs Sidebar, Extensions, Analytics, Settings, and Admin Console |
| `runner/`           | `@codeorbit/runner`           | Local Docker isolated code execution service via `X-Runner-Token`, hardened flags (`--network none`, `--read-only`, `--cap-drop ALL`, `--pids-limit`, `--memory`, `--cpus`), wall-clock watchdog, output cap, and orphan reaper                                                  |
| `terminal-service/` | `@codeorbit/terminal-service` | Local Docker interactive terminal manager enforcing 1 container / max 3 shells per user, 64 KB bounded ring buffer, 60s reconnect grace, 4-min idle warning, 5-min idle kill, and 60-min max lifetime                                                                            |

---

## Quick Start

### 1. Prerequisites

- **Node.js `>= 20`** (tested on Node `24.20.0`) and **npm `>= 10`**
- **MongoDB** (local replica set via `docker compose up -d` or MongoDB Atlas)
- **Redis** (local Docker Redis or managed Redis — mandatory for rate limits, locks, and pub/sub per ADR-005)
- **Vercel Firecracker Token** (`VERCEL_TOKEN`) _or_ **Docker Desktop** — required when enabling live sandboxed execution (`FEATURE_EXECUTION=true`) or interactive Linux shells (`FEATURE_TERMINAL=true`).

### 2. Configure Environment

```bash
cp .env.example .env
```

Populate `.env` with your MongoDB URI, Redis URL, 32+ char auth/CSRF/runner secrets, 64-hex-char `ENCRYPTION_KEY_CURRENT`, email transport (`BREVO_API_KEY` / `RESEND_API_KEY` or SMTP), and optional AI keys (`AI_BYO_API_KEY` / `AI_GROQ_API_KEY` or local Ollama). All variables are validated at boot by Zod (`server/src/config/env.ts` — invalid config exits with code `1` per `EC-051`).

### 3. Install, Verify & Run

```bash
npm ci
npm run check:connections   # Verifies live MongoDB, Redis, and outbound mail config
npm run build               # Builds all 5 workspaces
npm run dev:server          # Express + Socket.IO API on http://localhost:4000
npm run dev:client          # Vite React SPA on http://localhost:5173
```

### 4. Operational CLI & Quality Gates

```bash
# Provision or promote an administrator (CLI-only — never exposed as an HTTP route)
ADMIN_SEED_PASSWORD="StrongPassword123!" npm run seed:admin -- --email admin@example.com --name "Site Admin"

# Run automated backup/restore verification drill (EC-151)
npm run restore:test

# Full quality, type-safety & security verification gate (36 test suites / 115 tests)
npm run lint
npm run typecheck
npm run build
npm test
npm audit --omit=dev
```

---

## Feature Flags (Instant Kill Switches — ADR-012)

| Flag                  | Default | Controls                                                                               |
| --------------------- | ------- | -------------------------------------------------------------------------------------- |
| `FEATURE_EXECUTION`   | `false` | Isolated code execution & DSA judge (Firecracker microVM / Docker runner)              |
| `FEATURE_TERMINAL`    | `false` | Interactive workspace Linux terminal & live dev server previews                        |
| `FEATURE_AI`          | `false` | Context-fenced Dual AI coding assistant (Gemini + Groq + BYO / Ollama)                 |
| `FEATURE_GITHUB_PUSH` | `false` | Non-force GitHub commit & push (requires pre-push secret scan + confirmation)          |
| `FEATURE_EXTENSIONS`  | `false` | Declarative v1 extension install/publish mutations                                     |
| `FEATURE_PREVIEW`     | `false` | Isolated static HTML/CSS/JS live preview (enforces `PREVIEW_ORIGIN !== CLIENT_ORIGIN`) |

---

## Security Boundary & Honest Isolation Notice (ADR-008)

> **Important Operational Disclosure (`ADR-008` / `TC-AH-P8-02`):**
> Standard Docker container isolation (`--network none`, `--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges`, `--pids-limit`, non-root user, memory/CPU caps, and process separation from the API host) substantially reduces risk for trusted/invite-only learning and portfolio deployments, **but standard Docker containers share the host Linux kernel and are NOT a hardened boundary for hostile public multi-tenant untrusted code execution**.
>
> **Production Multi-Tenant Isolation Architecture (Implemented in Cloud):**
>
> 1. Production execution and interactive terminal sessions run inside **Vercel Firecracker microVMs** (dedicated guest Linux kernel), or can be self-hosted via **gVisor (`runsc`)** / Kata Containers so untrusted code never shares the API host kernel.
> 2. Runner workloads execute in isolated network sandboxes with zero database, Redis, or backend signing secrets.
> 3. Keep `FEATURE_EXECUTION=false` or invite-only sign-ups if deploying locally with plain Docker instead of gVisor/Firecracker.

---

## Documentation & Governance

- [Codebase Map (`docs/CODEBASE_MAP.md`)](./docs/CODEBASE_MAP.md) — 5-second Frontend ↔ API ↔ Backend file map
- [Node.js Interview Guide (`docs/INTERVIEW_GUIDE.md`)](./docs/INTERVIEW_GUIDE.md) — Architecture deep-dive, Q&A & live demo script
- [Master Project Plan (`PROJECT_PLAN.md`)](./PROJECT_PLAN.md)
- [OpenAPI 3.1 API Contract (`docs/openapi.yaml`)](./docs/openapi.yaml)
- [01 — Architecture](./docs/01-architecture.md)
- [02 — Security Rules & Test Cases](./docs/02-security-rules.md)
- [03 — Graphical Architecture](./docs/03-graphical-architecture.md)
- [04 — Anti-Hallucination & Spec Compliance Protocol](./docs/04-anti-hallucination-instructions.md)
- [05 — Memory Update & Recall](./docs/05-memory-update-recall.md)
- [07 — Phase 11 Cyber Brutalism UI System](./docs/07-phase11-cyber-brutalism-ui.md)
- [Edge-Case Tracking Ledger (`EC-001` → `EC-160`)](./docs/edge-cases.md)
