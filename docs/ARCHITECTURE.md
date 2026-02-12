# Agentgrade Architecture (v1.2.0)

This document explains how Agentgrade works, why it is structured this way, and what tradeoffs were chosen in v1.2.0.

## Goals

- Improve coding-agent workflow quality using observed behavior, not self-reported claims.
- Keep operational setup minimal (no database, no external service required for core analysis).
- Produce recommendations that are concrete, ranked, and measurable over the next few sessions.
- Stay provider-aware (Codex/OpenAI and Claude/Anthropic) without forking the core pipeline.

## Non-goals

- Not an external AI trend/news tracker.
- Not a general-purpose observability platform.
- Not a replacement for product analytics or enterprise governance tooling.

## Top-level data flow

1. Collect evidence from local transcripts (`collect-evidence.mjs`).
2. Compute deterministic metrics and score baseline (`analyze-evidence.mjs`).
3. Apply semantic lane (embedded runtime output when available, heuristic fallback otherwise).
4. Fuse deterministic + semantic lanes using confidence-gated weighting.
5. Emit diagnoses, top actions (max 3), decision gateway, and validation targets.

## Components

- `bin/agentgrade.mjs`
  - Package installer/uninstaller that copies the skill into `~/.codex/skills/agentgrade` and `~/.claude/skills/agentgrade`.
- `skills/agentgrade/bin/collect-evidence.mjs`
  - Transcript discovery and parsing across Claude/Codex roots.
  - Session-level metrics extraction (tools, errors, retries, token usage, waste, safety signals).
  - Project-context detection (stack, package manager, policy files) and rollups.
- `skills/agentgrade/bin/analyze-evidence.mjs`
  - Deterministic scoring and confidence.
  - Diagnoses and ranked action generation.
  - Semantic-lane fusion and action gateway payload.
- `skills/agentgrade/bin/semantic-judge.mjs`
  - Embedded semantic output normalization/validation.
  - Safe heuristic fallback that never blocks grading.
- `skills/agentgrade/references/*.md`
  - Policy/rubric docs for grading, prompt-source mapping, fusion behavior, and MCP recommendations.
- `tests/*.test.mjs`
  - Replay stability and contract-level evaluation coverage.

## Design reasoning

### 1) Transcript-first evidence

Reasoning:
- Session transcripts are closer to actual behavior than manually written post-hoc summaries.
- The pipeline can compute repeatable metrics (error rates, retry sequences, token usage) directly.

Tradeoff:
- If transcript access is unavailable, confidence must drop and recommendations must be conservative.

### 2) Deterministic baseline before semantics

Reasoning:
- Deterministic telemetry makes score movement auditable and replay-testable.
- Semantic interpretation is useful, but should not be the only lane.

Tradeoff:
- Heuristic rules can underfit nuanced execution quality.
- Embedded semantic lane adds flexibility while preserving deterministic floor behavior.

### 3) Confidence-gated fusion

Reasoning:
- Semantic signals can be high-value when grounded and validated.
- The fusion gate limits semantic influence when confidence is low.

Tradeoff:
- More policy and scoring complexity than deterministic-only systems.
- Requires explicit explainability fields to keep outputs interpretable.

### 4) Shortlist-first MCP policy

Reasoning:
- Most projects need a small set of capability fits, not exhaustive registry crawling.
- Bounded lookup keeps latency and noise lower.

Tradeoff:
- Rare edge servers may be missed unless bounded fallback is triggered.

### 5) Stdlib-only execution scripts

Reasoning:
- Lower install friction and fewer runtime dependency failures.
- Easier portability in locked-down environments.

Tradeoff:
- More internal utility code to maintain versus using third-party parsing/helper libraries.

## Scoring model summary

Deterministic category weights in v1.2.0:

- Reliability: 35%
- Efficiency: 25%
- Safety: 20%
- Scope control: 20%

Coverage penalty is applied for sparse session windows, then semantic fusion is applied:

- Base lane weights: deterministic `0.60`, semantic `0.40`
- Semantic influence is reduced when semantic confidence is below threshold
- Final confidence is also blended using applied lane weights

## Why this is useful in practice

Agentgrade is designed to drive workflow behavior change, not just produce a score:

- Diagnoses map to explicit waste/risk mechanisms.
- Top actions include impact/effort/confidence and success metrics.
- Decision gateway forces next-step choice (plan, execute now, or recommendations only).
- Validation targets are tracked across the next 3 sessions.

## Known limitations

- Recommendations are strongest when at least 3-5 non-trivial sessions are available.
- External ecosystem trends are intentionally out of scope.
- Semantic lane quality depends on evidence quality and payload validity.

## Extension points

- Add/adjust deterministic diagnosis rules in `analyze-evidence.mjs`.
- Tune semantic confidence threshold via `--semantic-confidence-threshold`.
- Extend capability shortlist in `references/mcp-policy.md`.
- Add replay fixtures under `skills/agentgrade/fixtures/replay/` for regression safety.
