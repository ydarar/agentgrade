# Agentgrade Skills Pack

This folder is a standalone distribution of reusable skills.
It is designed to be copied directly into a Codex skills directory.

## Easiest install (recommended)

```bash
npx agentgrade install
```

## What is included

- `agentgrade/`
  - `SKILL.md`
  - `agents/openai.yaml`
  - `references/*.md`

## Manual install (macOS/Linux)

```bash
mkdir -p "${CODEX_HOME:-$HOME/.codex}/skills"
rm -rf "${CODEX_HOME:-$HOME/.codex}/skills/agentgrade"
cp -R ./skills/agentgrade "${CODEX_HOME:-$HOME/.codex}/skills/"
```

## Manual install (Windows PowerShell)

```powershell
$codexHome = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME ".codex" }
New-Item -ItemType Directory -Force -Path (Join-Path $codexHome "skills") | Out-Null
Remove-Item -Recurse -Force (Join-Path $codexHome "skills\\agentgrade") -ErrorAction SilentlyContinue
Copy-Item -Recurse -Force ".\\skills\\agentgrade" (Join-Path $codexHome "skills\\agentgrade")
```

## Verify install

1. Start a Codex session in any repo.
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

Manual (any platform): remove `<CODEX_HOME>/skills/agentgrade`.

## Versioning

This pack follows the parent project release cadence.
If you publish independently, tag versions explicitly (for example `skills-v1.0.0`).
