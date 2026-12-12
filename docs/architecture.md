# Architecture

Operational comparison evidence lives in [utility48](../benchmarks/utility48/RESULTS.md). Its synthetic source MCP server and calculation bridge are test infrastructure, not another product runtime or registered provider. Consumers use the actual accepted standalone package when they choose a snapshot and prepare their own inputs from the shared sources. The CI replay binds the historical package and evidence; current distribution and contract gates remain separate.

## Non-negotiable product boundaries

- MIT, standalone, free; no paid capabilities, account entitlement, proprietary host or Orchestra prerequisite.
- Local-first, user-owned deployment. Start with standard MCP stdio, using the official SDK; add a self-hosted network transport only after an independent review of isolation and authentication.
- Users supply their own least-privilege provider credentials. Never request a HuGR token for local use. No credentials in source control, output or logs. No mandatory telemetry or remote license check.
- Default to read-only diagnostics of explicitly authorized environments. Recommendations are data, never automatically executed. Unreviewed imported candidates are not exposed through discovery or invocation.
- Every integration uses explicit provider configuration. An absent optional source must be visible as degraded; an absent required source must fail closed. No implicit access to other accounts.

## Current foundation and distribution scope

The [foundation gate map](foundation-gates.md) closes build, protocol and source-checkout stdio acceptance for the 108 qualified offline snapshots. Legacy live handlers and the staged RDS collector retain their separate status. [F3-P1](distribution.md) packages the same explicit registry and canonical catalog into a local standalone archive, with its own isolated Linux acceptance gate. Operational utility and public publication remain separate from this packaging work.

Historical batch receipts below describe their original candidate and registration counts; they are not the current inventory.

## Target boundaries

```text
MCP client (any compliant client)
  -> local stdio runtime / validated registry
     -> qualified provider tools
        -> provider adapters (user credentials)
        -> shared protocol (versioned evidence + verdict)
        -> local, scoped optional history
```

Use one small runtime and provider modules, not a server implementation per tool. Reuse the existing shared protocol where justified; do not carry SaaS-specific authentication, payments, entitlements or deployment topology into the local product.

All 13 provider workspaces are structurally recovered and have a green build/regression baseline. All 108 imported IDs have explicitly reviewed offline snapshot implementations; their legacy live handlers remain unqualified. Recovery must be selective: use pinned upstream source and license, preserve existing tool bodies, and import only support dependencies needed by candidates. Keep registry membership explicit and verify it in CI. No old, discarded tool is reintroduced merely because upstream had it.

The notification, SSO-access and IPv4-membership additions keep collection outside the analyzer. Explicit policy references, requested/returned lookup identities and mathematical address/range comparisons use separate contracts; alert types, SAML/invitation metadata and reported configuration status cannot supply a missing primary comparison. Every accepted row and cross-reference remains present in scored and unscored outputs.

The warning/dispute, issue-event detail and function-error snapshots follow the same separation. Exact charge references produce a complete bounded pair table and independently signed chronology. Requested event keys select detail lookups, with returned-event and focal-issue identities checked separately. Function error ratios sum only complete execution/error count pairs; API and inventory observations remain independent context. Explicit absence, unknown evidence and a known zero denominator have distinct meanings. Strict findings validation recomputes canonical order, both directions of each join and every aggregate without dropping unscored observations.

The Prevent repository-context, auth identity-chronology and route-configuration snapshots keep independent relationships explicit. Repository lookup identity does not overwrite the separately supplied finding collection scope; descriptive resolution and severity counts survive a wrong-scope unscored result. Profile identity and each identity row's owner must support a sign-in comparison, while provider groups retain reciprocal witnesses even for unresolved rows. Route lookups are selected by an exact project/route tuple, and both returned identities must match before comparing requested type, destination or method sets. A known requested mismatch remains a deviation when another criterion is unknown; header names stay contextual. Each strict findings validator reconstructs its input and every derived value. These contracts establish no compromise, security enforcement or live reachability.

The firewall, fleet interval and DLP profile snapshots preserve separate comparison and context dimensions. Firewall flags are compared only after both returned scope identities match; not-requested controls, absent lookups and unknown values remain distinct. Fleet event associations use explicit closed intervals and focal-location identities, with reciprocal matching/unresolved indexes and recoverable nonmatching complements in the complete bounded pair domain; count deltas stay independent of association, chronology validity and source scope. DLP entry comparisons require independent profile and collection identity checks, while explicit rule profile-reference lists support separate enabled/HTTP associations without evaluating conditions. All three recompute complete canonical findings and retain accepted observations when no score denominator exists. None diagnoses an attack, connectivity failure, leak or effective enforcement.

The existing protocol and incident-format variants need an explicit compatibility plan. A migration must preserve semantics and distinguish verified evidence from heuristic scores. No global score comparability without calibration. Missing/partial/paginated data, scope, time window and assumptions are part of the output contract. Maintain a compact structured MCP result with an accessible evidence path.

See [protocol migration](protocol-migration.md) for the canonical publication boundary and legacy migration rules.

