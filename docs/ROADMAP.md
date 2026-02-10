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

- Unify analysis schema contracts.
- Reduce duplicate artifact type declarations.

Status: in progress (tracked in `DEFERRED_WORK.md`)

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
  - `packages/contracts`
  - `packages/core`
  - `packages/cli`
  - keep `apps/workbench` optional

Status: completed

## Week 6

- Finish contract migration utilities and shared schema lifecycle policy.
- Tighten runtime-web diagnostics for global installs.

Status: planned

## Week 7

- Prepare post-MVP hosted capabilities (API key support) without breaking local-first mode.

Status: planned
