# Privacy

agentgrade is local-first by default.

## Data Collected

By default, agentgrade reads local Claude session data and writes local analysis artifacts. No remote telemetry is required.

## Local Paths

- Claude settings: `~/.claude/settings.json`
- Claude session source: `~/.claude/projects/.../*.jsonl`
- Project artifacts:
  - `<project>/.agentgrade/sessions/*.analysis.json`
  - `<project>/.agentgrade/projects/*.baseline.json`
  - `<project>/.agentgrade/hook-events.jsonl`

## Retention

- Session analyses are retained locally unless manually removed.
- Baselines currently keep the latest 20 session summaries per project.
- Hook event logs are append-only until manually rotated/removed.

## Data Sharing

No data is sent externally by default.

If future optional telemetry is added, it will be opt-in and documented in this file.
