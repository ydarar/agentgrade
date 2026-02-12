# Agentgrade Skill

Open-standard workflow optimization skill using Claude and Codex transcript evidence with weighted A-F grading.

## Use

1. Install the skill via the npm package:

```bash
npx agentgrade install
```

For Claude Code install target:

```bash
AGENT_HOME="$HOME/.claude" npx agentgrade install
```

2. Open Claude Code or Codex in your repository.
3. Invoke `$agentgrade` in chat.

## Architecture

The skill uses a **4-step lean workflow** designed to minimize tool calls (~5 total):

1. **Collect evidence** (1 Bash call) — runs `bin/collect-evidence.mjs` to discover and parse all Claude/Codex transcripts for the project, detect stack/policy files, and compute rollup metrics. Outputs JSON to stdout.
2. **Load references** (3 Read calls) — reads 3 consolidated reference files (grading rubric, MCP policy, prompt guidance).
3. **Grade and recommend** (0 tool calls) — inline analysis using collected evidence and reference material.
4. **MCP lookup** (0-3 WebFetch, conditional) — only when a proven capability gap is identified.

### Collector script

The `bin/collect-evidence.mjs` script can be run standalone for debugging:

```bash
# JSON output (default)
node skills/agentgrade/bin/collect-evidence.mjs /path/to/project

# Human-readable markdown
node skills/agentgrade/bin/collect-evidence.mjs --format=markdown /path/to/project

# Limit to 3 sessions
node skills/agentgrade/bin/collect-evidence.mjs --limit=3 /path/to/project
```

It uses only Node.js stdlib (no dependencies) and handles:
- Claude transcript discovery (`~/.claude/projects/`)
- Codex transcript discovery (`~/.codex/sessions/`, `~/.codex/archived_sessions/`)
- Stream-parsing JSONL files (memory-safe for large files)
- Per-session metric extraction (tools, errors, retries, tokens, waste, scope/safety)
- Project context detection (stack, package manager, policy files)
- Rollup computation (medians, trends)

## Evidence model

- Transcript-first across providers (latest 5 non-trivial sessions by default):
  - Claude: `~/.claude/projects/`
  - Codex: `~/.codex/sessions/` and `~/.codex/archived_sessions/`
- Project policy files (`CLAUDE.md`, `AGENTS.md`, etc.)
- No required dependency on `.agentgrade/*` artifacts
- MCP discovery uses shortlist-first lookup with bounded fallback (not full-registry crawl by default)

## Output contract

The skill always includes:

- `Evidence Snapshot`
- `Gradecard (A-F)`
- `Failure Analysis`
- `Token Waste Analysis`
- `Prompt Improvements`
- `Instruction File Draft/Patch` (`CLAUDE.md` or `AGENTS.md`)
- `MCP Recommendations` (or deferred)
- `Validation Plan`
- `Sources`

## Files

- `SKILL.md`: skill workflow contract
- `bin/collect-evidence.mjs`: transcript collector script
- `agents/openai.yaml`: skill metadata/prompt
- `references/`: supporting policies/rubrics (3 consolidated files)
