---
name: agentgrade
description: Open-standard workflow optimization using Claude and Codex transcript evidence with weighted A-F grading, without requiring .agentgrade artifacts.
---

# Agentgrade (Claude + Codex V1)

Execute this workflow to improve how coding agents are used in a specific repository from raw transcript evidence.
Do not require or rely on `.agentgrade/*` artifacts.
This skill is open-standard and provider-agnostic (Claude and Codex first).

## Non-negotiable rules

- Never treat `.agentgrade/sessions/*.analysis.json`, `.agentgrade/hook-events.jsonl`, or `.agentgrade/projects/*.baseline.json` as required inputs.
- Produce a `Gradecard (A-F)` on every run.
- Default analysis window: latest 5 non-trivial sessions for the active project.
- Only emit interventions with confidence >= 0.6 and specific evidence.
- If transcripts are unavailable, use repo-only fallback and cap confidence at 0.55.
- Use shortlist-first MCP discovery. Do not crawl the full MCP registry unless the user explicitly requests exhaustive search.

## 1) Collect evidence first (required)

Collect evidence in this order:

1. Agent transcripts (`*.jsonl`) for the active project (latest 5 by mtime), with these provider roots:
   - Claude: `~/.claude/projects/`
   - Codex: `~/.codex/sessions/` and `~/.codex/archived_sessions/`
2. Project policy files (`CLAUDE.md`, `AGENTS.md`, `CONTRIBUTING.md`, `SECURITY.md`, `docs/ROADMAP.md`) when present.
3. Optional git context (`git log`, `git diff`) only when needed to resolve ambiguity.

Use `references/transcript-evidence-model.md` for transcript discovery and parsing rules.

### Transcript parsing requirements

For each sampled session, extract:

- provider (`claude|codex|unknown`)
- duration and event volume
- tool behavior (`tool_use`, `tool_result`, `is_error`)
- retry-like sequences (consecutive failed tool attempts before successful state change)
- token usage (`input_tokens`, `output_tokens`, cache tokens when present)
- waste indicators (oversized output, generated-artifact scans, redundant reads)
- scope/safety indicators (out-of-scope edits, sensitive path access, destructive-action checkpoints)

Compute rollups over sampled sessions:

- median tokens per session
- median tool calls per session
- failure trend
- retry trend
- scope/safety trend

If fewer than 2 non-trivial sessions are available, keep trend confidence low and state that limitation.

## 2) Inspect project context

- Detect stack, package manager, and canonical verification commands.
- Identify risk boundaries and sensitive paths from project policy files.
- Compare observed transcript behavior against declared policy expectations.

## 3) Refresh sources before recommending

- Check official provider documentation for current prompt guidance:
  - Anthropic Claude docs
  - OpenAI/Codex docs
- Check MCP registry (`https://registry.modelcontextprotocol.io`) only when a proven capability gap exists.
- Include retrieval date and source links.
- If online retrieval fails, continue with local evidence and lower confidence.

Use these references while composing recommendations:

- `references/prompt-best-practices.md`
- `references/instruction-file-template.md`
- `references/failure-and-token-analysis.md`
- `references/transcript-evidence-model.md`
- `references/grading-rubric-af.md`
- `references/mcp-recommendation-policy.md`
- `references/mcp-registry-api.md`
- `references/mcp-likely-candidates.md`

## 4) Grade before prescribing

Produce weighted score + letter grade using `references/grading-rubric-af.md`.

Required grade outputs:

- `letterGrade`
- `numericScore`
- `confidence`
- `categoryBreakdown`
- `keyDrivers`

Only include interventions when:

- confidence >= 0.6
- evidence is specific and cited
- expected impact is explicit

For each diagnosis include:

- `failurePattern`
- `evidence`
- `wasteMechanism`
- `confidence`
- `expectedImpact`

## 5) Produce deliverables

### A) Prompt optimization guidance (evidence-linked)

- Provide only high-impact improvements tied to observed behavior.
- Focus on scope boundaries, validation gates, retry controls, fail-closed behavior, and context compaction.
- Include anti-patterns and direct replacements.
- Include estimated token impact (`low|medium|high`).

### B) Instruction file draft or patch (`CLAUDE.md` or `AGENTS.md`)

- Generate project-specific behavioral controls.
- Include exact verification commands.
- Include explicit approval checkpoints for destructive/high-impact actions.
- Add run budgets when evidence indicates token/retry waste.
- Choose the instruction file that matches the target workflow:
  - `CLAUDE.md` for Claude-focused repos
  - `AGENTS.md` for Codex/open-standard repos

### C) MCP recommendations (capability-gap only)

- Recommend MCP only for concrete evidence-backed gaps.
- Recommend only servers found in live registry results.
- Keep set minimal, grouped as `core`, `high_leverage`, `optional`.
- Include risk and setup notes.
- If no gap is proven, return `Deferred: No Proven Capability Gap`.
- Use optimized search strategy:
  - infer likely capabilities from repo + transcript evidence
  - query likely candidates first (`references/mcp-likely-candidates.md`)
  - use bounded fallback discovery only when shortlist coverage is insufficient
  - avoid full-registry crawl by default

## 6) Repo-only fallback (when transcripts unavailable)

If transcript discovery fails or access is blocked:

- Continue with repository policy analysis only.
- Label findings as `policy-derived, behavior-unverified`.
- Cap recommendation confidence at 0.55.
- Prioritize data-gap capture guidance over hard prescriptions.

## 7) Output format

Return sections in this order:

1. `Evidence Snapshot`
2. `Gradecard (A-F)`
3. `Failure Analysis`
4. `Token Waste Analysis`
5. `Prompt Improvements`
6. `Instruction File Draft/Patch` (`CLAUDE.md` or `AGENTS.md`)
7. `MCP Recommendations` (or `Deferred: No Proven Capability Gap`)
8. `Validation Plan (next 3 sessions)`
9. `Sources (with retrieval date)`

Keep recommendations concrete and repo-specific.
Prefer `no change` over weak or generic suggestions.
