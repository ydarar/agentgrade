# Agentgrade Skill

Open-standard workflow optimization skill using Claude and Codex transcript evidence with weighted A-F grading.

Install/activation and end-user usage are documented in [`../../README.md`](../../README.md).
This file focuses on skill internals and architecture.

## Architecture

The skill uses a **6-step lean workflow** designed to minimize tool calls (~7 baseline):

1. **Collect evidence** (1 Bash call) — runs `bin/collect-evidence.mjs` to discover and parse all Claude/Codex transcripts for the project, detect stack/policy files, and compute rollup metrics. Outputs JSON to stdout.
2. **Deterministic baseline** (1 Bash call) — runs `bin/analyze-evidence.mjs` on collector output for stable grade/diagnosis/action baseline.
3. **Load references** (3 Read calls) — reads 3 consolidated reference files (grading rubric, MCP policy, prompt guidance).
4. **Fetch provider prompt source** (1 WebFetch call, mandatory) — pulls live prompt best-practice guidance from OpenAI (Codex/OpenAI runtime) or Anthropic (Claude/Anthropic runtime).
5. **Grade and recommend** (0 tool calls) — inline analysis using deterministic baseline + collected evidence + references, including a soft semantic alignment check against agent instruction files (`AGENTS.md`/`CLAUDE.md`) for workflow-orchestration intent (not exact phrase matching).
6. **MCP lookup** (0-3 WebFetch, conditional) — only when a proven capability gap is identified.

For deterministic local execution (MVP), the skill pack includes:
- `bin/analyze-evidence.mjs` — deterministic scoring + diagnosis + action ranking from collector JSON.
- `fixtures/replay/*.json` — replay fixtures and expected outputs for regression checks.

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
- `Top Actions (max 3)`
- `Action Gateway` (choose plan, execute, or recommendations-only)
- `Gradecard (A-F)`
- `Instruction File Draft/Patch` (`CLAUDE.md` or `AGENTS.md`)
- `MCP Recommendations` (or deferred)
- `Validation Plan`
- `Sources`

Default mode is compact-first (no long-form narrative sections unless explicitly requested), using terminal-friendly labeled blocks:

- `AGENTGRADE REPORT (COMPACT)`
- `[GRADE]`, `[KEY DRIVERS]`, `[EVIDENCE WINDOW]`
- `[TOP ACTIONS]`, `[ACTION GATEWAY]`, `[EXECUTION CARDS]`
- `[MCP]`, `[VALIDATION TARGETS: NEXT 3 SESSIONS]`, `[SOURCES]`

Use key-value lines where possible (`field=value`) for scanability in CLI output.

## Deterministic replay tests

Replay tests validate that analyzer outputs stay stable for fixed evidence inputs.

Run from repo root:

```bash
npm run test:replay
```

This verifies:
- gradecard stability (letter + numeric score + confidence)
- diagnosis/action ID ordering stability
- deterministic repeatability (same input -> same output)
- provider-source confidence behavior

## Files

- `SKILL.md`: skill workflow contract
- `bin/collect-evidence.mjs`: transcript collector script
- `bin/analyze-evidence.mjs`: deterministic analyzer script
- `agents/openai.yaml`: skill metadata/prompt
- `references/`: supporting policies/rubrics (3 consolidated files)
- `fixtures/replay/`: deterministic replay evidence + expected outputs
