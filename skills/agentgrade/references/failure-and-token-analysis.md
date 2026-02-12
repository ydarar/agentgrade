# Failure and Token Analysis Playbook

Use this playbook before generating recommendations.

## Evidence inputs

Primary:
- Transcript JSONL files from provider roots (default: latest 5 non-trivial sessions):
  - Claude: `~/.claude/projects/`
  - Codex: `~/.codex/sessions/`, `~/.codex/archived_sessions/`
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
