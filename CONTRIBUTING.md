# Contributing to agentgrade

Thanks for contributing.

## Monorepo Shape

- `packages/contracts`: shared schema/type contracts.
- `packages/core`: pure parsing/scoring/analysis engine.
- `packages/cli`: CLI runtime, hook install/status/doctor/web orchestration.
- `apps/workbench`: optional visualization UI.

## Development Setup

```bash
npm install
npm --prefix apps/workbench install
```

## Required Checks

Before opening a PR:

```bash
npm run typecheck
npm test
npm run build
npm --prefix apps/workbench run typecheck
npm --prefix apps/workbench run build
```

## Testing Expectations

- Use Red-Green-Refactor for non-trivial behavior changes.
- Add targeted tests for parser edge cases, detector behavior, hook idempotency, and runtime-web flow.
- Keep contracts backward-compatible or add explicit migration/version notes.

## Branch and Commit Style

Use short Conventional Commits:

- `feat: ...`
- `fix: ...`
- `docs: ...`
- `test: ...`
- `chore: ...`
- `refactor: ...`

## Release Workflow

- Keep package versions in lockstep across `packages/contracts`, `packages/core`, and `packages/cli`.
- Record user-visible changes in `CHANGELOG.md`.
- Use:
  - `npm run release:version` to bump workspace package versions together.
  - `npm run release:check` before publish.
  - `npm run release:publish` for manual npm publishing.
- Optional automation is available via `.github/workflows/release.yml`.

## Architecture Expectations

- Keep CLI and workbench boundaries strict.
- Keep core deterministic and side-effect free where possible.
- Treat `packages/contracts` as the source of truth for shared artifact shape.
- Do not silently mutate Claude hook settings.

## Security and Privacy

- Review `SECURITY.md` for networked/sensitive changes.
- Keep local-first behavior as default.
