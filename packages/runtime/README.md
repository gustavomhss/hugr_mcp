# Standalone runtime foundation

Run from the repository checkout after a frozen install:

`pnpm --filter @hugr/mcp-runtime exec tsx src/cli.ts --catalog`

The MCP stdio entrypoint is `packages/runtime/src/cli.ts`. Use a direct executable (Node with the local tsx loader, or the local tsx executable) in an MCP client configuration; do not wrap protocol traffic in a package-manager command that prints lifecycle banners to stdout.

The runtime is local-only and uses the pinned official MCP SDK. No HuGR login, billing, license service, remote gateway or telemetry. It does not load provider credentials. The explicit registry contains the four reviewed offline Stripe and Vercel snapshot implementations only. Original live handlers, RDS and synthetic test fixtures remain unregistered.

The offline catalog command reports candidate and design counts. `tools/list` lists only the exact explicit qualified registry. Unknown names, invalid inputs, malformed outputs and oversized responses fail explicitly. Limits currently bound admission and response time; cancellation is cooperative, and timed-out calls occupy their slot until their work settles. These limits are not a sandbox or a guarantee of upstream cancellation.

No network server, execution outside reviewed handlers, package distribution release or live provider qualification is claimed here. Real provider wiring, local credential configuration, scoped persistence and provider-specific safety validation are separate gates.

### Optional structured-output text policy

`HUGR_MCP_TEXT_MODE=json` (default) preserves the complete serialized JSON in the MCP text fallback and the validated structured output. For MCP clients explicitly verified to consume `structuredContent`, the operator may set `HUGR_MCP_TEXT_MODE=summary`: only the duplicate text fallback becomes a concise decision summary. The full validated structured result, including evidence and limitations, stays unchanged. This option is not suitable for text-only clients. Unknown values fail startup. Error results and noncanonical content are unchanged. No token savings are claimed without measuring the actual model/client path.

### Available offline tools

- `stripe_price_migration_snapshot`: supplied stable subscription-item baseline/current price observations and optional eligible invoice line evidence (up to 24 items).
- `stripe_balance_reconciliation_snapshot`: supplied normalized ledger opening/closing balances and up to 40 signed unique postings across at most four currencies.

- `vercel_build_duration_snapshot`: one successful build compared with at most 30 explicitly comparable earlier observations (minimum three eligible baseline builds).
- `vercel_artifact_storage_snapshot`: measured sizes and tag groups for up to 50 unique selected artifact aliases; unknown sizes and cache status are explicit.

All four require no provider credentials, read no files, make no provider requests and perform no mutation. Supply normalized, non-sensitive aliases and observations; the tools do not attest data provenance, bank settlement, cache efficiency, storage cost, or live account correctness. See the tool migration specifications and evidence records in the repository. All other tools remain unqualified.
