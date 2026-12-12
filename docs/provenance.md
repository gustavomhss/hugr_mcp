# Extraction provenance

- Initial HuGR MCP baseline: [`2595c07b8430b88f2b6242d06e6c0055fb170589`](https://github.com/gustavomhss/hugr_mcp/commit/2595c07b8430b88f2b6242d06e6c0055fb170589).
- Original toolkit source reference for dependency recovery: [`c18f78c6252306aea6b4d793f32474071d60345e`](https://github.com/gustavomhss/HuGR_Tools/commit/c18f78c6252306aea6b4d793f32474071d60345e).
- The MIT license text is copied from the original toolkit at that pinned revision.
- [TOOLS.md](../TOOLS.md), [TRIAGE_LEDGER.md](../TRIAGE_LEDGER.md) and [designs/APPROVED_LEDGER.md](../designs/APPROVED_LEDGER.md) are historical evidence, not live shipping claims.
- [designs/UNBUILT.md](../designs/UNBUILT.md) lists 128 unique pending names; [designs/BUILT_FROM_DESIGNS.md](../designs/BUILT_FROM_DESIGNS.md) lists one implemented name. Historical headings and the 157 KEEP tally include duplicate/inconsistent group counts. The canonical inventory records the 129 distinct names represented by the deduplicated lists.
- The baseline contained 23 historical REFACTOR names without a matching directory. The [webhook rename](../evidence/inventory/webhook-health-rename.md) is now explicitly resolved to `stripe/webhook_delivery_lag_vs_edge`, leaving 22 unresolved identities. This records lineage, not live qualification; the original TOOLS.md and ledgers retain their historical contents.
- `baseline` in the canonical inventory identifies the extraction origin, not the latest reviewed main commit. The [project inventory reconciliation](inventory-status.md) distinguishes current main, work in open PRs and historical design-name provenance.
- Tool IDs are provider-qualified. The same directory basename across providers does not represent the same tool.
- No existing tool body was rewritten as part of inventory adoption.

## Neutral kernel recovery

The 15 source files under `packages/kernel/src/{formatter,http,ports,tool}` were copied byte-for-byte from the pinned upstream revision. The local package manifest, entrypoint, compiler config and foundation tests are new. Hosted identity, entitlements, payments and the old network gateway were not imported.

## Shared analysis recovery

40 shared source files were recovered from the pinned upstream commit, including the incident compatibility modules, provider signal clients and supporting pure utilities. Of these, constants.ts was adapted to remove SaaS tier quotas, free-tool allowlists and subscription cache constants. The shared entrypoint, package manifest and tests are local additions. The original nine hugr/1 files are unchanged. No hosted middleware, deployment bindings or excluded tool implementations were imported.

## Pilot provider workspace and regression tests

The PagerDuty support adapter, formatter, types and adapter test were restored from the pinned upstream revision. Its constants file omits the historical tier/trial section. The 12 existing handler directories are unchanged. Three upstream shared regression suites were restored. Vitest and its pinned transitive closure were extracted from the original lock; unrelated upstream dependencies and workspace packages were not copied. No hosted server or registration was imported.

## HTTP provider candidate recovery

Recovered 41 support files across Stripe, Vercel, Sentry and Supabase, including existing adapter tests and incident helpers. The four constants files omit the original tier quotas and trial definitions. All candidate tool directories remain unchanged. No old hosted server, registration, billing or deployment configuration was imported. All workspaces use the existing pinned dependency closure and Linux CI.

## Remaining provider workspace recovery

Recovered the 49 support files across seven AWS packages and Cloudflare from the pinned upstream source. Removed only the SaaS tier/trial and free-tool allowlist constants, preserving provider-specific defaults. Added workspace manifests, compiler and test configurations with pinned dependency closure. Existing tool candidates remain unchanged and unregistered. No hosted server or deployment configuration was imported.

## Cloudflare metadata compatibility

The 17 Cloudflare tool entrypoints were adjusted to use the local kernel ToolModule type and remove legacy premium metadata. A compatibility type entrypoint restores the original handler imports without changing handler logic. The inventory gate now requires a manifest, MIT license, typecheck/test scripts and compiler/test configuration for every catalogued provider.
