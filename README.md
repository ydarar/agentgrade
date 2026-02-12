# agentgrade

Install and manage the Agentgrade open-standard skill with one command.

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

## What this installs

This package installs:

- `skills/agentgrade/SKILL.md`
- `skills/agentgrade/agents/openai.yaml`
- `skills/agentgrade/references/*`

The installed skill analyzes both Claude and Codex transcript sources (provider-agnostic evidence model).

into:

- `${CODEX_HOME}/skills/agentgrade` if `CODEX_HOME` is set
- `~/.codex/skills/agentgrade` otherwise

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
