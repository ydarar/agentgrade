# agentgrade

`agentgrade` is an npm-distributed installer for the Agentgrade skill pack.
Its job is simple: install, update, and uninstall the `agentgrade` skill so it can be invoked directly in Claude/Codex-style runtimes.

## What this project is

This repository packages V1 of Agentgrade as a skill-first distribution, not as a standalone grading CLI.

- The CLI in this repo is an installer/manager (`npx agentgrade ...`).
- The scoring and optimization behavior lives in the skill files under `skills/agentgrade/`.
- The skill is provider-agnostic: it works from transcript evidence across Claude and Codex session sources.

When invoked (`$agentgrade`), the skill is designed to produce:

- A-F gradecard
- failure and token waste analysis
- prompt/instruction improvements
- MCP recommendations with shortlist-first lookup

## Who this is for

- Teams that want evidence-driven workflow tuning for agent sessions
- People who want a portable skill pack they can share as-is
- Users who want low-friction install via `npx` instead of manual file copying

## Quick start

Install (default):

```bash
npx agentgrade
```

Explicit install:

```bash
npx agentgrade install
```

Uninstall:

```bash
npx agentgrade uninstall
```

Show install path:

```bash
npx agentgrade where
```

## What gets installed

The installer copies:

- `skills/agentgrade/SKILL.md`
- `skills/agentgrade/agents/openai.yaml`
- `skills/agentgrade/references/*`

into:

- `${CODEX_HOME}/skills/agentgrade` if `CODEX_HOME` is set
- `~/.codex/skills/agentgrade` otherwise

For Claude Code environments, you can also copy the same folder to `~/.claude/skills/agentgrade`.

## Repository layout

- `bin/agentgrade.mjs`: npm CLI entrypoint for install/uninstall/where
- `skills/agentgrade/`: the actual skill contract and references
- `skills/README.md`: publish-focused guide for distributing only the skills pack

## After install

In your runtime, run:

```text
$agentgrade
```

## Local development

From this repository:

```bash
node ./bin/agentgrade.mjs --help
CODEX_HOME=/tmp/codex-dev node ./bin/agentgrade.mjs install
CODEX_HOME=/tmp/codex-dev node ./bin/agentgrade.mjs uninstall
```

## Publish to npm

```bash
npm login
npm publish --access public
```
