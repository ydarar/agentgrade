# Repository Guidelines

## Project Structure & Module Organization
- Monorepo layout:
  - `packages/contracts/src/`: shared contract types.
  - `packages/core/src/`: parsing, detectors, scoring, narrative, and pure analysis logic.
  - `packages/cli/src/`: CLI entrypoints, hook/runtime orchestration, setup helpers.
  - `apps/workbench/`: optional visualization app.
- CLI entrypoints live in `packages/cli/src/cli.ts` and `packages/cli/src/hook-runner.ts`.
- Public package APIs are rooted at each package's `src/index.ts`.
- Tests are in `tests/` with fixtures in `tests/fixtures/`.
- `dist/` outputs are generated; do not edit directly.
- Track TODO/debt items in `docs/ROADMAP.md` whenever TODO-style debt is introduced or discovered.

## Build, Test, and Development Commands
- `npm install`: install monorepo dependencies.
- `npm run build`: compile `packages/contracts`, `packages/core`, and `packages/cli`.
- `npm run typecheck`: strict type-check for all workspace packages.
- `npm test`: run Vitest test suite.
- `npm --prefix apps/workbench run build`: build optional workbench app.
- `npx agentgrade init`: explicitly install SessionEnd hook into Claude settings.
- `npx agentgrade uninstall`: remove only agentgrade hook entries.

## Coding Style & Naming Conventions
- Language: TypeScript (ESM, NodeNext, strict mode).
- Use 2-space indentation and semicolons to match existing files.
- Prefer descriptive lowerCamelCase file names (for example `commandRetries.ts`).
- Keep modules focused and composable; detectors/scorers should be side-effect free where possible.
- Re-export public interfaces from each package `src/index.ts`.
- Keep shared artifact contracts centralized in `packages/contracts/src/`.
- Avoid adding runtime dependencies without clear need (CLI runtime dependency remains `commander`).

## Testing Guidelines
- Framework: Vitest (`*.test.ts` in `tests/`).
- Use strict Red-Green-Refactor for all non-trivial changes:
  - `Red`: write or update a failing test that proves the behavior gap.
  - `Green`: implement the smallest change to make the test pass.
  - `Refactor`: improve code structure while keeping tests green.
- Add targeted tests for parser edge cases, detector logic, and hook config idempotency.
- Use fixtures for realistic JSONL samples (`tests/fixtures/*.jsonl`).
- Do not merge code that only changes implementation without corresponding behavior-focused tests (unless purely docs/chore changes).
- Before opening a PR, run `npm test`, `npm run typecheck`, and `npm run build` locally.
- If a test is deferred with `it.todo`, add/update the corresponding item in `docs/ROADMAP.md`.

## Agent Development Best Practices
- Prioritize truth over agreement: be brutally honest, challenge weak assumptions, and do not agree just to be agreeable.
- When you disagree with a request or approach, state it directly with evidence, tradeoffs, and a better recommendation.
- Follow eval-driven development for agent behavior: define objective, dataset, metrics, and continuous evaluation before broad rollout.
- Keep trace-level observability: log tool calls, decisions, retries, failures, and outcome quality so regressions are diagnosable.
- Use structured outputs and strict schemas for model/tool interfaces; require `additionalProperties: false` and explicit required fields.
- Prefer the simplest architecture that can succeed (single agent or workflow first); only add multi-agent/orchestrator complexity after measured eval gains.
- Enforce run budgets: cap max tool calls, retries, and wall-clock runtime per task, and fail closed when limits are exceeded.
- Treat tool definitions as contracts: concise tool descriptions, strict input schemas, server-side validation, and least-privilege `allowedTools` per step.
- When strict schema conformance is required, disable parallel tool calls to reduce malformed/partial outputs.
- Treat all external/user content as untrusted. Never elevate untrusted content into high-priority instruction channels.
- Keep untrusted retrieved content out of system/developer instruction channels; isolate it in user/context fields and re-validate before tool execution.
- Require explicit approval for sensitive tool operations and keep least-privilege tool access by default.
- Add human checkpoints for irreversible or high-impact actions (deploy, delete, payments, outbound messaging).
- Harden hook scripts: validate/sanitize inputs, quote shell variables, block path traversal, use absolute paths, and skip sensitive files.
- For retries, use bounded exponential backoff with jitter; avoid tight retry loops that amplify failures.
- Verify webhook signatures for any backend action path and rotate signing secrets if exposed.
- For MCP security, enforce OAuth best practices (secure token storage, HTTPS auth endpoints, token expiration/rotation) and do not rely on sessions for authentication.
- For MCP integrations, never trust token passthrough as identity; verify inbound auth at the server boundary and treat session IDs as non-auth data.
- Keep prompt templates user-controlled where possible and validate prompt arguments to reduce injection risk.
- Keep an eval suite with adversarial prompts plus real production traces; gate changes on statistically meaningful eval deltas.
- Run periodic governance/risk reviews using NIST AI RMF + GenAI profile and OWASP GenAI/Agentic guidance.

## Commit & Pull Request Guidelines
- Follow succinct Conventional Commit style: `type: short summary` (example: `chore: add hook uninstall`).
- Recommended types: `feat`, `fix`, `chore`, `test`, `docs`, `refactor`.
- Keep commit subject lines short and direct; avoid long bodies unless needed for context.
- Do not include author attribution tags in commit messages (for example `Co-authored-by:` or similar author tags).
- Commit scoping rule:
  - If the user says "commit these changes", commit only files changed in the current session.
  - Do not include unrelated uncommitted work from earlier sessions unless the user explicitly asks to include it.
  - If scope is ambiguous, ask before staging.
- PRs should include:
  - What changed and why.
  - Commands run (`npm test`, `npm run build`, `npm run typecheck`) and results.
  - Any hook/config impact (especially changes to `~/.claude/settings.json` behavior).

## Hook Safety Rules
- Never modify Claude hook settings silently.
- Keep `init`/`uninstall` explicit, user-confirmed, and idempotent.
- Preserve non-agentgrade hooks when editing `SessionEnd` configuration.
