# agentgrade workbench

Optional Next.js UI for viewing agentgrade analysis outputs and optimization loops.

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
