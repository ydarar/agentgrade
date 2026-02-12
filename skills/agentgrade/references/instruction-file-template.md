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
