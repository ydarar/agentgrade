# @agentgrade/core

Core parsing and analysis engine for agentgrade.

## Install

```bash
npm install @agentgrade/core
```

## Usage

```ts
import { analyzeSession, parseSession } from "@agentgrade/core";

const parsed = await parseSession({
  path: "/absolute/path/to/session.jsonl",
  format: "auto"
});

const analysis = analyzeSession(parsed);
console.log(analysis.scores.grade);
```

## Links

- Repository: https://github.com/agentgrade/agentgrade
- Issues: https://github.com/agentgrade/agentgrade/issues
