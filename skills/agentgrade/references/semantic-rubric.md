# Semantic Rubric (Embedded Runtime Lane)

Use this rubric for semantic scoring when evaluating project-fit workflow quality.
The semantic judge is the active runtime agent (Codex/Claude) and should return strict JSON.

## Dimensions (0-100 each)

1. Prompt and Workflow Quality
- plan-first behavior
- explicit verification before completion
- retry discipline under failures

2. Environment Fit
- tooling and MCP fit to project stack
- package-manager and runtime alignment
- capability coverage for observed tasks

3. Instruction Quality
- AGENTS.md/CLAUDE.md intent clarity
- enforceability of safety and scope boundaries
- presence of measurable guardrails

4. Decision Quality
- clear state-change reasoning under retries
- adaptation to tool errors and partial evidence
- risk-aware execution choices

## Confidence Rules

- Confidence must be in [0, 1].
- Require at least one citation per dimension.
- If evidence is sparse, keep confidence conservative.
- If citations are missing, semantic output should be treated as invalid.

## Required Output Shape

- `overallScore`
- `confidence`
- `projectDir` (required for safe auto-discovery from default path)
- `collectedAt` (recommended to bind payload to an evidence snapshot)
- `dimensions.promptWorkflowQuality`
- `dimensions.environmentFit`
- `dimensions.instructionQuality`
- `dimensions.decisionQuality`
- `keyFindings[]`
- `riskFlags[]`

Each dimension requires:
- `score`
- `confidence`
- `citations[]` with `sourceType`, `ref`, `signal`
- `rationale`
