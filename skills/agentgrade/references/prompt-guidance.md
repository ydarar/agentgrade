# Prompt Best-Practice Source Policy (Live, Provider-Aware)

Use this policy to avoid stale/hardcoded prompt guidance.
For prompt best-practice recommendations, always fetch the provider doc live and map guidance to observed transcript evidence.

## Provider-to-source mapping (mandatory)

- Codex/OpenAI runtime -> `https://help.openai.com/en/articles/6654000-best-practices-for-prompt-engineering-with-the-openai-api`
- Claude/Anthropic runtime -> `https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices`

## Retrieval and usage rules

1. Select the URL from the active invoking runtime.
2. Fetch exactly one mapped URL for prompt guidance per run.
3. Extract only guidance relevant to observed failures/waste in evidence.
4. Cite the URL and retrieval date in `Sources`.
5. Do not output prompt best-practice actions that are not grounded in:
   - fetched provider guidance, and
   - transcript/repo evidence.

## Agent-instruction sentiment alignment (soft check)

When reviewing `AGENTS.md`/`CLAUDE.md`, assess whether the **overall intent** of strong workflow orchestration is present, without exact-text matching.

Evaluate sentiment coverage as:
- `present`: intent is clearly encoded
- `partial`: intent appears but is incomplete/weakly enforceable
- `missing`: intent is not represented

Common intent signals to check:
- plan-first for non-trivial tasks and re-plan on failure
- verification before declaring done
- controlled autonomy for bug fixing and execution
- retry discipline and budget guardrails
- minimal-impact, root-cause-oriented changes

Rules:
- Do not fail the check because wording differs from examples.
- Prefer semantic interpretation over regex/string checks.
- Recommend edits only where confidence >= 0.6 and evidence is specific.

## Failure mode

- If the mapped URL cannot be fetched, report `prompt-guidance source unavailable`.
- Do not substitute static/hardcoded suggestion lists.
- Limit prompt-best-practice confidence to `<= 0.55` until live source retrieval succeeds.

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
- Provider source URL:
- Retrieved on:
- Evidence-linked defaults (max 4 bullets, mapped from live provider doc):

## MCP Policy
- Keep minimum required MCP servers only.
- Add servers with clear justification and risk level.
- Re-review server set on every major workflow change.
```
