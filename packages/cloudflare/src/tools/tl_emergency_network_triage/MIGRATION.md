# Route/tunnel reference snapshot — migration contract v1

Root approved and froze contract v1 before implementation. Contract SHA-256: `8345348b02e6aa2b19a2cb4d5c9536181e18c590182c8353bd8f8292ad05f474`. This file specifies the new bounded offline implementation; runtime registration, CI and final qualification remain separate gates.

## Identity, purpose and preserved scope

- Existing catalog ID: `cloudflare/emergency_network_triage`.
- MCP name / exported `TOOL`: `cf_route_tunnel_reference_snapshot`.
- Package subpath: `@hugr/cloudflare/route-tunnel-reference-snapshot`.
- Module: `packages/cloudflare/src/tools/tl_emergency_network_triage/snapshot.ts`.
- Exports: `RouteTunnelReferenceInput`, `RouteTunnelReferenceFindings`, `assessRouteTunnelReference`, `TOOL`.
- Operator question: which supplied static-route nexthop aliases literally reference at least one of the two supplied tunnel endpoint aliases, after checking account scope, and what independent tunnel/route configuration accompanies those observations?

Presence means at least one literal reference. Multiple matching tunnels and both matching endpoint labels are preserved. This is not a unique route selection, effective path, liveness, packet delivery, reachability, failover or blackhole determination. Configured health-check enabled=false is a known configuration value, not a tunnel-failure observation. Priority and weight are independent values, including known zero; no best-route algorithm is applied. Endpoint role labels are normalized caller observations, not a claim about which endpoint an upstream API requires for routing.

Preserve all nine existing legacy files. Add only `snapshot.ts`, `snapshot.test.ts`, `MIGRATION.md` and the package export. No API/SDK use, credentials, live network access, address scans, traffic generation, tunnel probes, routing changes, automated response or remediation. No address, prefix or expression evaluation: all keys are non-sensitive aliases. Syntax cannot attest anonymization, authorization or provenance. The narrower contract uses the legacy workflow's tunnel and static-route observation families; DNS rules, BGP advertisements and address maps remain outside this contract rather than supplying unsupported path conclusions.

## Primitives

Reuse existing shared `observationId`, `epochSeconds`, `sourceState`, `compare`, `pct`, `snapshotReport` and `SnapshotReport`.

- `Alias`: case-sensitive ASCII `[a-zA-Z0-9_-]`, length 1–48, no trimming/coercion.
- `Time`: integer epoch seconds, 1–4,102,444,800.
- `State`: complete | partial | unavailable.
- Nullable required fields mean unknown. Zero and false remain known observations.
- All object schemas are strict; unknown keys and malformed primitives are rejected.

## Exact input schema

All keys are required. Input row order may vary.

```ts
type RouteTunnelReferenceInput = {
  scopeAlias: Alias;
  accountAlias: Alias;
  capturedAt: Time;
  basis: "supplied_route_tunnel_references";
  tunnels: {
    state: State;
    accountAlias: Alias | null;
    observedAt: Time | null;
    records: Array<{
      alias: Alias;
      kind: "gre" | "ipsec" | "other" | "unknown";
      cloudflareEndpointAlias: Alias | null;
      customerEndpointAlias: Alias | null;
      healthCheckEnabled: boolean | null;
    }>; // 0..8, unique record alias
  };
  routes: {
    state: State;
    accountAlias: Alias | null;
    observedAt: Time | null;
    records: Array<{
      alias: Alias;
      prefixAlias: Alias | null;
      nextHopAlias: Alias | null;
      priority: number | null; // integer 0..1,000,000,000
      weight: number | null; // integer 0..1,000,000,000
    }>; // 0..8, unique record alias
  };
};
```

An unavailable collection requires null accountAlias, null observedAt and no records. Complete/partial empty collections and unknown scope/timestamps are accepted and retain their gaps. Only record aliases must be unique within each collection; repeated endpoint aliases or next-hop aliases are valid witnesses. Collection completeness is caller-declared for the supplied selection, not independently verified account coverage. Future observedAt values are allowed and produce negative signed offsets.

## Exact findings schema

Root retains `scopeAlias`, `accountAlias`, `capturedAt`, `basis`. Both collections retain every accepted field and every row, sorted by record alias using binary compare, and add:

- `scopeIdentity: matched | mismatch | unknown`, based solely on collection accountAlias versus focal accountAlias; null -> unknown.
- `captureOffsetSeconds: integer | null`, capturedAt - observedAt, with signed values preserved.

Indices reference the canonical arrays and are 0..7, with strictly ascending lists. Each tunnel row additionally contains `matchingRouteIndexes: number[]` and `unresolvedRouteIndexes: number[]`, each max 8. Each route row additionally contains:

