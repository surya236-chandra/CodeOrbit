## Module & Phase

- **Phase / Module:** Phase _ — Module _._
- **Loop Iteration:** `1 / 3`
- **Branch:** `feat/p_-___`

## Summary of Changes

-

## Acceptance Checklist (Definition of Done — `PROJECT_PLAN.md` §19)

- [ ] Contract (Zod schemas + error codes + docs) written **before** implementation
- [ ] Unit + integration tests written and passing (exact output attached below)
- [ ] Edge-case rows (`EC-XXX`) covered by named tests `it('EC-XXX ...')` and updated in `docs/edge-cases.md`
- [ ] Security checklist items (`docs/02-security-rules.md` §3) verified
- [ ] Lint, typecheck, and build pass with zero suppressed warnings/errors
- [ ] Ownership/authorization verified by test (`404 NOT_FOUND` cross-user policy)
- [ ] Feature flag in place (if risky module)
- [ ] `PROJECT_PLAN.md` §20 & `docs/05-memory-update-recall.md` updated

## Edge Cases Covered

- `EC-___`:

## Verification Output

```text
# Paste real command output here
```

## Rollback Plan

- Revert PR / disable `FEATURE_*` flag / run migration `down()` if applicable.
