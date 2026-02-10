# Contributing to agentgrade

Thanks for contributing.

## Project Shape

- `agentgrade` CLI is the control plane and local artifact orchestrator.
- `@agentgrade/workbench` is an optional visualization package.
- Data artifacts are local-first under `<project>/.agentgrade/`.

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

## Branch and Commit Style

- Use short Conventional Commits:
  - `feat: ...`
  - `fix: ...`
  - `docs: ...`
  - `test: ...`
  - `chore: ...`
  - `refactor: ...`

## Architecture Expectations

- Keep CLI and workbench concerns separated.
- Treat hook/runtime behavior as explicit and idempotent.
- Keep analysis artifacts backward-compatible; evolve with schema versioning.

## Security and Privacy

- Review `SECURITY.md` before introducing networked or sensitive features.
- Keep local-first behavior as default.