```ts
{
  matchingTunnels: Array<{
    tunnelIndex: number; // 0..7, ascending, no duplicates
    matchingEndpoints: Array<"cloudflare" | "customer">;
      // 1..2, canonical role order cloudflare then customer; no duplicates
  }>; // max 8
  unresolvedTunnelIndexes: number[]; // max 8, ascending, disjoint from matches
  reference: "present" | "not_observed" | "unknown";
  reason:
    | "route_scope_mismatch" | "route_scope_unknown"
    | "tunnels_unavailable" | "tunnel_scope_mismatch" | "tunnel_scope_unknown"
    | "next_hop_unknown" | "matching_endpoint_alias"
    | "unresolved_endpoint_aliases" | "tunnels_partial"
    | "complete_tunnels_no_match";
}
```

Root additionally contains `unreferencedTunnelIndexes`: all canonical tunnel indices with an empty matchingRouteIndexes array. This is the complement of observed raw positive references; a tunnel may still have unresolvedRouteIndexes, so this list does not assert that it has no dependency in reality.

### Raw bounded pair calculation

Compute all supplied route × tunnel pairs (at most 64), independently of collection scope, completeness, source times, kind, configured health check, prefix alias, priority and weight.

For a pair, `matchingEndpoints` contains cloudflare exactly when nextHopAlias and cloudflareEndpointAlias are both nonnull and equal; customer similarly. Preserve both labels if both equal. If the list is nonempty, the pair is positive. This known positive wins even if the other endpoint alias is unknown. If it is empty and nextHopAlias is known and both endpoint aliases are known, the pair is negative. Otherwise the pair is unresolved.

For each route, keep every positive pair in matchingTunnels and every unresolved pair in unresolvedTunnelIndexes. For each tunnel, include every corresponding route index in the reciprocal matchingRouteIndexes or unresolvedRouteIndexes. A pair is in exactly one category. Negatives are the recoverable complement of positive and unresolved pairs in the full bounded Cartesian domain. No pair is silently dropped or selected as uniquely effective. All raw witnesses survive wrong-account or otherwise unscored observations.

### Primary route-reference precedence

Evaluate each route in this exact order:

1. Route collection scope mismatch: unknown / route_scope_mismatch.
2. Route collection scope unknown: unknown / route_scope_unknown.
3. Tunnels unavailable: unknown / tunnels_unavailable.
4. Tunnel collection scope mismatch: unknown / tunnel_scope_mismatch.
5. Tunnel collection scope unknown: unknown / tunnel_scope_unknown.
6. Route nextHopAlias null: unknown / next_hop_unknown.
7. matchingTunnels nonempty: present / matching_endpoint_alias.
8. unresolvedTunnelIndexes nonempty: unknown / unresolved_endpoint_aliases.
9. Tunnels state partial: unknown / tunnels_partial.
10. Otherwise: not_observed / complete_tunnels_no_match.

Thus positive references remain present under partial selection; a negative requires a known nexthop, both collection identities matched, complete tunnels, and no matching or unresolved pair. Empty complete identity-matched tunnels establish bounded no-match for a known nexthop, while an unknown nexthop remains unknown even against an empty collection. Partial route selection does not invalidate comparisons for supplied rows. No primary reference is derived from metadata or risk heuristics.

## Summary fields and formulas

Root `summary` is a strict object containing these integers:

- `tunnels`, `routes`: respective array sizes, 0..8.
- `presentReferences`, `notObservedReferences`, `unresolvedReferences`: route counts by reference, sum routes.
- `matchingPairs`, `unresolvedPairs`: sums of route matchingTunnels/unresolvedTunnelIndexes lengths; each 0..64, equal corresponding reciprocal sums.
- `nonMatchingPairs`: routes * tunnels - matchingPairs - unresolvedPairs, 0..64.
- `referencedTunnels`: count of tunnels with nonempty matchingRouteIndexes, 0..8.
- `unreferencedTunnels`: unreferencedTunnelIndexes length, 0..8; sum with referencedTunnels equals tunnels.
- `healthChecksEnabled`, `healthChecksDisabled`, `unknownHealthChecks`: raw true/false/null counts; sum tunnels.
- `greTunnels`, `ipsecTunnels`, `otherKindTunnels`, `unknownKindTunnels`: raw kind counts; sum tunnels.
- `routesWithKnownPriority`, `routesWithKnownWeight`: nonnull raw-value counts, 0..8. A known zero contributes to these counts.

All row-count fields are bounded 0..8 and pair-count fields 0..64. The full Findings validator reconstructs exact input from retained raw observations and recomputes scope identities, signed offsets, canonical ordering, complete matching endpoints, forward/reverse indexes, negative complements, all primary reasons, every count, ratios and quality. Reject added or removed rows, duplicate/noncanonical indexes, altered witnesses, wrong counts, altered raw/input invariants and forged computed fields. Parse through strict object schemas before equality so harmless object-key order does not affect validation.

## Scored and unscored behavior

Append these root findings fields:

