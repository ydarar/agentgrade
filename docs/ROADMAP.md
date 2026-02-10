# Roadmap

## Week 1

- Add OSS docs:
  - `CONTRIBUTING.md`
  - `CODE_OF_CONDUCT.md`
  - `SECURITY.md`
  - `docs/ARCHITECTURE.md`
  - `PRIVACY.md`
- Document local data paths and retention in `README.md`.

Status: completed

## Week 2

- Unify analysis schema contract.
- Reduce duplicate artifact type declarations.

Status: planned (tracked in `DEFERRED_WORK.md`)

## Week 3

- Decouple `agentgrade web` from repo-local Next runtime assumptions.
- Resolve external workbench package first and fail with explicit install guidance.

Status: completed

## Week 4

- Add runtime web-path tests.
- Enforce coverage gate in CI.

Status: completed

## Week 5

- Split package boundaries:
  - `packages/core`
  - `packages/cli`
  - `packages/contracts`
  - keep `apps/workbench` optional

Status: planned (tracked in `DEFERRED_WORK.md`)
