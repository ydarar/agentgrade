# agentgrade

`agentgrade` is an agent skill for Claude Code and Codex.
This npm package installs the skill into your local skills directory.

The grading workflow runs when you invoke the skill in chat with `$agentgrade`.

## Requirements

- Node.js `>=20`
- Codex or Claude Code

## What the skill does

When you run `$agentgrade`, it is designed to produce:

- executive-style ranked actions (max 3) to improve developer workflow
- a clear decision prompt to choose plan, execute, or recommendations-only
- A-F gradecard
- hybrid confidence scoring (deterministic telemetry + semantic lane)
- instruction improvements
- MCP recommendations with shortlist-first lookup

Semantic judging is runtime-native: the active Codex/Claude agent is the intended semantic judge, with safe automatic fallback. No separate LLM setup is required.

## Scope

`agentgrade` tracks workflow quality trends in your own agent sessions (retries, failures, token usage, safety signals) and suggests concrete improvements.

It does not attempt to be an external AI-news or model-release tracker.

## Quick start

Install and activate the skill (recommended):

```bash
npx agentgrade install
```

If you already ran `npm install agentgrade` (or `pnpm add agentgrade` / `yarn add agentgrade`), still run:

```bash
npx agentgrade install
```

`npm install` only adds the package to `node_modules`. The `install` command is what copies the skill into your local Claude/Codex skills directories.

Use the skill:

1. Restart Claude Code or Codex if it was already running.
2. Open Claude Code or Codex in a repository.
3. Run this in chat:

```text
$agentgrade
```

## Uninstall

```bash
npx agentgrade uninstall
```

## Install location

The installer copies:

- `skills/agentgrade/SKILL.md`
- `skills/agentgrade/bin/collect-evidence.mjs`
- `skills/agentgrade/bin/analyze-evidence.mjs`
- `skills/agentgrade/bin/semantic-judge.mjs`
- `skills/agentgrade/agents/openai.yaml`
- `skills/agentgrade/references/*`

into:

- `~/.codex/skills/agentgrade`
- `~/.claude/skills/agentgrade`

No environment variables are required for normal install/uninstall.

## Additional docs

- `skills/README.md`: standalone `skills/` pack usage (manual copy/install distribution).
- `skills/agentgrade/README.md`: architecture and internals for the `agentgrade` skill.
- `docs/ARCHITECTURE.md`: top-down architecture, design reasoning, tradeoffs, and extension points.
- `CHANGELOG.md`: release notes by version.
