# Roadmap

This is the single planning document for active work, planned work, and deferred items.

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

Status: in progress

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

## Release Foundations

- Add `CHANGELOG.md` for user-facing release notes.
- Add `docs/RELEASING.md` for lockstep workspace version strategy.
- Add GitHub `Release` workflow for publish automation.

Status: completed

## Ongoing Backlog

### Contract Unification and Versioning

Status: in progress

- Keep `packages/contracts` as the single source of truth for artifact shape.
- Remove remaining duplicate artifact/type declarations in `apps/workbench`.
- Add explicit schema migration helpers for backward compatibility.

Reason pending: requires coordinated changes across CLI, core, and workbench with compatibility tests.

### Runtime-Web Hardening

Status: in progress

- Continue improving global install discovery/diagnostics for `agentgrade web`.
- Add explicit error classes/codes for missing workbench and bad project-path state.
- Expand integration tests around launcher behavior in global and local modes.

Reason pending: iterative hardening rather than a single patch.

### Post-MVP Hosted Features

Status: planned

- API key authentication and account-scoped dashboards.
- Move beyond template-only flows where hosted behavior is needed.
- Preserve local-first/offline operation as the default mode.

Reason pending: intentionally sequenced after local-first MVP launch.
