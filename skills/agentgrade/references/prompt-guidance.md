# Agent Prompt Best Practices (Claude + Codex)

Use this checklist when producing guidance. Default to local transcript evidence and bundled references so recommendations stay fast and reproducible.

## Keep prompts objective and verifiable

- Define a concrete task outcome before writing prompt text.
- Add acceptance criteria that can be tested (for example: tests pass, no scope drift, no secret exposure).
- Prefer constraints over style instructions.
- Keep objective-to-context ratio high; remove context that does not affect current task decisions.

## Structure prompts for reliability

- Use explicit sections: `Goal`, `Context`, `Constraints`, `Deliverable`, `Validation`.
- Include project-specific paths and allowed boundaries.
- Specify tool and runtime constraints (`allowedTools`, budgets, timeout, retries).
- Require strict output schemas when downstream automation parses output.

## Improve reasoning quality without over-constraining

- Ask for assumptions when context is missing.
- Ask for ranked options with tradeoffs for architecture choices.
- Require evidence references when citing codebase facts.
- Prefer fail-closed behavior for uncertain/high-risk operations.
- Rank recommended changes by `impact`, `effort`, and `confidence`.

## Prompt anti-patterns to flag

- Vague goals ("improve this", "optimize everything").
- No scope boundary or file constraints.
- No validation step after edits.
- Excessive retries without state change.
- Hidden side effects (editing infra or secrets without explicit approval).
- Reposting large unchanged context each turn with no new signal.

## Suggested "agent contract" block

```text
Goal:
Context:
Allowed Scope:
Disallowed Actions:
Tool Budget:
Quality Gates:
Output Format:
```

## Source policy (V2 default)

- Do not perform provider-doc web refresh by default.
- Use this local reference pack for baseline recommendations.
- If the user explicitly asks for live-source verification, fetch and cite official docs with retrieval date.

---

# Instruction File Template (Project-Tailored)

Use this template as a starting point for either `CLAUDE.md` or `AGENTS.md`.
Fill with project-specific commands, directories, and policies.

```markdown
# Project Operating Guide

## Mission
- Primary outcomes for this repository.

## Scope Boundaries
- Allowed paths:
- Disallowed paths:
- Sensitive files (never read/write without explicit approval):

## Workflow Rules
- Prefer minimal diffs and behavior-preserving changes.
- Ask before irreversible or high-impact actions.
- Use Red-Green-Refactor for non-trivial behavior changes.
- Require a state-change hypothesis before retrying failed commands.

## Required Verification
- Run: `npm test`
- Run: `npm run typecheck`
- Run: `npm run build`
- Do not ship when any gate fails.

## Run Budgets
- Max retries per failing command:
- Max tool calls per task:
- Max wall-clock per task:
- Fail closed when budget is exceeded.

## Tooling Expectations
- Prefer fast search (`rg`) for codebase exploration.
- Use strict schemas for tool I/O.
- Enforce retry limits and timeout budgets.

## Prompting Defaults
- Always restate task and constraints before editing.
- Surface assumptions and risks explicitly.
- Include file references in explanations.
- Keep prompts scoped to active objective; avoid dumping stale context.

## MCP Policy
- Keep minimum required MCP servers only.
- Add servers with clear justification and risk level.
- Re-review server set on every major workflow change.
```
