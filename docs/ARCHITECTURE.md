# Architecture

## Goal

Keep the system local-first and separable:

- CLI remains the operational control plane.
- Workbench remains visualization-only.
- Analysis artifacts are the contract between them.

## Target Structure

```text
packages/core        # parsing, scoring, analysis, shared contracts
packages/cli         # hook init/status/doctor, local orchestration, CLI UX
packages/contracts   # versioned JSON schema + migrations
apps/workbench       # optional UI consuming local artifacts
```

## Current State (Incremental)

- Core/runtime boundaries already exist under `src/core` and `src/runtime`.
- `agentgrade web` launches workbench via runtime launcher.
- Workbench reads explicit project artifact paths via env contract.
- Workbench packaging is now independent (`@agentgrade/workbench`).

## Contracts

Primary artifact path contract:

- `<project>/.agentgrade/sessions/*.analysis.json`
- `<project>/.agentgrade/projects/*.baseline.json`
- `<project>/.agentgrade/hook-events.jsonl`

Artifact metadata:

- `schemaVersion`
- `generatedAt`
- `generatedBy`

## Boundary Rules

- CLI must not depend on workbench internals at runtime.
- Workbench must not mutate hook configuration.
- Core analysis logic remains deterministic and side-effect free where possible.
