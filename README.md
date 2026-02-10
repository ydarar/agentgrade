# agentgrade

Optimize solo AI coding sessions from local agent logs. Agentgrade parses session transcripts, detects waste patterns, scores execution quality (A–F), flags MCP/setup gaps, and emits an optimization loop for the next sessions.

## Requirements

- **Node.js** ≥ 20
- **npm** 7+
- **Claude Code** (optional, for SessionEnd hook integration)

---

## Installation

### CLI (global)

Install the core CLI for hook setup, status, doctor, and web dashboard:

```bash
npm install -g agentgrade
```

You can also run without installing globally: `npx agentgrade init`, `npx agentgrade web`, etc.

### Dashboard (recommended for `agentgrade web`)

The `agentgrade web` command launches a local Next.js dashboard. Install the workbench package globally so the CLI can find it:

```bash
npm install -g @agentgrade/workbench
```

You can also point the CLI at a local workbench via `AGENTGRADE_WORKBENCH_DIR` (see [Environment variables](#environment-variables)).

### Library (project dependency)

Use agentgrade as a programmatic API in your project:

```bash
npm install agentgrade
```

---

## Quick Start

1. **Install the CLI and workbench:**
   ```bash
   npm install -g agentgrade @agentgrade/workbench
   ```

2. **Install the Claude SessionEnd hook** (so sessions are analyzed automatically):
   ```bash
   agentgrade init
   ```

3. **Run AI coding sessions** in your project as usual; when a session ends, agentgrade will analyze it and write artifacts to `<project>/.agentgrade/sessions`.

4. **View the dashboard:**
   ```bash
   cd /path/to/your/project
   agentgrade web
   ```

---

## CLI Commands

| Command | Description |
|---------|-------------|
| `agentgrade init` | Install/update Claude Code SessionEnd hook |
| `agentgrade uninstall` | Remove agentgrade hook entries from Claude settings |
| `agentgrade status` | Show runtime status (hook, MCP, analyses) |
| `agentgrade doctor` | Run setup diagnostics |
| `agentgrade web` | Launch local dashboard for a project |

### `agentgrade init`

Links Claude Code’s SessionEnd hook to agentgrade so sessions are analyzed when they end.

- `--config <path>` — Custom Claude settings JSON path (default: `~/.claude/settings.json`)
- `-y, --yes` — Skip confirmation prompt (for non-interactive use)

### `agentgrade uninstall`

Removes only agentgrade hook entries; other hooks are preserved.

- `--config <path>` — Custom Claude settings path
- `-y, --yes` — Skip confirmation

### `agentgrade status`

Outputs JSON with hook status, MCP config, and analysis counts.

- `--project <path>` — Project path to inspect (default: current directory)
- `--config <path>` — Custom Claude settings path

### `agentgrade doctor`

Runs diagnostics and returns a report. Exits with non-zero if any check fails.

- `--project <path>` — Project path
- `--config <path>` — Custom Claude settings path

### `agentgrade web`

Launches the local dashboard. Reads analysis files from `<project>/.agentgrade/sessions`.

- `--project <path>` — Project path (default: current directory)
- `--config <path>` — Custom Claude settings path
- `--host <host>` — Host interface (default: `127.0.0.1`)
- `--port <number>` — Port (default: `4210`)
- `--no-open` — Do not open the browser automatically
- `--mock` — Use demo data when no analysis files exist

---

## Library Usage

### Basic API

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

### Subpath Exports

For stricter module boundaries:

```ts
import { parseSession, analyzeSession } from "agentgrade/core";
import { getAgentgradeStatus, runDoctor } from "agentgrade/runtime";
```

**Exports:**

- `agentgrade` — Core parsing/analysis and runtime helpers
- `agentgrade/core` — `parseSession`, `analyzeSession`, `encodeProjectPath`, `findSessions`, `generateDeepNarrative`, `runDemo`
- `agentgrade/runtime` — Hook init/uninstall, `getAgentgradeStatus`, `runDoctor`, `launchWorkbench`, `buildSetupSnapshot`

### Supported Session Formats

- **`claude-code`** — Claude Code JSONL session logs (default)
- **`openclaw`** — OpenClaw-style JSONL with `assistant_message` / `user_message` events

Format can be specified explicitly or auto-detected:

```ts
parseSession({ path: "session.jsonl", format: "claude-code" });
parseSession({ path: "session.jsonl", format: "auto" }); // default
parseSession({ contents: rawJsonl, format: "openclaw" });
```

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `AGENTGRADE_WORKBENCH_DIR` | Absolute path to workbench package (used by `agentgrade web` when `@agentgrade/workbench` is not installed) |
| `AGENTGRADE_PROJECT_PATH` | Project path for workbench data loading (set automatically when launched via `agentgrade web`) |
| `USE_MOCK_DATA` | Set to `true` to enable demo data in the workbench when no analysis files exist |

---

## Project Layout

When the SessionEnd hook runs, it writes analysis artifacts under:

```
<project>/.agentgrade/
  sessions/       # Analysis JSON files per session
  projects/       # Rolling baseline summaries per project
  hook-events.jsonl
```

The dashboard reads from `.agentgrade/sessions` (and project context from `.agentgrade/projects`).

## Local Data and Retention

- Source logs are discovered from Claude local paths (default: `~/.claude/projects`).
- Hook config is read/written at `~/.claude/settings.json` (or `--config` override).
- Analysis artifacts are local-only by default; no telemetry is required.
- Baselines currently retain up to the latest 20 session summaries per project.
- Hook events are append-only until you rotate/delete them.

---

## Finding the Workbench

`agentgrade web` locates the workbench in this order:

1. `AGENTGRADE_WORKBENCH_DIR` (if set)
2. `@agentgrade/workbench` or `agentgrade-workbench` installed in the project or agentgrade module
3. `apps/workbench` relative to the current directory or agentgrade package

If none are found, the CLI reports an error and suggests installing `@agentgrade/workbench` or setting `AGENTGRADE_WORKBENCH_DIR`.

---

## Development

```bash
npm install
npm run typecheck
npm test
npm run test:coverage
npm run build
```

## Governance Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Contributing](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security](SECURITY.md)
- [Privacy](PRIVACY.md)
- [Deferred Work](DEFERRED_WORK.md)

## CI

GitHub Actions workflow: `.github/workflows/ci.yml`

- **core** — install, typecheck, tests, build
- **workbench** — optional build/typecheck when `apps/workbench/package.json` exists

## Publishing

```bash
npm run typecheck
npm test
npm run build
npm pack --dry-run
npm publish --access public
```

---

## License

MIT. See [LICENSE.md](LICENSE.md).

---

## Links

- [Repository](https://github.com/agentgrade/agentgrade)
- [Issues](https://github.com/agentgrade/agentgrade/issues)
- [Homepage](https://github.com/agentgrade/agentgrade#readme)