The standalone transport foundation lives in `packages/runtime`: official SDK stdio, a checked-in qualified registry, offline catalog, strict result boundary, bounded admission and cooperative cancellation. The production registry contains only explicitly qualified offline implementations; no provider integration is exposed merely because its workspace compiles. The runtime does not yet load credentials or persist history.

The optional repeatable `--tool <exact MCP name>` startup argument selects a fixed subset after the full catalog and registry have passed validation. The same selected map supplies discovery and invocation; excluded names return `unknown_tool`. Default startup retains the full registry, and the separate `--catalog` command retains the global inventory. Selection preserves complete descriptors and results, does not load additional handlers and requires restarting the process to change. See [tool selection](tool-selection.md) for usage, validation and measurement scope.

The checkout launcher (`packages/runtime/bin/hugr-mcp.mjs`) resolves its own runtime dependencies without a package-manager subprocess. The production dependency closure excludes the staged RDS SDK integration and the unqualified CloudWatch/CloudWatch Logs, Lambda, EC2, IAM, AWS Security and AWS Security Ext SDK clients; a clean Linux production-install smoke gate exercises catalog discovery and every currently qualified snapshot (108 tools) through the launcher. The batch43 candidate registry remains the main93 baseline, with only the three additions available in its isolated fixture. Its [candidate Foundation run](https://github.com/gustavomhss/hugr_mcp/actions/runs/48927331719) passed **18/18 jobs**, including the existing 93-tool production installation and isolated candidate compatibility. The final 96-tool registration/install gate in [PR #47](https://github.com/gustavomhss/hugr_mcp/pull/47) has a separate evidence scope; the candidate result does not establish its later execution. The installation gate also asserts that all 11 live SDK clients from the IAM, AWS Security and AWS Security Ext providers are unresolvable from their owning package. Distribution packaging has a separate [archive acceptance gate](distribution.md), tracked in the [current gate map](foundation-gates.md).

Batch44 starts from main96 `b54d6f2e1f459a30789386e9097757f53c6e622c`, tree `565ef7e237d1c483a6984dd1b2e31213f4ff4d92`. Its candidate production registry remains at 96, with exactly three additions in an isolated fixture. Initial candidate CI 48932433884 failed one legacy Sentry ranking assertion affected by report-clock text. The corrected candidate 1111bfca1b390b93af6c88568ea107c5b3c363e1 adds only the targeted test fix and preserves the original 16 candidate files byte for byte; its [Foundation run 48933439698](https://github.com/gustavomhss/hugr_mcp/actions/runs/48933439698) passed **18/18 jobs and 190/190 steps**. Root verified the actual checkout, ordered parents, tree, all nine complete markers and the 96-tool production-only installation receipt; an independent reviewer confirmed all 18 complete logs and 17 checkout records. Local promotion typecheck and 18 tests / 2 files passed separately, preserving all six runtime markers. The final 99-tool installation remains its own gate. Product source remains unchanged. The separate [final registration and installation gate](https://github.com/gustavomhss/hugr_mcp/pull/50) expands the explicit registry to 99, retaining every prior tool description and excluding the three legacy names. Candidate and final installation receipts have different registry scopes and must remain separate. No pending design or live collector is implemented by this batch.

## Batch45 — scoped configuration relationships

Firewall exception references separate raw literal alias equality from active blocking-rule configuration and the two collection identities. Operators and negation remain observations; no expression is evaluated. Application/provider references select an exact requested account/provider tuple, check both returned identities, and retain reciprocal and unused lookup witnesses. An omitted point lookup stays unknown even in a complete collection. WAF groups check the selected package, collection and each row before comparing on/off/default_off labels; ruleset and override observations have independent scope identities. All findings validators reconstruct strict input and recompute derived fields. Confidence describes numerical comparison coverage, separately from contextual data quality.

Candidate `b2e79ee4849cd8aad8f9ced6d69c43922dadb108` passed [Foundation](https://github.com/gustavomhss/hugr_mcp/actions/runs/48990711948) with the original 99-tool production registry and exactly three isolated candidates. [PR #54](https://github.com/gustavomhss/hugr_mcp/pull/54) separately tracks the 102-tool registration, installation and merge. No dependencies or workflows change; all 99 prior descriptions and 18 selected legacy files are preserved.

## Final Cloudflare offline qualification

Six bounded analyzers resolve supplied audit/member/token, route/tunnel, campaign/issue and email/scan relationships; inspect custom-rule configuration; and compare normalized Radar periods. Exact source identity, raw references and independent context remain separate from determinate comparisons. Every accepted field survives scored and unscored publication.

Candidate `142a87dcfdabd0ae6e09930b8779767a56ab255e`, tree `7945ce6ac17176af33e4bc0886927138830cae8f`, passed [candidate Foundation](https://github.com/gustavomhss/hugr_mcp/actions/runs/49006103504) with **18/18 jobs and 190/190 steps**, the existing **102-tool** production installation and six isolated candidates. [PR #55](https://github.com/gustavomhss/hugr_mcp/pull/55) records the separate **108-tool** registration, production installation and merge gate. All 102 prior IDs, names and descriptions retain their order, and all 42 selected legacy files remain exact. Provider changes add six source/test/migration triples and six package exports. Dependencies, lockfile, workflows and shared protocol remain unchanged.
