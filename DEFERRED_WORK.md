# Deferred Work

## Package Boundary Split

Status: planned

- Move runtime code from root `src/` into:
  - `packages/core`
  - `packages/cli`
  - `packages/contracts`
- Keep `apps/workbench` optional and independently releasable.

Reason deferred: this requires a coordinated file move and import-path update across tests/build scripts.

## Contract Unification

Status: planned

- Introduce a dedicated contracts package and schema migration utilities.
- Remove duplicate UI-local artifact type declarations where possible.

Reason deferred: requires cross-package typing strategy and release sequencing.

## Web Runtime Hardening

Status: in progress

- Complete decoupling from local repo assumptions.
- Continue improving installer/launcher UX for global OSS usage.
