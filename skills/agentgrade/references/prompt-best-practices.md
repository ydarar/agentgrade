# Agent Prompt Best Practices (Claude + Codex)

Use this checklist when producing guidance. Prefer official provider docs (Anthropic and OpenAI/Codex as relevant) and include explicit dates and links in outputs.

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

## Up-to-date source policy

- Check current provider docs before final recommendations:
  - Anthropic Claude docs when Claude evidence is present
  - OpenAI/Codex docs when Codex evidence is present
- If online access is unavailable, state that guidance is based on cached/offline references.
