# MCP Registry API Guide (Aggregator Pattern)

Use this guide when collecting MCP server data directly from the registry.

Base URL:
- `https://registry.modelcontextprotocol.io`

Primary endpoints:
- `GET /v0.1/servers`
- `GET /v0.1/servers/{serverName}/versions`
- `GET /v0.1/servers/{serverName}/versions/{version}` (`latest` is supported)

## Optimized request pattern (default)

Use candidate verification first, then bounded fallback.

### 1) Verify likely candidates directly (recommended)

Given candidate IDs (for example from `references/mcp-likely-candidates.md`), request latest metadata per candidate:

```bash
curl "https://registry.modelcontextprotocol.io/v0.1/servers/io.github.github%2Fgithub-mcp-server/versions/latest"
curl "https://registry.modelcontextprotocol.io/v0.1/servers/io.github.docfork%2Fdocfork/versions/latest"
curl "https://registry.modelcontextprotocol.io/v0.1/servers/ai.exa%2Fexa/versions/latest"
```

### 2) Bounded list fallback (only if needed)

If candidate coverage is insufficient, scan a bounded subset of the list endpoint:

```bash
curl "https://registry.modelcontextprotocol.io/v0.1/servers?limit=100"
```

Continue with cursor pagination only up to a fixed page budget:

```bash
curl "https://registry.modelcontextprotocol.io/v0.1/servers?limit=100&cursor=<nextCursor>"
```

### 3) Incremental refresh (optional)

```bash
curl "https://registry.modelcontextprotocol.io/v0.1/servers?limit=100&updated_since=2025-10-23T00:00:00.000Z"
```

Constraints:
- `limit` must be `<=100`.
- `updated_since` must be RFC3339 date-time.
- URL-encode path params like `serverName` and `version`.
- Default budget:
  - max direct candidate lookups: 12
  - max list pages: 3
  - max total registry calls: 20
- Exhaustive full-crawl is opt-in only.

## Recommended normalization

For each server item in `servers[]`:
- Extract canonical server metadata from `servers[i].server`.
- Read official metadata from `servers[i]._meta["io.modelcontextprotocol.registry/official"]` when present.
- Track:
  - `name`
  - `description`
  - `repository.url`
  - remote transport URL(s)
  - `status`
  - `publishedAt`
  - `updatedAt`
  - `isLatest`

## Filtering and ranking rules

- Exclude `status=="deleted"` by default.
- De-prioritize `status=="deprecated"` by default.
- Prefer entries where `isLatest==true`.
- Prefer entries with clear repository/source URLs.
- Match servers against project needs (testing, docs, git, package management, infra).
- Prefer shortlist capability matches before broad lexical matches from fallback pages.

## Output requirement

When returning recommendations, include:
- `registryId` (use canonical `name` unless project has a stricter convention)
- Why this is relevant to the current repository
- Risk level (`low|medium|high`)
- Setup notes (auth/env vars/transport)
- Source URL(s)
- Search stats (`searchStrategy`, calls used, pages scanned)
