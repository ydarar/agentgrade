# MCP Recommendation Policy

Use this policy to recommend MCP servers from `https://registry.modelcontextprotocol.io`.

## Ingestion contract

Use a staged strategy to avoid scanning the full registry by default.

### Stage 1: Shortlist-first lookup (default)

- Infer top capability gaps from transcript/repo evidence.
- Map each capability to candidate server IDs from `references/mcp-likely-candidates.md`.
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
