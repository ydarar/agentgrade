# MCP Likely Candidates (Shortlist Seed)

Use this shortlist to avoid scanning the entire registry for common workflows.
Always verify each candidate live via registry API before recommending.

## How to use this file

1. Infer top capability gaps from evidence.
2. Start with the matching candidates below.
3. Validate each candidate with:
   - `GET /v0.1/servers/{serverName}/versions/latest`
4. If shortlist does not cover the gap, use bounded fallback scan (max 3 pages).

## Capability -> candidate server IDs

### GitHub workflows (PR/issues/repo ops)

- `io.github.github/github-mcp-server`
- `io.github.crypto-ninja/github-mcp-server`

### Documentation retrieval

- `io.github.docfork/docfork`
- `com.docfork/docfork-mcp`

### Web and code research

- `ai.exa/exa`

### Browser automation

- `io.github.browserbase/mcp-server-browserbase`

### Local filesystem workflows

- `io.github.domdomegg/filesystem-mcp`

### Error and incident analysis

- `io.github.getsentry/sentry-mcp`

### Database exploration

- `io.github.bytebase/dbhub`

## Notes

- This is a seed list, not a lockfile.
- Do not recommend any entry without live verification and evidence-backed fit.
- Favor minimal server sets over broad bundles.
