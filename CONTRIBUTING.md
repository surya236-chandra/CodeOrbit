# Contributing to CodeOrbit

CodeOrbit follows **Loop Engineering** (`PROJECT_PLAN.md` §3) and strict phase-by-phase delivery (`docs/04-anti-hallucination-instructions.md`).

## Before Coding

1. Read [`docs/05-memory-update-recall.md`](./docs/05-memory-update-recall.md) for current phase, last green tag, and open decisions.
2. Read the target module section in [`PROJECT_PLAN.md`](./PROJECT_PLAN.md) §12 and applicable security controls in [`docs/02-security-rules.md`](./docs/02-security-rules.md).
3. Branch from `main` using `feat/p<N>-<module>`, `fix/<scope>`, or `chore/<scope>`.

## Local Setup

```bash
cp .env.example .env
npm ci
docker compose up -d
npm run lint
npm run typecheck
npm test
npm run build
```

## Windows Development Notes (Gap G6)

- Git normalizes text files to LF via `.gitattributes`.
- Docker Desktop with WSL2 backend is required for local MongoDB/Redis/Mailpit Compose services and for Phase 3 (`runner/`) and Phase 7 (`terminal-service/`).
- `node-pty` (Phase 7) runs inside Linux containers or requires Visual Studio C++ Build Tools if compiled natively on Windows.

## Commit Rules

- Use **Conventional Commits**: `feat(files): add pathSafe validator`, `test(auth): cover EC-021 refresh reuse`, `docs: update recall note`.
- Never commit `.env`, secrets, dumps, `eslint-disable`, `@ts-ignore`, or `.only`/undocumented `.skip` tests.
- Max **3 fix iterations** per failing test before stopping and reviewing the contract/design.
