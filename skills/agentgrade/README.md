# Agentgrade Skill

Open-standard workflow optimization skill for Claude Code and Codex using transcript evidence and weighted A-F grading.

Install/activation and end-user usage are documented in [`../../README.md`](../../README.md). This file focuses on internals and reasoning.

For a top-down architecture writeup, see [`../../docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md).

## Architecture overview

The skill uses a 6-step workflow designed to keep execution lean while preserving evidence quality.

1. Collect evidence (`bin/collect-evidence.mjs`)
2. Run hybrid analysis baseline (`bin/analyze-evidence.mjs`)
3. Load references (`references/*.md`)
4. Fetch one live provider prompt-guidance source
5. Generate grade, diagnoses, and top actions
6. Run MCP lookup only when a proven capability gap exists

### Core modules

- `bin/collect-evidence.mjs`
  - Discovers and parses Claude/Codex transcript JSONL
  - Extracts tool/error/retry/token/waste/safety signals
  - Detects project context (stack, package manager, policy files)
  - Computes trend rollups
- `bin/analyze-evidence.mjs`
  - Computes deterministic scores and confidence
  - Applies semantic lane fusion (confidence-gated)
  - Produces diagnoses, objective best-practice control audit, ranked actions, decision gateway, and validation plan
- `bin/semantic-judge.mjs`
  - Validates/normalizes embedded semantic payloads
  - Provides safe heuristic fallback when embedded payloads are missing/invalid

## Design reasoning

### Why transcript-first

Transcript events are directly observable behavior. This reduces ambiguity compared with repo-only static analysis and supports trend tracking over time.

### Why deterministic + semantic lanes

Deterministic telemetry gives repeatable, testable baselines. Semantic interpretation captures intent quality and environment fit. The fusion model uses confidence gating so semantic signals cannot dominate when weak.

### Why shortlist-first MCP

Most repos need a small set of high-fit capabilities. Shortlist-first plus bounded fallback avoids expensive and noisy full-registry scans by default.

### Why stdlib-only scripts

Node stdlib-only execution lowers install friction and reduces dependency breakage in local environments where this skill is typically run.

## Scoring model (v1.2.0)

Deterministic categories:

- reliability: 35%
- efficiency: 25%
- safety: 20%
- scopeControl: 20%

Notes:

- Coverage penalties apply when session sample size is sparse.
- Semantic fusion uses confidence-adjusted weighting plus confidence-tier delta caps to prevent oversized grade swings from semantic variance.
- When semantic outliers hit cap limits, fused score is kept inside the deterministic letter-grade band to reduce run-to-run letter flips.
- Prompt-orchestration and MCP-policy checks are scored via deterministic control coverage (`present|partial|missing|unknown`) in `objectiveSignals`.
- Ranked actions are confidence-gated (`>=0.60`) and prioritized for evidence-backed and objective policy gaps over generic proactive defaults.
- Final `numericScore` maps to fused score.

## Output surfaces

- Analyzer output (`analyze-evidence.mjs`):
  - structured JSON contract for deterministic/replay testing
  - objective control coverage and policy-evidence sufficiency signals
  - optional markdown format for human inspection
- Skill-run report (from `SKILL.md` contract):
  - concise executive brief format
  - max 3 ranked actions
  - explicit decision gate (plan now / execute now / recommendations only)

## Evidence model

- Latest 5 non-trivial sessions by default (excluding likely in-progress transcripts modified in the last 120s)
- Providers:
  - Claude: `~/.claude/projects/`
  - Codex: `~/.codex/sessions/`, `~/.codex/archived_sessions/`
- Project policy files (`AGENTS.md`, `CLAUDE.md`, etc.)
- No hard dependency on `.agentgrade/*` artifacts

## What this is and is not

- Useful for: workflow quality trends in your own agent usage patterns.
- Not designed for: external AI ecosystem/news trend monitoring.

## Replay tests

Run from repo root:

```bash
npm run test:replay
```

This verifies:

- gradecard stability
- diagnosis/action ordering stability
- deterministic repeatability
- provider-source confidence behavior
- embedded semantic payload acceptance and fallback safety

## File map

- `SKILL.md`: runtime workflow contract
- `agents/openai.yaml`: agent metadata and default runtime instructions
- `references/grading-and-analysis.md`: deterministic grading and evidence rubric
- `references/prompt-guidance.md`: provider-to-source mapping policy
- `references/mcp-policy.md`: capability-gap MCP policy
- `references/semantic-rubric.md`: semantic lane rubric
- `references/fusion-policy.md`: deterministic/semantic fusion policy
- `fixtures/replay/*.json`: replay fixtures for regression tests
