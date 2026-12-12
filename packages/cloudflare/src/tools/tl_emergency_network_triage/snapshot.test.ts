import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, RouteTunnelReferenceInput, RouteTunnelReferenceFindings, assessRouteTunnelReference } from "./snapshot.js";

type Input = z.infer<typeof RouteTunnelReferenceInput>;
type Findings = z.infer<typeof RouteTunnelReferenceFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
const base = (): Input => ({
  scopeAlias: "scope", accountAlias: "acct", capturedAt: 1000, basis: "supplied_route_tunnel_references",
  tunnels: { state: "complete", accountAlias: "acct", observedAt: 1010, records: [
    { alias: "tunnel_b", kind: "gre", cloudflareEndpointAlias: "beta", customerEndpointAlias: "gamma", healthCheckEnabled: true },
    { alias: "tunnel_c", kind: "other", cloudflareEndpointAlias: "delta", customerEndpointAlias: null, healthCheckEnabled: null },
    { alias: "tunnel_a", kind: "ipsec", cloudflareEndpointAlias: "alpha", customerEndpointAlias: "alpha", healthCheckEnabled: false },
  ] },
  routes: { state: "complete", accountAlias: "acct", observedAt: 990, records: [
    { alias: "route_d", prefixAlias: "prefix_d", nextHopAlias: null, priority: 99, weight: null },
    { alias: "route_a", prefixAlias: "prefix_a", nextHopAlias: "alpha", priority: 0, weight: 0 },
    { alias: "route_c", prefixAlias: null, nextHopAlias: "missing", priority: null, weight: 3 },
    { alias: "route_b", prefixAlias: "prefix_b", nextHopAlias: "gamma", priority: 10, weight: 2 },
  ] },
});
// Complete manually specified pair table and summary; no derivation helper is used.
const expected = (): Findings => ({
  scopeAlias: "scope", accountAlias: "acct", capturedAt: 1000, basis: "supplied_route_tunnel_references",
  tunnels: { state: "complete", accountAlias: "acct", observedAt: 1010, records: [
    { alias: "tunnel_a", kind: "ipsec", cloudflareEndpointAlias: "alpha", customerEndpointAlias: "alpha", healthCheckEnabled: false,
      matchingRouteIndexes: [0], unresolvedRouteIndexes: [3] },
    { alias: "tunnel_b", kind: "gre", cloudflareEndpointAlias: "beta", customerEndpointAlias: "gamma", healthCheckEnabled: true,
      matchingRouteIndexes: [1], unresolvedRouteIndexes: [3] },
    { alias: "tunnel_c", kind: "other", cloudflareEndpointAlias: "delta", customerEndpointAlias: null, healthCheckEnabled: null,
      matchingRouteIndexes: [], unresolvedRouteIndexes: [0, 1, 2, 3] },
  ], scopeIdentity: "matched", captureOffsetSeconds: -10 },
  routes: { state: "complete", accountAlias: "acct", observedAt: 990, records: [
    { alias: "route_a", prefixAlias: "prefix_a", nextHopAlias: "alpha", priority: 0, weight: 0,
      matchingTunnels: [{ tunnelIndex: 0, matchingEndpoints: ["cloudflare", "customer"] }], unresolvedTunnelIndexes: [2], reference: "present", reason: "matching_endpoint_alias" },
    { alias: "route_b", prefixAlias: "prefix_b", nextHopAlias: "gamma", priority: 10, weight: 2,
      matchingTunnels: [{ tunnelIndex: 1, matchingEndpoints: ["customer"] }], unresolvedTunnelIndexes: [2], reference: "present", reason: "matching_endpoint_alias" },
    { alias: "route_c", prefixAlias: null, nextHopAlias: "missing", priority: null, weight: 3,
      matchingTunnels: [], unresolvedTunnelIndexes: [2], reference: "unknown", reason: "unresolved_endpoint_aliases" },
    { alias: "route_d", prefixAlias: "prefix_d", nextHopAlias: null, priority: 99, weight: null,
      matchingTunnels: [], unresolvedTunnelIndexes: [0, 1, 2], reference: "unknown", reason: "next_hop_unknown" },
  ], scopeIdentity: "matched", captureOffsetSeconds: 10 },
  unreferencedTunnelIndexes: [2],
  summary: { tunnels: 3, routes: 4, presentReferences: 2, notObservedReferences: 0, unresolvedReferences: 2,
    matchingPairs: 2, unresolvedPairs: 6, nonMatchingPairs: 4, referencedTunnels: 2, unreferencedTunnels: 1,
    healthChecksEnabled: 1, healthChecksDisabled: 1, unknownHealthChecks: 1,
    greTunnels: 1, ipsecTunnels: 1, otherKindTunnels: 1, unknownKindTunnels: 0, routesWithKnownPriority: 3, routesWithKnownWeight: 3 },
  presentReferenceSharePercent: 100, referenceComparisonCoverage: 0.5, dataQuality: "partial",
});
const single = (): Input => {
  const s = base(); s.tunnels.records = [s.tunnels.records[2]!]; s.routes.records = [s.routes.records[1]!]; return s;
};
function findings(raw: unknown): Findings {
  const r = assessRouteTunnelReference(raw, now);
  return r.kind === "validated_candidate" ? r.envelope.findings : r.findings;
}
function scored(raw: unknown = base()) {
  const r = assessRouteTunnelReference(raw, now);
  if (r.kind !== "validated_candidate") throw Error("Expected determinate route references");
  const checked = prepareQualifiedEnvelope(TOOL, r.envelope, RouteTunnelReferenceFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(r.envelope);
  return r.envelope;
}
function unscored(raw: unknown) {
  const r = assessRouteTunnelReference(raw, now);
  if (r.kind !== "not_scored") throw Error("Expected unscored observations");
  expect(RouteTunnelReferenceFindings.safeParse(r.findings).success).toBe(true);
  return r;
}
const unavailable = () => ({ state: "unavailable" as const, accountAlias: null, observedAt: null, records: [] });

describe(TOOL, () => {
  it("publishes the full manual pair table with both endpoint roles and recoverable negatives", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5, counts: expected().summary, verdict: "partial_route_tunnel_references" });
    expect(e.next_actions).toEqual([]); expect(e.impact.affected_resources).toEqual([]); expect(e.join.correlations).toEqual([]);
    expect(e.findings.summary.matchingPairs + e.findings.summary.unresolvedPairs + e.findings.summary.nonMatchingPairs).toBe(12);
  });

  it("retains the complete manual unscored evidence and raw witnesses under wrong route scope", () => {
    const s = base(); s.routes.accountAlias = "wrong";
    const f = expected(); f.routes.accountAlias = "wrong"; f.routes.scopeIdentity = "mismatch";
    for (const r of f.routes.records) { r.reference = "unknown"; r.reason = "route_scope_mismatch"; }
    f.summary.presentReferences = 0; f.summary.unresolvedReferences = 4;
    f.presentReferenceSharePercent = null; f.referenceComparisonCoverage = 0;
    expect(unscored(s)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: f });
  });

  const reasons: Array<[Findings["routes"]["records"][number]["reason"], (s: Input) => void]> = [
    ["route_scope_mismatch", s => { s.routes.accountAlias = "wrong"; s.tunnels = unavailable(); s.routes.records[0]!.nextHopAlias = null; }],
    ["route_scope_unknown", s => { s.routes.accountAlias = null; s.tunnels = unavailable(); s.routes.records[0]!.nextHopAlias = null; }],
    ["tunnels_unavailable", s => { s.tunnels = unavailable(); s.routes.records[0]!.nextHopAlias = null; }],
    ["tunnel_scope_mismatch", s => { s.tunnels.accountAlias = "wrong"; s.routes.records[0]!.nextHopAlias = null; }],
    ["tunnel_scope_unknown", s => { s.tunnels.accountAlias = null; s.routes.records[0]!.nextHopAlias = null; }],
    ["next_hop_unknown", s => { s.routes.records[0]!.nextHopAlias = null; s.tunnels.records = []; }],
    ["matching_endpoint_alias", s => { s.tunnels.state = "partial"; s.tunnels.records.push({ ...s.tunnels.records[0]!, alias: "unresolved", cloudflareEndpointAlias: "different", customerEndpointAlias: null }); }],
    ["unresolved_endpoint_aliases", s => { s.tunnels.state = "partial"; s.tunnels.records[0]!.cloudflareEndpointAlias = "different"; s.tunnels.records[0]!.customerEndpointAlias = null; }],
    ["tunnels_partial", s => { s.tunnels.state = "partial"; s.routes.records[0]!.nextHopAlias = "missing"; }],
    ["complete_tunnels_no_match", s => { s.routes.records[0]!.nextHopAlias = "missing"; }],
  ];
  it.each(reasons)("uses exact primary reason precedence: %s", (reason, change) => {
    const s = single(); change(s); const f = findings(s);
    const reference = reason === "matching_endpoint_alias" ? "present" : reason === "complete_tunnels_no_match" ? "not_observed" : "unknown";
    expect(f.routes.records[0]).toMatchObject({ reason, reference });
    expect(f.referenceComparisonCoverage).toBe(reference === "unknown" ? 0 : 1);
  });

  it.each(["cloudflare", "customer"] as const)("keeps a known %s endpoint witness positive when the other endpoint is unknown", role => {
    const s = single();
    if (role === "cloudflare") s.tunnels.records[0]!.customerEndpointAlias = null;
    else s.tunnels.records[0]!.cloudflareEndpointAlias = null;
    const e = scored(s);
    expect(e.findings.routes.records[0]).toMatchObject({ matchingTunnels: [{ tunnelIndex: 0, matchingEndpoints: [role] }], unresolvedTunnelIndexes: [], reference: "present" });
    expect(e.findings.summary).toMatchObject({ matchingPairs: 1, unresolvedPairs: 0, nonMatchingPairs: 0 });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_route_tunnel_references" });
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
  });

  it("retains every matching tunnel and both endpoint labels without choosing a best route", () => {
    const s = single(); s.tunnels.records.push({ alias: "tunnel_b", kind: "gre", cloudflareEndpointAlias: "alpha", customerEndpointAlias: "different", healthCheckEnabled: true });
    const f = scored(s).findings;
    expect(f.routes.records[0]!.matchingTunnels).toEqual([
      { tunnelIndex: 0, matchingEndpoints: ["cloudflare", "customer"] }, { tunnelIndex: 1, matchingEndpoints: ["cloudflare"] },
    ]);
    expect(f.tunnels.records.map(r => r.matchingRouteIndexes)).toEqual([[0], [0]]);
    expect(f.summary).toMatchObject({ matchingPairs: 2, presentReferences: 1, referencedTunnels: 2 });
  });

  it("requires two known unequal endpoints for a negative pair", () => {
    const s = single(); s.routes.records[0]!.nextHopAlias = "missing";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.summary).toMatchObject({ nonMatchingPairs: 1, unresolvedPairs: 0, notObservedReferences: 1 });
    s.tunnels.records[0]!.customerEndpointAlias = null;
    const f = unscored(s).findings;
    expect(f.routes.records[0]).toMatchObject({ unresolvedTunnelIndexes: [0], reference: "unknown", reason: "unresolved_endpoint_aliases" });
    expect(f.tunnels.records[0]!.unresolvedRouteIndexes).toEqual([0]);
    expect(f.summary).toMatchObject({ nonMatchingPairs: 0, unresolvedPairs: 1 });
  });

  it("distinguishes empty complete, empty partial, unavailable inventory and an unknown nexthop", () => {
    const s = single(); s.tunnels.records = [];
    expect(scored(s).findings).toMatchObject({ presentReferenceSharePercent: 0, referenceComparisonCoverage: 1,
      summary: { matchingPairs: 0, nonMatchingPairs: 0, notObservedReferences: 1 } });
    s.tunnels.state = "partial";
    expect(unscored(s).findings.routes.records[0]!.reason).toBe("tunnels_partial");
    s.tunnels = unavailable();
    expect(unscored(s).findings.routes.records[0]!.reason).toBe("tunnels_unavailable");
    s.tunnels = { state: "complete", accountAlias: "acct", observedAt: 1, records: [] }; s.routes.records[0]!.nextHopAlias = null;
    expect(unscored(s).findings.routes.records[0]!.reason).toBe("next_hop_unknown");
  });

  it("retains raw endpoint witnesses and reverse links when tunnel scope blocks comparison", () => {
    const s = single(); s.tunnels.accountAlias = "wrong_account";
    const f = unscored(s).findings;
    expect(f.routes.records[0]).toMatchObject({ reference: "unknown", reason: "tunnel_scope_mismatch",
      matchingTunnels: [{ tunnelIndex: 0, matchingEndpoints: ["cloudflare", "customer"] }] });
    expect(f.tunnels.records[0]!.matchingRouteIndexes).toEqual([0]);
    expect(f.summary).toMatchObject({ matchingPairs: 1, presentReferences: 0, unresolvedReferences: 1 });
  });

  it("uses exact case-sensitive aliases without prefix, address or route interpretation", () => {
    const s = single(); s.routes.records[0]!.nextHopAlias = "ALPHA";
    expect(scored(s).decision.score).toBe(0);
    s.routes.records[0]!.nextHopAlias = "alp";
    expect(scored(s).decision.score).toBe(0);
    s.routes.records[0]!.nextHopAlias = "tunnel_a";
    expect(scored(s).decision.score).toBe(0);
  });

  it("preserves disabled health checks, other kinds and known zero priority/weight as independent observations", () => {
    const s = single(); s.tunnels.records[0]!.kind = "other";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_route_tunnel_references" });
    expect(e.findings.summary).toMatchObject({ healthChecksDisabled: 1, healthChecksEnabled: 0, unknownHealthChecks: 0,
      otherKindTunnels: 1, routesWithKnownPriority: 1, routesWithKnownWeight: 1 });
    expect(e.findings.routes.records[0]).toMatchObject({ priority: 0, weight: 0, reference: "present" });
    expect(e.degraded).toEqual([]);
  });

  it("keeps unknown independent configuration distinct from false or zero without changing reference presence", () => {
    const s = single(); s.tunnels.records[0]!.kind = "unknown"; s.tunnels.records[0]!.healthCheckEnabled = null;
    s.routes.records[0]!.prefixAlias = null; s.routes.records[0]!.priority = null; s.routes.records[0]!.weight = null;
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_route_tunnel_references" });
    expect(e.findings.summary).toMatchObject({ unknownHealthChecks: 1, unknownKindTunnels: 1, routesWithKnownPriority: 0, routesWithKnownWeight: 0 });
    expect(e.join.sources.map(r => r.status)).toEqual(["degraded", "degraded"]);
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
  });

  it("retains signed source timestamps and unknown timing without applying a freshness heuristic", () => {
    const s = single(); const complete = scored(s);
    expect(complete.findings.tunnels.captureOffsetSeconds).toBe(-10);
    expect(complete.findings.dataQuality).toBe("complete");
    s.routes.observedAt = null;
    const partial = scored(s);
    expect(partial.findings.routes.captureOffsetSeconds).toBeNull();
    expect(partial.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_route_tunnel_references" });
    s.capturedAt = 1; s.tunnels.observedAt = 4_102_444_800;
    expect(scored(s).findings.tunnels.captureOffsetSeconds).toBe(-4_102_444_799);
  });

  it("retains a partially selected route collection while comparing every supplied row", () => {
    const s = single(); s.routes.state = "partial";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_route_tunnel_references" });
    expect(e.findings.routes.records[0]!.reference).toBe("present");
  });

  it("distinguishes empty comparison coverage from nonempty unresolved records and fully unavailable evidence", () => {
    const empty = single(); empty.routes.records = [];
    expect(unscored(empty).findings).toMatchObject({ referenceComparisonCoverage: null, dataQuality: "complete", unreferencedTunnelIndexes: [0] });
    const unknown = single(); unknown.routes.records[0]!.nextHopAlias = null;
    expect(unscored(unknown).findings).toMatchObject({ referenceComparisonCoverage: 0, dataQuality: "partial" });
    const all = single(); all.routes = unavailable(); all.tunnels = unavailable();
    expect(unscored(all).findings).toMatchObject({ referenceComparisonCoverage: null, dataQuality: "unavailable",
      summary: { routes: 0, tunnels: 0, matchingPairs: 0, unresolvedPairs: 0, nonMatchingPairs: 0 } });
  });

  it("keeps unreferenced tunnels distinct from tunnels with no unresolved dependencies", () => {
    const f = scored().findings;
    expect(f.unreferencedTunnelIndexes).toEqual([2]);
    expect(f.tunnels.records[2]!.unresolvedRouteIndexes).toEqual([0, 1, 2, 3]);
    expect(f.summary.unreferencedTunnels).toBe(1);
  });

  it("uses the unrounded route-comparison coverage without counting matching pairs as scored routes", () => {
    const s = single(); s.routes.records.push({ ...s.routes.records[0]!, alias: "route_b", nextHopAlias: null });
    s.routes.records.push({ ...s.routes.records[0]!, alias: "route_c", nextHopAlias: null });
    expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1 / 3 });
  });

  it("preserves canonical arrays under input permutations and harmless object-key reordering", () => {
    const s = base(); s.routes.records.reverse(); s.tunnels.records.reverse(); const before = structuredClone(s);
    expect(scored(s).findings).toEqual(expected()); expect(s).toEqual(before);
    const reordered = JSON.parse(JSON.stringify(expected()), (_key, value: unknown) => {
      if (value && typeof value === "object" && !Array.isArray(value)) return Object.fromEntries(Object.entries(value).reverse());
      return value;
    });
    expect(RouteTunnelReferenceFindings.parse(reordered)).toEqual(expected());
  });

  it("rejects duplicate observation keys while retaining repeated endpoint/nexthop aliases", () => {
    for (const key of ["tunnels", "routes"] as const) {
      const s = base(); s[key].records.push(structuredClone(s[key].records[0]!) as never);
      expect(RouteTunnelReferenceInput.safeParse(s).success).toBe(false);
    }
    const s = single(); s.routes.records.push({ ...s.routes.records[0]!, alias: "route_b" });
    expect(scored(s).findings.tunnels.records[0]!.matchingRouteIndexes).toEqual([0, 1]);
  });

  it("rejects impossible unavailable identity, timestamp and nonempty collection claims", () => {
    for (const key of ["routes", "tunnels"] as const) {
      const rows = base(); rows[key].state = "unavailable";
      const identity = base(); identity[key] = { ...unavailable(), accountAlias: "acct" };
      const time = base(); time[key] = { ...unavailable(), observedAt: 1 };
      for (const s of [rows, identity, time]) expect(RouteTunnelReferenceInput.safeParse(s).success).toBe(false);
    }
  });

  it("rejects bounds, non-alias addresses, unknown fields, numeric coercion and malformed time", () => {
    const invalid: unknown[] = [];
    for (const key of ["routes", "tunnels"] as const) {
      const s = base(); s[key].records = Array.from({ length: 9 }, (_, i) => ({ ...s[key].records[0]!, alias: `row_${i}` })) as never; invalid.push(s);
    }
    const alias = single(); alias.tunnels.records[0]!.cloudflareEndpointAlias = "x".repeat(49); invalid.push(alias);
    const address = single(); address.routes.records[0]!.nextHopAlias = "192.0.2.1"; invalid.push(address);
    for (const value of [-1, 1.1, 1_000_000_001, NaN, Infinity]) { const s = single(); s.routes.records[0]!.priority = value; invalid.push(s); }
    for (const value of [0, 1.1, 4_102_444_801]) { const s = single(); s.capturedAt = value; invalid.push(s); }
    invalid.push({ ...single(), capturedAt: "1000" }, { ...single(), credential: "unsupported_secret" });
    const nested = single(); Object.assign(nested.routes.records[0]!, { command: "unsupported" }); invalid.push(nested);
    for (const s of invalid) expect(RouteTunnelReferenceInput.safeParse(s).success).toBe(false);
  });

  it("rejects altered witnesses, endpoint role order, reciprocal indexes, negative counts and classification", () => {
    const mutations: Array<(f: Findings) => void> = [
      f => { f.routes.scopeIdentity = "unknown"; }, f => { f.tunnels.captureOffsetSeconds = 10; },
      f => { f.routes.records.reverse(); }, f => { f.tunnels.records.reverse(); },
      f => { f.routes.records[0]!.matchingTunnels[0]!.matchingEndpoints.reverse(); },
      f => { f.routes.records[0]!.matchingTunnels[0]!.matchingEndpoints = ["cloudflare"]; },
      f => { f.routes.records[0]!.matchingTunnels[0]!.tunnelIndex = 1; },
      f => { f.routes.records[0]!.matchingTunnels.push(structuredClone(f.routes.records[0]!.matchingTunnels[0]!)); },
      f => { f.routes.records[0]!.unresolvedTunnelIndexes = [0, 2]; },
      f => { f.routes.records[3]!.unresolvedTunnelIndexes.reverse(); },
      f => { f.routes.records[2]!.reference = "not_observed"; }, f => { f.routes.records[2]!.reason = "tunnels_partial"; },
      f => { f.tunnels.records[0]!.matchingRouteIndexes = []; }, f => { f.tunnels.records[2]!.unresolvedRouteIndexes.pop(); },
      f => { f.unreferencedTunnelIndexes = []; }, f => { f.summary.nonMatchingPairs = 3; },
      f => { f.summary.matchingPairs = 1; }, f => { f.summary.unresolvedPairs = 5; },
      f => { f.summary.healthChecksDisabled = 0; }, f => { f.summary.routesWithKnownPriority = 4; },
      f => { f.presentReferenceSharePercent = 50; }, f => { f.referenceComparisonCoverage = 1; },
      f => { f.dataQuality = "complete"; }, f => { f.tunnels.records[0]!.customerEndpointAlias = "changed"; },
      f => { f.routes.records[0]!.priority = null; }, f => { f.routes.records.pop(); },
    ];
    for (const change of mutations) { const f = expected(); change(f); expect(RouteTunnelReferenceFindings.safeParse(f).success).toBe(false); }
    expect(RouteTunnelReferenceFindings.safeParse({ ...expected(), effectivePath: "invented" }).success).toBe(false);
  });

  it("bounds every dense endpoint witness and complete degraded, sparse, mixed and unscored observation", () => {
    const id = (p: string, i: number) => `${p}_${i}`.padEnd(48, "x");
    const acct = id("account", 0), endpoint = id("endpoint", 0);
    const dense: Input = {
      scopeAlias: id("scope", 0), accountAlias: acct, capturedAt: 4_102_444_800, basis: "supplied_route_tunnel_references",
      tunnels: { state: "complete", accountAlias: acct, observedAt: 1, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("tunnel", i), kind: i % 2 ? "gre" : "ipsec", cloudflareEndpointAlias: endpoint, customerEndpointAlias: endpoint, healthCheckEnabled: false,
      })) },
      routes: { state: "complete", accountAlias: acct, observedAt: 1, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("route", i), prefixAlias: id("prefix", i), nextHopAlias: endpoint, priority: 1_000_000_000, weight: 0,
      })) },
    };
    const d = scored(dense);
    expect(d.findings.summary).toMatchObject({ tunnels: 8, routes: 8, matchingPairs: 64, unresolvedPairs: 0, nonMatchingPairs: 0, presentReferences: 8, healthChecksDisabled: 8 });
    expect(d.findings.routes.records.map(r => r.matchingTunnels.length)).toEqual([8, 8, 8, 8, 8, 8, 8, 8]);
    expect(d.findings.tunnels.records.map(r => r.matchingRouteIndexes)).toEqual(Array.from({ length: 8 }, () => [0, 1, 2, 3, 4, 5, 6, 7]));
    expect(d.findings.routes.records.every(r => r.matchingTunnels.every(t => t.matchingEndpoints.join(",") === "cloudflare,customer"))).toBe(true);
    const degraded = structuredClone(dense); degraded.tunnels.state = "partial"; degraded.routes.state = "partial";
    const dg = scored(degraded);
    const sparse = structuredClone(dense); for (const t of sparse.tunnels.records) { t.cloudflareEndpointAlias = id("different_cf", 0); t.customerEndpointAlias = id("different_customer", 0); }
    const sp = scored(sparse); expect(sp.findings.summary).toMatchObject({ nonMatchingPairs: 64, notObservedReferences: 8 });
    const mixed = structuredClone(dense); mixed.tunnels.records[7]!.cloudflareEndpointAlias = id("different", 0); mixed.tunnels.records[7]!.customerEndpointAlias = null;
    for (const r of mixed.routes.records.slice(4)) r.nextHopAlias = id("missing", 0);
    const mx = scored(mixed);
    expect(mx.findings).toMatchObject({ referenceComparisonCoverage: 0.5, summary: { presentReferences: 4, unresolvedReferences: 4, matchingPairs: 28, unresolvedPairs: 8, nonMatchingPairs: 28 } });
    const unknown = structuredClone(dense); unknown.routes.accountAlias = id("wrong_account", 0);
    const u = unscored(unknown); expect(u.findings.summary).toMatchObject({ matchingPairs: 64, unresolvedReferences: 8 });
    const outer = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: u.findings };
    const measurement = { tool: TOOL, tunnels: 8, routes: 8, pairDomain: 64, endpointRoles: 2, aliasLength: 48,
      inputBytes: bytes(dense), denseBytes: bytes(d), degradedDenseBytes: bytes(dg), sparseBytes: bytes(sp), mixedBytes: bytes(mx), unscoredBytes: bytes(outer),
      providerCalls: 0, providerCallBasis: "source_review_only" };
    for (const key of ["denseBytes", "degradedDenseBytes", "sparseBytes", "mixedBytes", "unscoredBytes"] as const) expect(measurement[key]).toBeLessThanOrEqual(20_000);
    console.log("HUGR_ROUTE_TUNNEL_REFERENCE_BOUND", JSON.stringify(measurement));
  });
});
