# agentgrade workbench

Standalone visualization package for viewing local agentgrade analysis outputs and optimization loops.

This package is visualization-only. Runtime control-plane commands remain in the `agentgrade` CLI.

## Install

```bash
npm install -g @agentgrade/workbench
```

## Run

```bash
cd apps/workbench
npm install
npm run dev
```

To pin data loading to a specific project:

```bash
AGENTGRADE_PROJECT_PATH=/absolute/path/to/project npm run dev
```

## Refreshing Session Data

- Use the `Refresh` button in the header to pull the latest `.agentgrade/sessions` output.

## Mock Data (Optional)

Mock/demo sessions are disabled by default. To enable them when no analysis files exist:

```bash
cp .env.example .env
```

Set in `.env`:

```bash
USE_MOCK_DATA=true
```

## Build

```bash
npm run typecheck
npm run build
```
