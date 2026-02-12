# MCP Recommendation Policy

Use this policy to recommend MCP servers from `https://registry.modelcontextprotocol.io`.

## Ingestion contract

Use a staged strategy to avoid scanning the full registry by default.

### Stage 1: Shortlist-first lookup (default)

- Infer top capability gaps from transcript/repo evidence.
- Map each capability to candidate server IDs from the shortlist below.
- Verify candidates directly with:
  - `GET /v0.1/servers/{serverName}/versions/latest`
- Budget: up to 12 direct candidate lookups total.

### Stage 2: Bounded discovery fallback

Use only when shortlist results are insufficient (for example fewer than 2 viable candidates).

- Query `GET /v0.1/servers?limit=100` with cursor pagination.
- Hard limit: 3 pages (max 300 rows).
- Stop early once enough relevant active/latest options are found.

### Stage 3: Exhaustive crawl (opt-in only)

- Full pagination until cursor exhaustion is allowed only if user explicitly requests exhaustive coverage.

Always record retrieval date/time, endpoint URLs, and strategy used.

## Selection rules

- Recommend only servers found in the live registry response.
- Tailor recommendations to detected stack and workflows.
- Prioritize low-risk, high-impact servers first.
- Keep the set minimal; avoid "kitchen sink" installs.
- Prefer entries marked `isLatest=true` in official metadata.
- Prefer shortlist matches with strong capability fit before generic alternatives.

## Prioritization tiers

- Core: needed for current daily tasks.
- High leverage: likely to increase speed/quality with moderate setup.
- Optional: useful but non-critical.

## Risk gates

- Flag high-risk capabilities (`delete`, `destroy`, production-admin scope).
- Require explicit approval for destructive/production-affecting tooling.
- Prefer read/search/audit tooling by default.
- Exclude servers with `status=deleted`.
- De-prioritize `status=deprecated` unless user explicitly requests legacy support.

## Output contract

For each recommendation, include:

- `registryId`
- `why` (project-specific)
- `expectedImpact` (1-10)
- `risk` (`low|medium|high`)
- `setupNotes`
- `sourceUrl`
- `registryStatus`

Also include a search summary:

- `searchStrategy` (`shortlist_only|shortlist_plus_bounded|exhaustive`)
- `registryCallsUsed`
- `pagesScanned`

## Validation rule

- If registry is unavailable, return no MCP recommendations and explain why.

---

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

Given candidate IDs from the shortlist below, request latest metadata per candidate:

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

---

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
