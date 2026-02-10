# Releasing

This repo publishes three npm packages in lockstep:

- `@agentgrade/contracts`
- `@agentgrade/core`
- `agentgrade`

## Versioning Strategy

- Keep the three runtime packages on the same version.
- Bump them together from the monorepo root:

```bash
npm run release:version
```

- Use `patch`, `minor`, or `major` as needed:

```bash
npm version minor --workspace packages/contracts --workspace packages/core --workspace packages/cli
```

## Pre-Release Validation

```bash
npm run release:check
```

## Publish

Manual publish from root:

```bash
npm run release:publish
```

Or use GitHub Actions `Release` workflow (`workflow_dispatch`) with `NPM_TOKEN` configured.
