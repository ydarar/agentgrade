# Agentgrade Skills Pack

This folder is a standalone distribution of reusable skills.
Use it when copying skill files directly (without the npm installer).

For canonical package install/activation and uninstall instructions, see [`../README.md`](../README.md).
For architecture and design reasoning, see [`agentgrade/README.md`](agentgrade/README.md) and [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).

## What is included

- `agentgrade/SKILL.md`
- `agentgrade/bin/collect-evidence.mjs`
- `agentgrade/bin/analyze-evidence.mjs`
- `agentgrade/bin/semantic-judge.mjs`
- `agentgrade/agents/openai.yaml`
- `agentgrade/references/*.md`
- `agentgrade/fixtures/replay/*.json`

## Standalone manual install (macOS/Linux)

```bash
mkdir -p "$HOME/.codex/skills" "$HOME/.claude/skills"
rm -rf "$HOME/.codex/skills/agentgrade" "$HOME/.claude/skills/agentgrade"
cp -R ./skills/agentgrade "$HOME/.codex/skills/"
cp -R ./skills/agentgrade "$HOME/.claude/skills/"
```

## Standalone manual install (Windows PowerShell)

```powershell
$codexHome = Join-Path $HOME ".codex"
$claudeHome = Join-Path $HOME ".claude"
New-Item -ItemType Directory -Force -Path (Join-Path $codexHome "skills") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $claudeHome "skills") | Out-Null
Remove-Item -Recurse -Force (Join-Path $codexHome "skills\\agentgrade") -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force (Join-Path $claudeHome "skills\\agentgrade") -ErrorAction SilentlyContinue
Copy-Item -Recurse -Force ".\\skills\\agentgrade" (Join-Path $codexHome "skills\\agentgrade")
Copy-Item -Recurse -Force ".\\skills\\agentgrade" (Join-Path $claudeHome "skills\\agentgrade")
```

After copy-based install, restart Claude Code or Codex and invoke `$agentgrade`.

## Publishing notes

- Publish only this `skills/` folder as a tarball/zip/Git repo subtree.
- Keep relative paths intact:
  - `agentgrade/SKILL.md`
  - `agentgrade/agents/openai.yaml`
  - `agentgrade/references/*`
- Include `skills/LICENSE` in the published package.

To remove manual installs, delete `<HOME>/.codex/skills/agentgrade` and/or `<HOME>/.claude/skills/agentgrade`.
