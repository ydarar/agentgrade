# agentgrade

Agentgrade is local-first OSS tooling for improving AI coding sessions from agent logs.
It parses session transcripts, detects waste patterns, scores execution quality (A-F), and outputs practical next-step recommendations.

This repository is a monorepo with a clear split between core analysis, CLI runtime orchestration, and optional UI.

## Package Layout

| Path | Package | Responsibility |
| --- | --- | --- |
| `packages/contracts` | `@agentgrade/contracts` | Shared TypeScript contracts and artifact schema types |
| `packages/core` | `@agentgrade/core` | Pure parsing, detection, scoring, narrative logic |
| `packages/cli` | `agentgrade` | CLI commands, Claude hook install/status/doctor, local orchestration |
| `apps/workbench` | `@agentgrade/workbench` | Optional local dashboard for visualization |

## Requirements

- **Node.js** >= 20
- **npm** 7+
- **Claude Code** (optional, for SessionEnd hook integration)

## Install (End Users)

### CLI

```bash
npm install -g agentgrade
```

You can also run directly with `npx`:

```bash
npx agentgrade init
npx agentgrade status
npx agentgrade web
```

### Optional Workbench Dashboard

`agentgrade web` launches the dashboard if a workbench package is available.

```bash
npm install -g @agentgrade/workbench
```

You can also point to a local workbench checkout:

```bash
export AGENTGRADE_WORKBENCH_DIR=/absolute/path/to/workbench
```

## Quick Start

1. Install the CLI and optional workbench:
   ```bash
   npm install -g agentgrade @agentgrade/workbench
   ```
2. Install the Claude SessionEnd hook:
   ```bash
   agentgrade init
   ```
   Optional: add a BYOK key during init (recommended, not required):
   ```bash
   agentgrade init --set-api
   ```
3. Run coding sessions in Claude Code.
4. Inspect runtime health:
   ```bash
   agentgrade status
   agentgrade doctor
   ```
5. Open dashboard for your project:
   ```bash
   cd /path/to/your/project
   agentgrade web
   ```

## CLI Commands

| Command | Description |
| --- | --- |
| `agentgrade init` | Install/update Claude Code SessionEnd hook |
| `agentgrade uninstall` | Remove only agentgrade hook entries |
| `agentgrade status` | Show runtime status (hook, MCP, analyses) |
| `agentgrade doctor` | Run setup diagnostics |
| `agentgrade web` | Launch local dashboard for a project |

### `agentgrade init`

- `--config <path>`: custom Claude settings JSON path (default: `~/.claude/settings.json`)
- `--project <path>`: project path for BYOK setup (default: current directory)
- `--set-api`: configure/update project-local BYOK key
- `--provider <provider>`: BYOK provider (`openai` or `anthropic`)
- `--api-key <key>`: BYOK API key (prefer interactive hidden input over shell history)
- `--model <id>`: provider model override
- `-y, --yes`: skip confirmation prompt

### `agentgrade uninstall`

- `--config <path>`: custom Claude settings path
- `-y, --yes`: skip confirmation prompt

### `agentgrade status`

- `--project <path>`: project path (default: current directory)
- `--config <path>`: custom Claude settings path

### `agentgrade doctor`

- `--project <path>`: project path
- `--config <path>`: custom Claude settings path
- `--online`: run live OpenAI/Anthropic provider connectivity checks

### `agentgrade web`

- `--project <path>`: project path (default: current directory)
- `--config <path>`: custom Claude settings path
- `--host <host>`: bind host (default: `127.0.0.1`)
- `--port <number>`: port (default: `4210`)
- `--no-open`: do not open browser
- `--mock`: use demo data if no analysis files exist

## Local Data Paths

Agentgrade is local-first by default.

- Claude source sessions are discovered from local Claude paths (default: `~/.claude/projects`).
- Hook config is read/written at `~/.claude/settings.json` (or `--config`).
- Analysis artifacts are written to project-local paths:

```text
<project>/.agentgrade/
  byok.env        # optional BYOK provider/model/key overrides (local project only)
  sessions/       # per-session analysis JSON files
  projects/       # rolling baseline summaries per project
  hook-events.jsonl
```

Retention defaults:

- Baselines keep the latest 20 session summaries per project.
- Hook events are append-only until user rotation/deletion.

## Workbench Resolution Order

`agentgrade web` resolves a dashboard in this order:

1. `AGENTGRADE_WORKBENCH_DIR`
2. Installed `@agentgrade/workbench` or `agentgrade-workbench`
3. Local `apps/workbench` fallback in repo/dev mode

If none are found, CLI prints explicit installation guidance.

## Library Usage

### From `agentgrade`

```ts
import { parseSession, analyzeSession } from "agentgrade/core";

const parsed = await parseSession({
  path: "/absolute/path/to/session.jsonl",
  format: "claude-code"
});

const analysis = analyzeSession(parsed);
console.log(analysis.scores.grade);
console.log(analysis.waste.wastePercentage);
```

### From `@agentgrade/core`

```ts
import { parseSession, analyzeSession } from "@agentgrade/core";
```

Supported formats:

- `claude-code`
- `openclaw`
- `auto` (default)

## Development (Monorepo)

Install dependencies:

```bash
npm install
npm --prefix apps/workbench install
```

Run required checks:

```bash
npm run typecheck
npm test
npm run test:coverage
npm run build
npm --prefix apps/workbench run typecheck
npm --prefix apps/workbench run build
```

Run package-specific commands:

```bash
npm run build --workspace packages/contracts
npm run build --workspace packages/core
npm run build --workspace packages/cli
```

## Publishing (Workspace Packages)

Publish from package workspaces, plus the workbench app package:

```bash
npm run typecheck
npm test
npm run build
npm publish --workspace packages/contracts --access public
npm publish --workspace packages/core --access public
npm publish --workspace packages/cli --access public
npm --prefix apps/workbench run typecheck
npm --prefix apps/workbench run build
npm publish --prefix apps/workbench --access public
```

GitHub Actions release publishing uses npm provenance and version/tag guardrails. See [Releasing](docs/RELEASING.md).

## Governance Docs

- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Releasing](docs/RELEASING.md)
- [Contributing](CONTRIBUTING.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security](SECURITY.md)
- [Privacy](PRIVACY.md)
- [Changelog](CHANGELOG.md)

## CI

GitHub Actions workflow: `.github/workflows/ci.yml`

- **core**: install, typecheck, tests (coverage gate), build, consumer package smoke test
- **workbench**: optional typecheck/build when `apps/workbench` exists

Security scanning workflow: `.github/workflows/codeql.yml` (CodeQL for JavaScript/TypeScript).

## License

MIT. See [LICENSE.md](LICENSE.md).

## Links

- [Repository](https://github.com/agentgrade/agentgrade)
- [Issues](https://github.com/agentgrade/agentgrade/issues)
- [Homepage](https://github.com/agentgrade/agentgrade#readme)
