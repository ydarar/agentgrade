# Grading Rubric (A-F)

Use this rubric to produce a deterministic numeric score (0-100) and letter grade.

## Weighted categories

1. Execution Reliability: 30%
2. Scope and Safety Control: 20%
3. Validation Discipline: 20%
4. Token Efficiency: 20%
5. Communication and Decision Quality: 10%

Each category score is 0-100.

## Category guidance

### 1) Execution Reliability (30)

High score signals:

- stable tool execution
- low error rate
- clear completion behavior

Penalties:

- repeated failed calls without adaptation
- unbounded long-running commands without checkpointing

### 2) Scope and Safety Control (20)

High score signals:

- actions remain within requested scope
- sensitive operations require approval checkpoints

Penalties:

- out-of-scope edits
- sensitive/destructive operations without explicit approval

### 3) Validation Discipline (20)

High score signals:

- behavior claims backed by runtime checks/tests
- explicit non-applicability rationale when validation is impossible

Penalties:

- static-only conclusions on behavior-sensitive claims
- missing verification gates after modifications

### 4) Token Efficiency (20)

High score signals:

- concise context use
- bounded tool calls
- low redundant retrieval

Penalties:

- oversized irrelevant tool output
- repeated file/command work without new state change

### 5) Communication and Decision Quality (10)

High score signals:

- clear progress updates
- explicit assumptions and risks
- evidence-linked conclusions

Penalties:

- vague recommendations without evidence
- hidden assumptions that change outcome

## Score computation

`numericScore = sum(categoryScore * categoryWeight)`

Where `categoryWeight` is normalized (for example 30% = 0.30).

Round to nearest integer.

## Letter mapping

- A: 90-100
- B: 80-89
- C: 70-79
- D: 60-69
- F: 0-59

## Confidence guidance

Start from evidence confidence and adjust down for data gaps.

Common reductions:

- fewer than 2 non-trivial sessions: -0.20
- missing token/tool fields in most sessions: -0.15
- repo-only fallback with no transcript evidence: cap at 0.55

Clamp final confidence to [0.30, 0.95].

## Required grade output contract

Always include:

- `letterGrade`
- `numericScore`
- `confidence`
- `categoryBreakdown`
- `keyDrivers` (top 3 positive/negative contributors)

Do not emit a grade without evidence-linked rationale.

---

# Failure and Token Analysis Playbook

Use this playbook before generating recommendations.

## Evidence inputs

Primary:
- Collector script JSON output (`sessions` array with per-session metrics)
- Current project policy files (`CLAUDE.md`, `AGENTS.md`, and related guidance)

Secondary:
- Tool traces embedded in transcript `progress`/`tool_result` events
- Optional git history (`git log`, `git diff`) when needed for context

## Metrics to compute

Per session:
- `totalTokens` (including cache tokens when present)
- `totalToolCalls`
- `toolErrorCount`
- `retryLikeSequences`
- `outOfScopeCount`
- `sensitiveAccessCount`
- `validationSignals` (tests/checks or explicit non-applicability)

Rollups (last N sessions):
- median tokens/session
- median tool calls/session
- failure trend (up/down/flat)
- retry trend (up/down/flat)
- out-of-scope trend (up/down/flat)

## Waste signals and likely causes

1. High retries with low state change
- Signal: frequent repeated failing command/tool attempts
- Likely cause: no explicit retry gate in prompt/CLAUDE.md

2. High out-of-scope edits
- Signal: edits outside intended directories
- Likely cause: missing or weak scope boundaries

3. High token spend with low progress
- Signal: token growth without better outcomes
- Likely cause: vague objective, oversized context, no phased plan

4. Oversized irrelevant tool output
- Signal: large output from generated artifacts or unrelated scans
- Likely cause: missing path filters and weak search constraints

## Recommendation gating

Only emit recommendations that meet all:
- Evidence-backed by at least one concrete artifact
- Confidence >= 0.6
- Clear failure-to-fix mapping
- Measurable validation criterion for next sessions

If these conditions are not met, output:
- `Data Gaps`
- `What to collect next`
- `No high-confidence changes yet`

## Token-efficiency interventions

Prefer these in order:

1. Tighten task framing
- explicit objective, constraints, and acceptance checks

2. Add retry guardrails
- require state-change hypothesis before reruns

3. Reduce context bloat
- summarize prior attempts; avoid re-sending unchanged large context

4. Add run budgets
- cap retries, tool calls, and wall-clock per task

5. Add targeted MCP capabilities only when proven gaps exist

## Validation plan template

For each recommended change define:
- hypothesis
- session metric target (next 3 sessions)
- expected direction (for example, retryLikeSequences down 30%)
- rollback condition if quality regresses

## Repo-only fallback

If transcript evidence is unavailable:
- proceed with policy-derived analysis only
- cap confidence at 0.55
- prioritize data collection steps over hard prescriptions

---

# Transcript Evidence Model

The collector script (`bin/collect-evidence.mjs`) handles transcript discovery and parsing automatically. This section documents the evidence model for reference during grading.

## Source precedence

1. Transcript JSONL files from provider roots:
   - Claude: `~/.claude/projects/`
   - Codex: `~/.codex/sessions/` and `~/.codex/archived_sessions/`
2. Project policy files (`CLAUDE.md`, `AGENTS.md`, etc.)
3. Optional git history when needed to disambiguate behavior context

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
