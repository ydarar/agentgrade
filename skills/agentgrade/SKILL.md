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
- Run the bundled deterministic analyzer (`bin/analyze-evidence.mjs`) to compute grade + diagnoses + top actions baseline. Do NOT hand-calculate core score fields.
- Use Read/Glob tools for file operations. Do NOT use Bash for file reads.
- Do NOT delegate to subagents. Execute all steps in the main context.
- For prompt best-practice guidance, fetch exactly one provider doc live per run (OpenAI for Codex/OpenAI invocations, Anthropic for Claude/Anthropic invocations). Do not use hardcoded suggestion lists.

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

## Step 1.5: Deterministic analysis baseline (1 Bash call)

Run:

```bash
node <skill_path>/bin/analyze-evidence.mjs [collector_json_path_or_stdin]
```

Requirements:

- Use deterministic output as the baseline for `Gradecard (A-F)`, diagnoses, and ranking inputs.
- Do not override deterministic `numericScore`/`letterGrade` unless evidence integrity is broken.
- If deterministic output conflicts with narrative interpretation, call out the conflict explicitly.

## Step 2: Load references (3 Read calls)

Read these files (relative to this SKILL.md):

1. `references/grading-and-analysis.md` — rubric, failure playbook, evidence model
2. `references/mcp-policy.md` — MCP recommendation policy, registry API, candidate shortlist
3. `references/prompt-guidance.md` — provider-doc mapping policy + instruction file template

## Step 2.5: Fetch provider prompt source (1 WebFetch call, mandatory)

Select the provider-specific URL based on invoking runtime:

- Codex/OpenAI invocation: `https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api`
- Claude/Anthropic invocation: `https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices`

Rules:

- Fetch exactly one URL per run for prompt best-practice grounding.
- Use invoking runtime as the selector (not repo language or user preference drift).
- Cite the URL and retrieval date in `Sources`.
- If fetch fails, mark prompt-best-practice guidance as source-unavailable and do not substitute generic/hardcoded tips.

## Step 3: Grade and recommend (0 tool calls)

Using the collector output and reference material, perform all analysis inline:

### A) Grade

Produce weighted score + letter grade using the grading rubric.
Start from deterministic analyzer output, then add bounded interpretation only where needed.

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
- Ground recommendations in the provider doc fetched in step 2.5 plus transcript evidence.
- Focus on the highest-impact source-backed gaps observed in transcripts (quality, reliability, cost, or safety).
- Include anti-patterns and direct replacements only when traceable to fetched provider guidance.
- Check agent instruction files (`AGENTS.md`/`CLAUDE.md`) for **sentiment-level alignment** with prompt/workflow best practices (for example: plan-first, verification-before-done, retry guardrails, scoped autonomy, minimal-impact edits).
- Do not require exact headings/phrases; use semantic intent match (`present|partial|missing`) rather than string matching.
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

### E) Action gateway (mandatory, post-recommendation)

- Always include an explicit user decision gate immediately after `Top Actions`.
- Present exactly three choices:
  1. `Create execution plan` (recommended)
  2. `Execute top action now`
  3. `Recommendations only`
- Add one execution card per top action with:
  - `firstStep` (single concrete command or first edit)
  - `filesTouched` (expected paths)
  - `verificationCommand` (exact command)
  - `doneWhen` (measurable completion condition)
  - `rollback` (how to undo safely)
- If user picks option 1, produce a compact 3-session plan tied to validation metrics.
- If user picks option 2, execute only the chosen action with approval checkpoints for risky steps.
- If user picks option 3, stop after recommendations and validation guidance.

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

Default to a terminal-first compact layout with fixed labels:

```text
AGENTGRADE REPORT (COMPACT)

[GRADE]
letter=<A-F>  score=<0-100>  confidence=<0.00-0.95>

[KEY DRIVERS]
1) ...
2) ...
3) ...

[EVIDENCE WINDOW]
sessions=<n> (<date range>, <provider>)
...

[TOP ACTIONS]
1) <action>
   impact=<low|medium|high> effort=<low|medium|high> confidence=<0.00-0.95>
   success_metric=<measurable metric>
...

[ACTION GATEWAY]
Choose one:
1. Create execution plan (recommended)
2. Execute top action now
3. Recommendations only

[EXECUTION CARDS]
Action 1
first_step=...
files=...
verify=...
done_when=...
rollback=...

[MCP]
<recommendations or Deferred: No proven capability gap.>

[VALIDATION TARGETS: NEXT 3 SESSIONS]
...

[SOURCES]
...
```

Formatting constraints:

- Use uppercase bracketed section labels exactly once per section (for terminal scanning).
- Prefer key-value lines (`field=value`) over prose paragraphs.
- Keep output concise (target <= 220 words outside execution cards/code patches).
- `Top Actions`: max 3 actions, each with `impact`, `effort`, `confidence`, `success_metric`.
- `Action Gateway`: always include exactly 3 numbered choices.
- Do not emit long-form analysis unless user explicitly requests detailed output.

Content constraints:

- Preserve required section order from the template above.
- Keep recommendations concrete and repo-specific.
- Prefer `no change` over weak/generic suggestions.
