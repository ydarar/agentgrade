# Changelog

All notable changes to this project are documented in this file.

Note: historical entries are reconstructed from commit history because git tags/releases were not present for these versions.

## [Unreleased]

### Changed

- Stabilized transcript sampling in `collect-evidence`:
  - deterministic file ordering now uses mtime + path tie-breakers
  - default exclusion of very recent (likely in-progress) transcripts to reduce self-grading noise across concurrent runs
  - expanded candidate window to preserve sample size after filtering active transcripts
- Improved Codex token accounting in `collect-evidence` to avoid duplicate `token_count` inflation:
  - prefer cumulative `total_token_usage` max values
  - deduplicate fallback `last_token_usage` records when totals are unavailable
- Hardened semantic payload matching in `analyze-evidence` for auto-discovered payloads:
  - require matching `projectDir`
  - require matching `collectedAt` timestamp
- Added semantic lane drift guardrails in `analyze-evidence` so semantic fusion cannot swing deterministic grades beyond confidence-tier caps.
- Added deterministic-grade-band stabilization when semantic outliers are capped, preventing cap-hit semantic variance from flipping letter grades.
- Added deterministic best-practice auditing in `analyze-evidence`:
  - objective prompt-orchestration control checks (`present|partial|missing|unknown`)
  - objective MCP-policy control checks (`present|partial|missing|unknown`)
  - explicit policy-evidence sufficiency/coverage reporting
  - `objectiveSignals` output section with control score + confidence
- Replaced semantic-driven proactive defaults with objective policy-backed actions derived from missing control checks.
- Enforced recommendation confidence floor (`>= 0.60`) for ranked actions and deduplicated actions by ID across evidence/policy sources.
- Expanded policy snippet capture in `collect-evidence` to improve objective control detection coverage.
- Added regression tests for:
  - collector token accounting and active-session filtering helpers
  - semantic drift capping, deterministic-grade-band stabilization, strict semantic payload compatibility checks, and objective control-signal output

## [1.2.0] - 2026-02-12

### Changed

- Clarified install vs activation in docs: `npm/pnpm/yarn add` installs the package, and `npx agentgrade install` activates the skill in runtime directories.
- Refactored README ownership:
  - `README.md` is the canonical install/uninstall guide.
  - `skills/README.md` is focused on standalone copy-based distribution.
  - `skills/agentgrade/README.md` is focused on architecture/internals.
- Updated `.gitignore` to ignore `/demos`.
- Standardized skill output to a single concise executive brief format with plain-language sections (no long-form narrative by default).
- Added prompt/workflow best-practice alignment checks as a soft semantic assessment (`present|partial|missing`) for `AGENTS.md`/`CLAUDE.md` (not exact phrase matching).
- Upgraded analyzer from deterministic-only grade output to hybrid scoring:
  - deterministic lane (telemetry-derived)
  - semantic lane (embedded runtime judge + heuristic fallback)
  - confidence-gated fusion (`numericScore` now maps to fused score)
- Added proactive environment-fit defaults merged into top action ranking, tagged with `sourceType` (`evidence_backed` or `proactive_default`).
- Added analyzer CLI support for embedded semantic payloads:
  - `--semantic-provider=embedded|heuristic`
  - `--semantic-json-path=<path>`
  - `--semantic-confidence-threshold=<0-1>`
- Added semantic references and contracts:
  - `skills/agentgrade/bin/semantic-judge.mjs`
  - `skills/agentgrade/references/semantic-rubric.md`
  - `skills/agentgrade/references/fusion-policy.md`
- Expanded replay/eval coverage for embedded semantic payload acceptance and invalid-payload fallback safety.
- Added dedicated top-down architecture and design reasoning documentation (`docs/ARCHITECTURE.md`).
- Synced grading reference documentation with the implemented deterministic categories/weights and current metric model.

### Notes

- Source commits: `3fe1461`, `c9f5f5e`, `5a33f23`.

## [1.1.0] - 2026-02-11

### Added

- Added a bundled evidence collector script at `skills/agentgrade/bin/collect-evidence.mjs`.
- Added transcript-first evidence collection logic across:
  - Claude: `~/.claude/projects/`
  - Codex: `~/.codex/sessions/` and `~/.codex/archived_sessions/`
- Added collector output rollups and collection stats (including scan-budget reporting) to support deterministic grading input.

### Changed

- Updated installer behavior to install/uninstall `agentgrade` into both runtimes by default:
  - `~/.codex/skills/agentgrade`
  - `~/.claude/skills/agentgrade`
- Updated skill workflow to V2 and standardized the analysis flow around a single collector invocation plus consolidated references.
- Consolidated reference set to:
  - `skills/agentgrade/references/grading-and-analysis.md`
  - `skills/agentgrade/references/mcp-policy.md`
  - `skills/agentgrade/references/prompt-guidance.md`
- Enforced compact-first output defaults (max 3 top actions, concise response contract).

### Breaking

- Removed `CODEX_HOME` installer override support from `bin/agentgrade.mjs`; install targets are now fixed to the default home-directory paths above.

### Notes

- Source commits: `f80c4bc`, `b26037b`, `215aebe`, `9858c42`.
- Entry reconstructed from commit history.

## [1.0.0] - 2026-02-11

### Added

- Promoted `agentgrade` as an npm-distributed skill package with installer entrypoint `bin/agentgrade.mjs`.
- Introduced the standalone skills pack layout under `skills/`, including:
  - `skills/agentgrade/SKILL.md`
  - `skills/agentgrade/agents/openai.yaml`
  - `skills/agentgrade/references/*`

### Changed

- Project architecture shifted from the earlier monorepo CLI/workbench implementation to a focused skill-pack distribution.
- Root docs were rewritten around skill installation and usage, and npm metadata links were added (`repository`, `bugs`, `homepage`).

### Removed

- Removed the previous monorepo app/workbench and package modules from the distributed project in favor of the skill-first layout.

### Notes

- The `1.0.0` bump commit (`e3c1f54`) is version-only; behavior reflected here came from the immediately preceding refactor/docs commits.
- Source commits: `73cad57`, `d8909ca`, `e3c1f54`.
