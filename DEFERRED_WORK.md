# Deferred Work

## Contract Unification and Versioning

Status: in progress

- Keep `packages/contracts` as the single source of truth for artifact shape.
- Remove remaining duplicate artifact/type declarations in `apps/workbench`.
- Add explicit schema migration helpers for backward compatibility.

Reason deferred: requires coordinated changes across CLI, core, and workbench with compatibility tests.

## Runtime-Web Hardening

Status: in progress

- Continue improving global install discovery/diagnostics for `agentgrade web`.
- Add explicit error classes/codes for missing workbench and bad project-path state.
- Expand integration tests around launcher behavior in global and local modes.

Reason deferred: this is iterative hardening rather than a single patch.

## Post-MVP Hosted Features

Status: planned

- API key authentication and account-scoped dashboards.
- Move beyond template-only flows where hosted behavior is needed.
- Preserve local-first/offline operation as the default mode.

Reason deferred: intentionally sequenced after local-first MVP launch.
