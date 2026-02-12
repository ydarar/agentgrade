# Agentgrade Skills Pack

This folder is a standalone distribution of reusable skills.
It is designed to be copied into a Codex or Claude Code skills directory.

## Easiest install (recommended)

```bash
npx agentgrade install
```

## What is included

- `agentgrade/`
  - `SKILL.md`
  - `bin/collect-evidence.mjs`
  - `agents/openai.yaml`
  - `references/*.md`

## Manual install (macOS/Linux)

```bash
mkdir -p "$HOME/.codex/skills" "$HOME/.claude/skills"
rm -rf "$HOME/.codex/skills/agentgrade" "$HOME/.claude/skills/agentgrade"
cp -R ./skills/agentgrade "$HOME/.codex/skills/"
cp -R ./skills/agentgrade "$HOME/.claude/skills/"
```

## Manual install (Windows PowerShell)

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

## Verify install

1. Start a Claude Code or Codex session in any repo.
2. Invoke `$agentgrade`.
3. Confirm the output includes `Gradecard (A-F)`.

## Runtime expectations

- Transcript-first evidence from:
  - Claude: `~/.claude/projects/`
  - Codex: `~/.codex/sessions/` and `~/.codex/archived_sessions/`
- No required dependency on `.agentgrade/*` artifacts.
- Default transcript window: latest 5 non-trivial sessions.
- MCP lookup is shortlist-first with bounded fallback (no full registry crawl by default).
- Repo-only fallback when transcripts are unavailable (confidence capped).

## Publishing guidance

- Publish only this `skills/` folder as a tarball/zip/Git repo subtree.
- Keep relative paths intact:
  - `agentgrade/SKILL.md`
  - `agentgrade/agents/openai.yaml`
  - `agentgrade/references/*`
- Include `skills/LICENSE` in the published package.

## Uninstall

Recommended:

```bash
npx agentgrade uninstall
```

Manual (any platform): remove `<HOME>/.codex/skills/agentgrade` or `<HOME>/.claude/skills/agentgrade`.

## Versioning

This pack follows the parent project release cadence.
If you publish independently, tag versions explicitly (for example `skills-v1.0.0`).
