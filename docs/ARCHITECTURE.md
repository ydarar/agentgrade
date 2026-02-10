# Architecture

## Goal

Keep the system local-first and separable:

- CLI is the operational control plane.
- Workbench is visualization-only.
- Analysis artifacts are the contract between them.

## Structure

```text
packages/contracts   # shared schema/type contracts
packages/core        # parsing, scoring, analysis, narrative
packages/cli         # hook install/status/doctor/web orchestration
apps/workbench       # optional local UI
```

## Package Dependency Direction

```text
@agentgrade/contracts <- @agentgrade/core <- agentgrade (CLI)
                                     ^
                                     |
                           apps/workbench (artifact consumer)
```

Rules:

- `packages/contracts` has no runtime side effects.
- `packages/core` depends only on contracts and pure utilities.
- `packages/cli` orchestrates filesystem/hook/runtime behavior and may call core.
- `apps/workbench` reads artifacts only; it does not mutate Claude hook configuration.

## Artifact Contracts

Primary project artifact paths:

- `<project>/.agentgrade/sessions/*.analysis.json`
- `<project>/.agentgrade/projects/*.baseline.json`
- `<project>/.agentgrade/hook-events.jsonl`

Artifact metadata fields:

- `schemaVersion`
- `generatedAt`
- `generatedBy`

## Current State

- Package split is implemented across `packages/contracts`, `packages/core`, and `packages/cli`.
- CLI entrypoints are isolated under `packages/cli/src/cli.ts` and `packages/cli/src/hook-runner.ts`.
- Core analysis/parsing logic is isolated under `packages/core/src/**`.
- Shared contracts are isolated under `packages/contracts/src/**`.
- Workbench remains optional and launchable via `agentgrade web`.

## Boundary Rules

- CLI must not depend on workbench internals at runtime.
- Workbench must not mutate hook settings.
- Core analysis remains deterministic and side-effect free where possible.
