# Agentgrade Skill

Open-standard workflow optimization skill using Claude and Codex transcript evidence with weighted A-F grading.

## Use

Run `$agentgrade` in a repository where Claude or Codex transcripts are available.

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
- `agents/openai.yaml`: skill metadata/prompt
- `references/`: supporting policies/rubrics
