# Releasing

This repo publishes four npm packages in lockstep:

- `@agentgrade/contracts`
- `@agentgrade/core`
- `agentgrade`
- `@agentgrade/workbench`

## Versioning Strategy

- Keep all four packages on the same version.
- Bump them together:

```bash
npm run release:version
```

- Use `patch`, `minor`, or `major` as needed:

```bash
npm version minor \
  --workspace packages/contracts \
  --workspace packages/core \
  --workspace packages/cli
npm version minor --prefix apps/workbench
```

## Pre-Release Validation

```bash
npm run release:check
npm --prefix apps/workbench run typecheck
npm --prefix apps/workbench run build
```

## Publish

Manual publish from root:

```bash
npm run release:publish
npm publish --prefix apps/workbench --access public
```

Or use GitHub Actions `Release` workflow (`workflow_dispatch`) with `NPM_TOKEN` configured.

## Release Workflow Guardrails

The GitHub Actions release job enforces:

- lockstep versions across all four packages
- required git tag on `HEAD` (`v<version>`)
- npm version existence check before publish
- npm provenance publish for each package

## Recommended Sequence

1. Run all validation commands locally.
2. Bump versions and update changelog.
3. Commit and push.
4. Tag the release (`git tag vX.Y.Z`), then push tags.
5. Run the `Release` workflow.
