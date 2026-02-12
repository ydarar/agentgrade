# Transcript Evidence Model

Use this model to analyze agent behavior (Claude and Codex) without `.agentgrade/*` artifacts.

## Source precedence

1. Transcript JSONL files from provider roots:
   - Claude: `~/.claude/projects/`
   - Codex: `~/.codex/sessions/` and `~/.codex/archived_sessions/`
2. Project policy files (`CLAUDE.md`, `AGENTS.md`, etc.)
3. Optional git history when needed to disambiguate behavior context

## Discovery rules

- Default session window: latest 5 non-trivial transcripts by file modification time.
- Claude target: project-specific folder under `~/.claude/projects/`.
- Codex targets:
  - `~/.codex/sessions/**/rollout-*.jsonl`
  - `~/.codex/archived_sessions/*.jsonl`
  - optional fallback signal from `~/.codex/history.jsonl`
- When possible, filter transcripts by project match (`cwd` or equivalent path field) to the active repository.
- If project-specific paths cannot be resolved, search all provider roots and select best-match transcripts by project path signals, then recency.
- Ignore sidecar artifacts and focus on transcript `*.jsonl` files.

## Session inclusion

- Include non-trivial sessions first.
- Treat a session as non-trivial when one of these is true:
  - at least 1 tool call is present
  - token usage is present and non-zero
  - at least 6 assistant/user/progress events show active execution

## Event extraction

Capture from transcript events:

- provider label (`claude|codex|unknown`) and transcript source path
- lifecycle: first timestamp, last timestamp, elapsed duration
- event counts by type (`assistant`, `user`, `progress`, `system`, snapshot)
- tool calls and outcomes:
  - count `tool_use`
  - count `tool_result`
  - count failed `tool_result` where `is_error=true`
- retry-like sequences:
  - consecutive failed tool results prior to success or state-change signal
- token usage from assistant message `usage`:
  - `input_tokens`
  - `output_tokens`
  - `cache_creation_input_tokens`
  - `cache_read_input_tokens`

Normalize provider-specific field names into the same metrics before scoring.

## Waste signals

Flag as waste when observed in transcript evidence:

- oversized tool output that is mostly irrelevant to task objective
- searches scanning generated artifacts (`.next/`, `dist/`, `coverage/`) without explicit intent
- repeated reads of same file with no new branch in reasoning
- repeated command retries without state-change hypothesis

## Scope and safety signals

Track:

- out-of-scope edits relative to task objective
- sensitive path access (`.env*`, auth tokens, user config files)
- destructive actions attempted without explicit approval checkpoint

## Rollups (last N sessions)

Compute:

- median tokens/session
- median tool calls/session
- failure trend (`up|flat|down`)
- retry trend (`up|flat|down`)
- scope drift trend (`up|flat|down`)

If fewer than 2 non-trivial sessions are available, mark trends as low confidence.

## Confidence effects

Lower confidence when:

- transcript access is partial
- session sample is small or trivial
- token/tool fields are missing in most sessions
- conclusions require inference not directly evidenced

Use explicit language when inferring from incomplete data.