- `presentReferenceSharePercent: number | null`: D = presentReferences + notObservedReferences. When D>0 use pct(presentReferences,D), otherwise null.
- `referenceComparisonCoverage: number | null`: D / routes for nonempty supplied routes; null for an empty route collection. This is comparison coverage of supplied routes, not route-table completeness or calibrated operational confidence.
- `dataQuality: State`, as specified below.

When D=0 return not_scored / insufficient_evidence with all exact findings. Empty input gives null coverage; a nonempty entirely unresolved route selection gives zero coverage. A known 0% with a positive denominator is scored. Neither unavailable inventory nor unknown nexthop becomes zero present-reference evidence.

For scored output use snapshotReport, decision.score = presentReferenceSharePercent, confidence = referenceComparisonCoverage, counts = summary. Verdict is observed_route_tunnel_references for complete quality and partial_route_tunnel_references otherwise. There is no next action, operational-impact estimate, incident label, tunnel health inference or effective forwarding claim.

## Context quality

Tunnel source gap is true when its state is not complete, scopeIdentity not matched, observedAt null, or any tunnel has kind unknown, either endpoint alias null, or healthCheckEnabled null. Route source gap is true when its state is not complete, scopeIdentity not matched, observedAt null, or any route has prefixAlias, nextHopAlias, priority or weight null.

dataQuality is unavailable iff both collection states are unavailable. Otherwise partial iff either source gap, any unresolvedReferences, or any unresolvedPairs; otherwise complete. Other-kind labels are known observations. Known false, zero and future timestamps do not independently create a gap. A route can be present with full comparison coverage while other endpoint/context observations keep quality partial.

Canonical source names are supplied_network_tunnels and supplied_static_routes; source status is degraded iff that source gap is true and records is its supplied row count. A single partial_data degraded entry appears iff overall quality is not complete, with confidence_penalty = 1 - confidence. Complete unscored evidence uses the same findings schema and 20,000-byte publication boundary.

## Bounds and meaningful tests

Keep canonical scored and unscored outer records within 20,000 UTF-8 bytes, without trimming. Test 8 tunnels × 8 routes, all 48-character aliases, known zero and maximum 1,000,000,000 priority/weight, time extremes, dense all-pair positive witnesses with both endpoint labels, degraded dense context, sparse full negatives, and mixed unknown pairs. Capture `HUGR_ROUTE_TUNNEL_REFERENCE_BOUND` from the first full suite: tool, tunnels=8, routes=8, pairDomain=64, endpointRoles=2, aliasLength=48, inputBytes, denseBytes, degradedDenseBytes, sparseBytes, mixedBytes, unscoredBytes, providerCalls=0, providerCallBasis=source_review_only.

Semantic tests must cover both endpoint roles, same alias in both roles, multiple matching tunnels, known-positive dominance over an unknown second endpoint, negative requiring two known unequal endpoints, null nexthop against empty complete input, partial positive versus partial no-match, complete empty no-match, scope precedence collisions, retained raw wrong-scope witnesses, case sensitivity, canonical permutations and reciprocity, duplicate row rejection, independent kind/health/priority/weight/prefix observations, false-versus-null and zero-versus-null, signed future offsets, unscored retention, schema tampering and bounds/max+1 rejection. Runtime official-client coverage includes full findings in both modes, unscored parity, invalid-input non-echo and production registration only after the separate gates pass.

This contract makes no current upstream routing-schema or health assertion. Its observation families come from the preserved legacy tunnel/route composite, with normalization and physical interpretation kept explicitly outside the analyzer.


## Local implementation handoff evidence

The first actual `corepack pnpm --filter @hugr/cloudflare typecheck` execution passed. The first full Cloudflare suite, run with `--reporter=verbose`, passed **475 tests / 32 files**, including **32** tests in this module and 64 new tests across the two-module isolated worktree. No failed attempt or extraction rerun occurred. These local results do not certify later MCP registration, CI, or merge.

Implementation SHA-256: `a04f83be05356f49467d0c175ca72b99c7767e634aa2fe0f239361b557fcb711`. Test SHA-256: `e839ad342d942580da9cb65e1cbf1afe60a4f069c8b89020570639283b4a5936`. Typecheck log SHA-256: `f7e65a88f22f5b0ca4177c582e886f3965495f4f81b7aa5b446b52ec924d6fb4`. Full suite log SHA-256: `7277699a358573b64b910589888df507c4d65ad81d08221cf2ae3b38f79dbcad`.

The measurement was emitted by that original full suite; provider-call absence is a source-review statement, not live network instrumentation.

```json
{
  "tool": "cf_route_tunnel_reference_snapshot",
  "tunnels": 8,
  "routes": 8,
  "pairDomain": 64,
  "endpointRoles": 2,
  "aliasLength": 48,
  "inputBytes": 4277,
  "denseBytes": 14044,
  "degradedDenseBytes": 14371,
  "sparseBytes": 9903,
  "mixedBytes": 11998,
  "unscoredBytes": 10528,
  "providerCalls": 0,
  "providerCallBasis": "source_review_only"
}
```
