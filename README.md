# agentgrade

Optimize solo AI coding sessions from local agent logs.

Agentgrade parses session transcripts, detects waste patterns, scores execution quality (A-F), flags MCP/setup gaps, and emits an optimization loop for the next sessions.

## Install

CLI:

```bash
npm install -g agentgrade
```

Package:

```bash
npm install agentgrade
```

## CLI Usage

Install the Claude SessionEnd hook (explicit and idempotent):

```bash
agentgrade init
```

Remove agentgrade hook entries:

```bash
agentgrade uninstall
```

Inspect local hook/runtime status:

```bash
agentgrade status
```

Run setup diagnostics:

```bash
agentgrade doctor
```

Launch local dashboard for a project:

```bash
agentgrade web --project /absolute/path/to/project
```

`agentgrade web` reads local analysis artifacts from `<project>/.agentgrade/sessions`.

## Library Usage

```ts
import { parseSession, analyzeSession } from "agentgrade";

const parsed = await parseSession({
  path: "/absolute/path/to/session.jsonl",
  format: "claude-code"
});

const analysis = analyzeSession(parsed);
console.log(analysis.scores.grade);
console.log(analysis.waste.wastePercentage);
```

Use subpath exports when you want stricter boundaries:

```ts
import { parseSession, analyzeSession } from "agentgrade/core";
import { getAgentgradeStatus, runDoctor } from "agentgrade/runtime";
```

## Development

```bash
npm install
npm run typecheck
npm test
npm run test:coverage
npm run build
```

## CI

GitHub Actions workflow: `.github/workflows/ci.yml`

- core: install, typecheck, tests, build
- workbench: optional build/typecheck job when `apps/workbench/package.json` exists

## Publishing

```bash
npm run typecheck
npm test
npm run build
npm pack --dry-run
npm publish --access public
```
