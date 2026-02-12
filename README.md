# agentgrade

`agentgrade` is an agent skill for Claude Code and Codex.
This npm package installs the skill into your local skills directory.

The grading workflow runs when you invoke the skill in chat with `$agentgrade`.

## Requirements

- Node.js `>=20`
- Codex or Claude Code

## What the skill does

When you run `$agentgrade`, it is designed to produce:

- top ranked actions (max 5) to improve developer workflow
- A-F gradecard
- failure and token waste analysis
- prompt/instruction improvements
- MCP recommendations with shortlist-first lookup

## Quick start

Install:

```bash
npx agentgrade
```

Use the skill:

1. Open Claude Code or Codex in a repository.
2. Run this in chat:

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
- `skills/agentgrade/agents/openai.yaml`
- `skills/agentgrade/references/*`

into:

- `~/.codex/skills/agentgrade`
- `~/.claude/skills/agentgrade`

No environment variables are required for normal install/uninstall.
