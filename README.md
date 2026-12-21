# CodeOrbit IDE

> **New to the codebase?** Open [`docs/CODEBASE_MAP.md`](./docs/CODEBASE_MAP.md) for a 1-page visual map linking every Frontend screen (`client/`), API call (`client/src/services/`), Backend module (`server/src/modules/`), and Shared schema (`shared/`).

A production-engineered, browser-based coding IDE built on **MERN + TypeScript** (`MongoDB + Mongoose 9`, `Express 4`, `React 19 + Vite 7 + Tailwind v4`, `Node.js 24`), **Redis**, **Socket.IO**, **Monaco Editor**, and **Vercel Firecracker Linux Sandboxes** (plus local Docker runner/terminal microservices).

---

## Architecture & Workspaces

CodeOrbit is organized as an npm workspaces monorepo (`docs/01-architecture.md`):

| Workspace           | Package                       | Responsibility                                                                                                                                                                                                                                                                                      |
| ------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/`           | `@codeorbit/shared`           | Single source of truth for Zod contracts, 34 canonical error codes, 8 judge verdicts, `pathSafe()`, secret scanner, IANA DST calendar math, AI safety fencing, and declarative extension validation                                                                                                 |
| `server/`           | `@codeorbit/server`           | Modular monolith API (`auth`, `projects`, `files`, `languages`, `executions`, `practice`, `workspace-sync`, `github`, `preview`, `docs-hub`, `goals`, `ai`, `terminal`, `extensions`, `admin`, `users`) — **zero `dockerode` / `docker.sock` access (ADR-004)**                                     |
| `client/`           | `@codeorbit/client`           | React 19 SPA with lazy-loaded Monaco Editor, IndexedDB offline edit buffer & 3-way conflict diff, DSA Practice (48 CC-BY-4.0 problems incl. 12 beginner real-world challenges), Isolated Preview, Multi-Provider AI Assistant, Terminal Console, Analytics, Extensions, Settings, and Admin Console |
| `runner/`           | `@codeorbit/runner`           | Isolated code execution service communicating via `X-Runner-Token`, hardened container flags (`--network none`, `--read-only`, `--cap-drop ALL`, `--pids-limit`, `--memory`, `--cpus`), wall-clock watchdog, output cap, and orphan container reaper                                                |
| `terminal-service/` | `@codeorbit/terminal-service` | Isolated interactive terminal manager enforcing 1 container / max 3 shells per user, 64 KB bounded ring buffer, 60s reconnect grace, 4-min idle warning, 5-min idle kill, and 60-min max lifetime                                                                                                   |

---

## Quick Start

### 1. Prerequisites

- **Node.js `>= 20`** (tested on Node `24.20.0`) and **npm `>= 10`**
- **MongoDB** (local replica set via `docker compose up -d` or MongoDB Atlas)
- **Redis** (local Docker Redis or managed Redis — mandatory for rate limits, locks, and pub/sub per ADR-005)
- **Docker Desktop (WSL2 on Windows)** — required _only_ when enabling live sandboxed code execution (`FEATURE_EXECUTION=true`) or containerized Linux PTY shells in `@codeorbit/terminal-service`.

### 2. Configure Environment

```bash
cp .env.example .env
```

Populate `.env` with your MongoDB URI, Redis URL, 32+ char auth/CSRF/runner secrets, 64-hex-char `ENCRYPTION_KEY_CURRENT`, SMTP settings, and optional AI keys (`AI_BYO_API_KEY` / `AI_GROQ_API_KEY` or local Ollama). All variables are strictly validated at boot by Zod (`server/src/config/env.ts` — invalid config exits with code `1` per `EC-051`).

### 3. Install, Verify & Run

```bash
npm ci
npm run check:connections   # Verifies live MongoDB, Redis, and SMTP EHLO handshake
npm run build               # Builds all 5 workspaces
npm run dev:server          # Express + Socket.IO API on http://localhost:4000
npm run dev:client          # Vite React SPA on http://localhost:5173
```

### 4. Operational CLI Commands

```bash
# Provision or promote an administrator (CLI-only — never exposed as an HTTP route)
ADMIN_SEED_PASSWORD="StrongPassword123!" npm run seed:admin -- --email admin@example.com --name "Site Admin"

# Run automated backup/restore verification drill (EC-151)
npm run restore:test

# Full quality & security verification gate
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
| `FEATURE_EXECUTION`   | `false` | Isolated Docker code execution & DSA judge                                             |
| `FEATURE_TERMINAL`    | `false` | Interactive workspace terminal sessions                                                |
| `FEATURE_AI`          | `false` | Context-fenced AI coding assistant (Ollama + BYO Gemini/Groq/OpenAI)                   |
| `FEATURE_GITHUB_PUSH` | `false` | Non-force GitHub commit & push (requires pre-push secret scan + confirmation)          |
| `FEATURE_EXTENSIONS`  | `false` | Declarative v1 extension install/publish mutations                                     |
| `FEATURE_PREVIEW`     | `false` | Isolated static HTML/CSS/JS live preview (enforces `PREVIEW_ORIGIN !== CLIENT_ORIGIN`) |

---

## Security Boundary & Honest Isolation Notice (ADR-008)

> **Important Operational Disclosure (`ADR-008` / `TC-AH-P8-02`):**
> Standard Docker container isolation (`--network none`, `--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges`, `--pids-limit`, non-root user, memory/CPU caps, and process separation from the API host) substantially reduces risk for trusted/invite-only learning and portfolio deployments, **but standard Docker containers share the host Linux kernel and are NOT a hardened boundary for hostile public multi-tenant untrusted code execution**.
>
> **Required Production Upgrade Path for Hostile Public Multi-Tenant Workloads:**
>
> 1. Run `runner/` and `terminal-service/` workloads inside **gVisor (`runsc`)** or **Firecracker microVMs** (e.g., Kata Containers / AWS Nitro / Fly Machines) so untrusted code executes behind a dedicated guest kernel or user-space syscall filter.
> 2. Place runner nodes in an isolated VPC subnet with zero access to cloud metadata endpoints (`169.254.169.254`) and zero database/Redis credentials.
> 3. Keep `FEATURE_EXECUTION=false` or invite-only sign-ups until gVisor/Firecracker runtime verification passes in CI.

---

## Documentation & Governance

- [Master Project Plan (`PROJECT_PLAN.md`)](./PROJECT_PLAN.md)
- [OpenAPI 3.1 API Contract (`docs/openapi.yaml`)](./docs/openapi.yaml)
- [01 — Architecture](./docs/01-architecture.md)
- [02 — Security Rules & Test Cases](./docs/02-security-rules.md)
- [03 — Graphical Architecture](./docs/03-graphical-architecture.md)
- [04 — Anti-Hallucination & Spec Compliance Protocol](./docs/04-anti-hallucination-instructions.md)
- [05 — Memory Update & Recall](./docs/05-memory-update-recall.md)
- [Edge-Case Tracking Ledger (`EC-001` → `EC-160`)](./docs/edge-cases.md)
