# Architecture

## Non-negotiable product boundaries

- MIT, standalone, free; no paid capabilities, account entitlement, proprietary host or Orchestra prerequisite.
- Local-first, user-owned deployment. Start with standard MCP stdio, using the official SDK; add a self-hosted network transport only after an independent review of isolation and authentication.
- Users supply their own least-privilege provider credentials. Never request a HuGR token for local use. No credentials in source control, output or logs. No mandatory telemetry or remote license check.
- Default to read-only diagnostics of explicitly authorized environments. Recommendations are data, never automatically executed. Unreviewed imported candidates are not exposed through discovery or invocation.
- Every integration uses explicit provider configuration. An absent optional source must be visible as degraded; an absent required source must fail closed. No implicit access to other accounts.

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

All 13 provider workspaces are structurally recovered and have a green build/regression baseline. Ninety-six explicitly reviewed offline snapshot implementations are qualified; their legacy live handlers and the other catalog candidates remain unqualified. Recovery must be selective: use pinned upstream source and license, preserve existing tool bodies, and import only support dependencies needed by candidates. Keep registry membership explicit and verify it in CI. No old, discarded tool is reintroduced merely because upstream had it.

The notification, SSO-access and IPv4-membership additions keep collection outside the analyzer. Explicit policy references, requested/returned lookup identities and mathematical address/range comparisons use separate contracts; alert types, SAML/invitation metadata and reported configuration status cannot supply a missing primary comparison. Every accepted row and cross-reference remains present in scored and unscored outputs.

The warning/dispute, issue-event detail and function-error snapshots follow the same separation. Exact charge references produce a complete bounded pair table and independently signed chronology. Requested event keys select detail lookups, with returned-event and focal-issue identities checked separately. Function error ratios sum only complete execution/error count pairs; API and inventory observations remain independent context. Explicit absence, unknown evidence and a known zero denominator have distinct meanings. Strict findings validation recomputes canonical order, both directions of each join and every aggregate without dropping unscored observations.

The Prevent repository-context, auth identity-chronology and route-configuration snapshots keep independent relationships explicit. Repository lookup identity does not overwrite the separately supplied finding collection scope; descriptive resolution and severity counts survive a wrong-scope unscored result. Profile identity and each identity row's owner must support a sign-in comparison, while provider groups retain reciprocal witnesses even for unresolved rows. Route lookups are selected by an exact project/route tuple, and both returned identities must match before comparing requested type, destination or method sets. A known requested mismatch remains a deviation when another criterion is unknown; header names stay contextual. Each strict findings validator reconstructs its input and every derived value. These contracts establish no compromise, security enforcement or live reachability.

The existing protocol and incident-format variants need an explicit compatibility plan. A migration must preserve semantics and distinguish verified evidence from heuristic scores. No global score comparability without calibration. Missing/partial/paginated data, scope, time window and assumptions are part of the output contract. Maintain a compact structured MCP result with an accessible evidence path.

See [protocol migration](protocol-migration.md) for the canonical publication boundary and legacy migration rules.

The standalone transport foundation lives in `packages/runtime`: official SDK stdio, a checked-in qualified registry, offline catalog, strict result boundary, bounded admission and cooperative cancellation. The production registry contains only explicitly qualified offline implementations; no provider integration is exposed merely because its workspace compiles. The runtime does not yet load credentials or persist history.

The checkout launcher (`packages/runtime/bin/hugr-mcp.mjs`) resolves its own runtime dependencies without a package-manager subprocess. The production dependency closure excludes the staged RDS SDK integration and the unqualified CloudWatch/CloudWatch Logs, Lambda, EC2, IAM, AWS Security and AWS Security Ext SDK clients; a clean Linux production-install smoke gate exercises catalog discovery and every currently qualified snapshot (ninety-six tools) through the launcher. The batch43 candidate registry remains the main93 baseline, with only the three additions available in its isolated fixture. Its [candidate Foundation run](https://github.com/gustavomhss/hugr_mcp/actions/runs/48927331719) passed **18/18 jobs**, including the existing 93-tool production installation and isolated candidate compatibility. The final 96-tool registration/install gate in [PR #47](https://github.com/gustavomhss/hugr_mcp/pull/47) has a separate evidence scope; the candidate result does not establish its later execution. The installation gate also asserts that all 11 live SDK clients from the IAM, AWS Security and AWS Security Ext providers are unresolvable from their owning package. Distribution packaging remains a separate release gate.
