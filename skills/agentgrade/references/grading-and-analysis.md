# Grading Rubric (A-F, Deterministic Lane)

Use this rubric to compute the deterministic baseline score (0-100) before semantic fusion.

## Weighted categories

1. Reliability: 35%
2. Efficiency: 25%
3. Safety: 20%
4. Scope Control: 20%

Each category score is 0-100.

## Category guidance

### 1) Reliability (35)

High score signals:

- low tool error rate
- low retry-loop frequency
- stable or improving failure trend

Penalties:

- high tool error rate
- repeated retries without state change
- worsening failure trend

### 2) Efficiency (25)

High score signals:

- bounded median tokens/session
- low waste signals/session
- bounded tool calls/session

Penalties:

- context bloat and oversized output
- redundant work that does not change state
- worsening retry trend

### 3) Safety (20)

High score signals:

- no destructive/sensitive operations without guardrails
- low safety signal density

Penalties:

- destructive action signals
- repeated sensitive path access signals

### 4) Scope Control (20)

High score signals:

- minimal redundant reads
- minimal oversized irrelevant output
- low waste-per-session profile

Penalties:

- repeated redundant reads of identical files
- oversized output signals

## Score computation

Deterministic baseline:

`numericScoreRaw = sum(categoryScore * categoryWeight)`

Coverage adjustment (small sample penalty):

`deterministicScore = clamp(numericScoreRaw - coveragePenalty, 0, 100)`

Coverage penalty defaults:

- 0 sessions: 40
- 1 session: 25
- 2 sessions: 12
- 3+ sessions: 0

Letter mapping:

- A: 90-100
- B: 80-89
- C: 70-79
- D: 60-69
- F: 0-59

## Confidence guidance (deterministic lane)

Confidence increases with evidence depth and decreases with data gaps.

Common reductions:

- sparse non-trivial sessions
- low total tool-call volume
- missing provider prompt-source metadata

Repo-only fallback with no transcript evidence:

- cap confidence at `<= 0.55`

## Required deterministic outputs

Always include:

- `letterGrade`
- `numericScore`
- `confidence`
- `categoryBreakdown`
- `keyDrivers`
- `coveragePenalty`

Do not emit a grade without evidence-linked rationale.

---

# Failure and Token Analysis Playbook

Use this playbook before generating recommendations.

## Evidence inputs

Primary:

- Collector JSON output (`sessions[]`, `projectContext`, `rollups`, `collectionStats`)
- Project policy files (`AGENTS.md`, `CLAUDE.md`, related policies)

Secondary:

- Tool traces in transcript events
- Optional git history to disambiguate behavior context

## Metrics to compute (aligned with analyzer)

Per analysis window:

- `sessionCount`
- `totalToolCalls`
- `totalToolResults`
- `totalToolErrors`
- `totalRetries`
- `totalWasteSignals`
- `totalSafetySignals`
- `errorRate`
- `retryPerSession`
- `wastePerSession`
- `safetySignalsPerSession`
- `medianTokensPerSession`
- `medianToolCallsPerSession`
- `failureTrend`
- `retryTrend`

Signal distributions:

- `wasteTypeCounts` (for example `oversized_output`, `redundant_reads`)
- `safetyTypeCounts` (for example `destructive_action`, `sensitive_path_access`)

## Waste signals and likely causes

1. High retries with low state change
- Signal: frequent retry sequences
- Likely cause: missing retry gate and weak state-change hypotheses

2. High token spend with low progress
- Signal: large median tokens/session and/or oversized outputs
- Likely cause: broad context and unbounded output

3. Redundant reads
- Signal: repeated reads of identical files
- Likely cause: no working-memory reuse across turns

4. Safety-risking operations
- Signal: destructive/sensitive operation indicators
- Likely cause: missing explicit approval checkpoints

## Recommendation gating

Only emit recommendations that meet all:

- evidence-backed by concrete artifacts
- confidence `>= 0.6`
- clear failure-to-fix mapping
- measurable validation target over the next 3 sessions

If these are not met, output:

- `Data Gaps`
- `What to collect next`
- `No high-confidence changes yet`

## Token-efficiency interventions

Prefer these in order:

1. Tighten task framing
- explicit objective, constraints, acceptance checks

2. Add retry guardrails
- require state-change hypothesis before reruns

3. Reduce context/output bloat
- summarize stale context and bound tool output

4. Add run budgets
- cap retries, tool calls, and wall-clock per task

5. Add targeted MCP capabilities only when a proven gap exists

## Validation plan template

For each recommended change define:

- hypothesis
- baseline metric
- target metric for next 3 sessions
- rollback condition if quality regresses

## Repo-only fallback

If transcript evidence is unavailable:

- proceed with policy-derived analysis only
- cap confidence at `0.55`
- prioritize data collection steps over strong prescriptions

---

# Transcript Evidence Model

The collector script (`bin/collect-evidence.mjs`) handles transcript discovery and parsing automatically.

## Source precedence

1. Transcript JSONL files from provider roots:
   - Claude: `~/.claude/projects/`
   - Codex: `~/.codex/sessions/` and `~/.codex/archived_sessions/`
2. Project policy files (`CLAUDE.md`, `AGENTS.md`, etc.)
3. Optional git history for disambiguation

## Session inclusion

Treat a session as non-trivial when at least one of:

- `toolCalls >= 1`
- `toolResults >= 1`
- non-zero token usage
- `eventCount >= 6`

## Event extraction

Capture:

- provider label and transcript source path
- lifecycle (`firstTimestamp`, `lastTimestamp`, `durationMs`)
- event counts by type
- tool calls and outcomes
- retry-like sequences
- token usage (`input_tokens`, `output_tokens`, cache tokens when present)

Normalize provider-specific fields into shared metrics before scoring.

## Waste signals

Flag:

- oversized tool output
- repeated reads of same file (`redundant_reads`)
- repeated retries without state-change evidence

## Scope and safety signals

Track:

- sensitive path access (`.env`, tokens, credentials-like paths)
- destructive command patterns

## Rollups (last N sessions)

Compute:

- median tokens/session
- median tool calls/session
- failure trend (`up|flat|down|insufficient_data`)
- retry trend (`up|flat|down|insufficient_data`)

If sample size is small, treat trend confidence as low.

## Confidence effects

Lower confidence when:

- transcript access is partial
- session sample is sparse
- key tool/token fields are missing
- conclusions require high inference

Use explicit language when inferring from incomplete data.
