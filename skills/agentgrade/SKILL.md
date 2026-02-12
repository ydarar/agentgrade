---
name: agentgrade
description: Open-standard workflow optimization using Claude and Codex transcript evidence with weighted A-F grading, without requiring .agentgrade artifacts.
---

# Agentgrade (V2)

Execute this workflow to improve how coding agents are used in a specific repository from raw transcript evidence.
Do not require or rely on `.agentgrade/*` artifacts.
This skill is open-standard and provider-agnostic (Claude and Codex first).

## Tool efficiency (mandatory)

- Run the bundled collector script (`bin/collect-evidence.mjs`) for ALL evidence collection. Do NOT parse transcripts manually.
- Use Read/Glob tools for file operations. Do NOT use Bash for file reads.
- Do NOT delegate to subagents. Execute all steps in the main context.
- Do NOT search the web for "source refresh." References are pre-baked in `references/`.

Locating the collector script: resolve `bin/collect-evidence.mjs` relative to this SKILL.md file's directory. Typical installed paths:
- Claude: `~/.claude/skills/agentgrade/bin/collect-evidence.mjs`
- Codex: `~/.codex/skills/agentgrade/bin/collect-evidence.mjs`

## Non-negotiable rules

- Never treat `.agentgrade/sessions/*.analysis.json`, `.agentgrade/hook-events.jsonl`, or `.agentgrade/projects/*.baseline.json` as required inputs.
- Produce a `Gradecard (A-F)` on every run.
- Default analysis window: latest 5 non-trivial sessions for the active project.
- Only emit interventions with confidence >= 0.6 and specific evidence.
- If transcripts are unavailable, use repo-only fallback and cap confidence at 0.55.
- Use shortlist-first MCP discovery. Do not crawl the full MCP registry unless the user explicitly requests exhaustive search.
- Output must be compact-first by default. Do not emit long-form analysis unless the user explicitly asks for detailed output.

## Step 1: Collect evidence (1 Bash call)

Run the collector script to gather all transcript and project context data:

```bash
node <skill_path>/bin/collect-evidence.mjs <project_dir>
```

Capture the JSON output. It contains:
- `sessions[]` — per-session metrics (provider, duration, events, tool calls, errors, retries, tokens, waste, scope/safety)
- `projectContext` — detected stack, package manager, policy files
- `rollups` — median tokens/session, median tool calls/session, failure trend, retry trend
- `collectionStats` — transcript discovery stats and scan budget usage

If the collector finds zero non-trivial sessions, proceed with repo-only fallback (step 3).

## Step 2: Load references (3 Read calls)

Read these files (relative to this SKILL.md):

1. `references/grading-and-analysis.md` — rubric, failure playbook, evidence model
2. `references/mcp-policy.md` — MCP recommendation policy, registry API, candidate shortlist
3. `references/prompt-guidance.md` — prompt best practices, instruction file template

## Step 3: Grade and recommend (0 tool calls)

Using the collector output and reference material, perform all analysis inline:

### A) Grade

Produce weighted score + letter grade using the grading rubric.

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

### B) Prompt optimization guidance (evidence-linked)

- Provide only high-impact improvements tied to observed behavior.
- Focus on scope boundaries, validation gates, retry controls, fail-closed behavior, and context compaction.
- Include anti-patterns and direct replacements.
- Include estimated token impact (`low|medium|high`).
- Rank recommendations by `impact`, `effort`, and `confidence`.
- Keep to a maximum of 3 actions.

### C) Instruction file draft or patch (`CLAUDE.md` or `AGENTS.md`)

- Generate project-specific behavioral controls.
- Include exact verification commands.
- Include explicit approval checkpoints for destructive/high-impact actions.
- Add run budgets when evidence indicates token/retry waste.
- Choose the instruction file that matches the target workflow:
  - `CLAUDE.md` for Claude-focused repos
  - `AGENTS.md` for Codex/open-standard repos

### D) MCP recommendations (capability-gap only)

- Recommend MCP only for concrete evidence-backed gaps.
- Recommend only servers found in live registry results.
- Keep set minimal, grouped as `core`, `high_leverage`, `optional`.
- Include risk and setup notes.
- If no gap is proven, return `Deferred: No Proven Capability Gap`.
- Use optimized search strategy:
  - infer likely capabilities from repo + transcript evidence
  - query likely candidates first (shortlist in `references/mcp-policy.md`)
  - use bounded fallback discovery only when shortlist coverage is insufficient
  - avoid full-registry crawl by default

## Step 4: MCP lookup (0-3 WebFetch, conditional)

Only if step 3D identified a proven capability gap:

- Verify candidate servers via WebFetch against `https://registry.modelcontextprotocol.io`.
- Budget: up to 3 WebFetch calls for shortlist verification.
- If no capability gap was identified, skip this step entirely.

## Repo-only fallback (when transcripts unavailable)

If transcript discovery fails or access is blocked:

- Continue with repository policy analysis only.
- Label findings as `policy-derived, behavior-unverified`.
- Cap recommendation confidence at 0.55.
- Prioritize data-gap capture guidance over hard prescriptions.

## Output format

Return sections in this order:

1. `Evidence Snapshot`
2. `Top Actions (max 3, ranked by impact/effort/confidence)`
3. `Gradecard (A-F)`
4. `Instruction File Draft/Patch` (`CLAUDE.md` or `AGENTS.md`, compact patch only)
5. `MCP Recommendations` (or `Deferred: No Proven Capability Gap`)
6. `Validation Plan (next 3 sessions)`
7. `Sources (with retrieval date)`

Compact output constraints:

- Keep total output concise (target <= 350 words, excluding code fences).
- `Evidence Snapshot`: max 5 bullets, include at least one reliability qualifier.
- `Top Actions`: each action must include `impact`, `effort`, `confidence`, and one measurable success metric.
- Do not include separate long sections for failure/token analysis unless explicitly requested.

Keep recommendations concrete and repo-specific.
Prefer `no change` over weak or generic suggestions.
