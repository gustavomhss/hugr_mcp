// Literal supplied route/tunnel endpoint references. No path or health inference.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_route_tunnel_reference_snapshot";
const nullableAlias = observationId.nullable();
const tunnelRow = z.strictObject({
  alias: observationId, kind: z.enum(["gre", "ipsec", "other", "unknown"]),
  cloudflareEndpointAlias: nullableAlias, customerEndpointAlias: nullableAlias, healthCheckEnabled: z.boolean().nullable(),
});
const metric = z.number().int().min(0).max(1_000_000_000).nullable();
const routeRow = z.strictObject({ alias: observationId, prefixAlias: nullableAlias, nextHopAlias: nullableAlias, priority: metric, weight: metric });
const sourceMeta = { state: sourceState, accountAlias: nullableAlias, observedAt: epochSeconds.nullable() };
const context = { scopeAlias: observationId, accountAlias: observationId, capturedAt: epochSeconds, basis: z.literal("supplied_route_tunnel_references") };
export const RouteTunnelReferenceInput = z.strictObject({
  ...context,
  tunnels: z.strictObject({ ...sourceMeta, records: z.array(tunnelRow).max(8) }),
  routes: z.strictObject({ ...sourceMeta, records: z.array(routeRow).max(8) }),
}).superRefine((s, ctx) => {
  for (const key of ["tunnels", "routes"] as const) {
    const source = s[key];
    if (source.state === "unavailable" && (source.accountAlias !== null || source.observedAt !== null || source.records.length)) {
      ctx.addIssue({ code: "custom", path: [key], message: "Unavailable source cannot assert account identity, timestamp or records" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Record aliases must be unique within their collection" });
    }
  }
});
type Input = z.infer<typeof RouteTunnelReferenceInput>;
const scopeIdentity = z.enum(["matched", "mismatch", "unknown"]);
const index = z.number().int().min(0).max(7);
const count = z.number().int().min(0).max(8);
const pairCount = z.number().int().min(0).max(64);
const derivedMeta = { scopeIdentity, captureOffsetSeconds: z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable() };
const endpoint = z.enum(["cloudflare", "customer"]);
const matchingTunnel = z.strictObject({ tunnelIndex: index, matchingEndpoints: z.array(endpoint).min(1).max(2) });
const reasonSchema = z.enum([
  "route_scope_mismatch", "route_scope_unknown", "tunnels_unavailable", "tunnel_scope_mismatch", "tunnel_scope_unknown",
  "next_hop_unknown", "matching_endpoint_alias", "unresolved_endpoint_aliases", "tunnels_partial", "complete_tunnels_no_match",
]);
const referenceSchema = z.enum(["present", "not_observed", "unknown"]);
const tunnelFinding = tunnelRow.extend({ matchingRouteIndexes: z.array(index).max(8), unresolvedRouteIndexes: z.array(index).max(8) });
const routeFinding = routeRow.extend({
  matchingTunnels: z.array(matchingTunnel).max(8), unresolvedTunnelIndexes: z.array(index).max(8), reference: referenceSchema, reason: reasonSchema,
});
const findingsShape = z.strictObject({
  ...context,
  tunnels: z.strictObject({ ...sourceMeta, records: z.array(tunnelFinding).max(8), ...derivedMeta }),
  routes: z.strictObject({ ...sourceMeta, records: z.array(routeFinding).max(8), ...derivedMeta }),
  unreferencedTunnelIndexes: z.array(index).max(8),
  summary: z.strictObject({
    tunnels: count, routes: count, presentReferences: count, notObservedReferences: count, unresolvedReferences: count,
    matchingPairs: pairCount, unresolvedPairs: pairCount, nonMatchingPairs: pairCount,
    referencedTunnels: count, unreferencedTunnels: count, healthChecksEnabled: count, healthChecksDisabled: count, unknownHealthChecks: count,
    greTunnels: count, ipsecTunnels: count, otherKindTunnels: count, unknownKindTunnels: count,
    routesWithKnownPriority: count, routesWithKnownWeight: count,
  }),
  presentReferenceSharePercent: z.number().min(0).max(100).nullable(),
  referenceComparisonCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;
function scope(account: string | null, focal: string): z.infer<typeof scopeIdentity> {
  return account === null ? "unknown" : account === focal ? "matched" : "mismatch";
}
function sourceGap(s: Input, key: "tunnels" | "routes"): boolean {
  const source = s[key];
  if (source.state !== "complete" || scope(source.accountAlias, s.accountAlias) !== "matched" || source.observedAt === null) return true;
  return key === "tunnels"
    ? s.tunnels.records.some(r => r.kind === "unknown" || r.cloudflareEndpointAlias === null || r.customerEndpointAlias === null || r.healthCheckEnabled === null)
    : s.routes.records.some(r => r.prefixAlias === null || r.nextHopAlias === null || r.priority === null || r.weight === null);
}
function classify(s: Input, r: Input["routes"]["records"][number], matches: number, unknowns: number): {
  reference: z.infer<typeof referenceSchema>; reason: z.infer<typeof reasonSchema>;
} {
  const reason: z.infer<typeof reasonSchema> = scope(s.routes.accountAlias, s.accountAlias) === "mismatch" ? "route_scope_mismatch"
    : scope(s.routes.accountAlias, s.accountAlias) === "unknown" ? "route_scope_unknown"
    : s.tunnels.state === "unavailable" ? "tunnels_unavailable"
    : scope(s.tunnels.accountAlias, s.accountAlias) === "mismatch" ? "tunnel_scope_mismatch"
    : scope(s.tunnels.accountAlias, s.accountAlias) === "unknown" ? "tunnel_scope_unknown"
    : r.nextHopAlias === null ? "next_hop_unknown"
    : matches > 0 ? "matching_endpoint_alias"
    : unknowns > 0 ? "unresolved_endpoint_aliases"
    : s.tunnels.state === "partial" ? "tunnels_partial" : "complete_tunnels_no_match";
  return { reference: reason === "matching_endpoint_alias" ? "present" : reason === "complete_tunnels_no_match" ? "not_observed" : "unknown", reason };
}
function derive(s: Input): Findings {
  const tunnels: z.infer<typeof tunnelFinding>[] = [...s.tunnels.records].sort((a, b) => compare(a.alias, b.alias))
    .map(r => ({ ...r, matchingRouteIndexes: [], unresolvedRouteIndexes: [] }));
  const routes: z.infer<typeof routeFinding>[] = [...s.routes.records].sort((a, b) => compare(a.alias, b.alias)).map((r, routeIndex) => {
    const matchingTunnels: z.infer<typeof matchingTunnel>[] = [];
    const unresolvedTunnelIndexes: number[] = [];
    tunnels.forEach((t, tunnelIndex) => {
      const matchingEndpoints: z.infer<typeof endpoint>[] = [];
      if (r.nextHopAlias !== null && t.cloudflareEndpointAlias !== null && r.nextHopAlias === t.cloudflareEndpointAlias) matchingEndpoints.push("cloudflare");
      if (r.nextHopAlias !== null && t.customerEndpointAlias !== null && r.nextHopAlias === t.customerEndpointAlias) matchingEndpoints.push("customer");
      if (matchingEndpoints.length) {
        matchingTunnels.push({ tunnelIndex, matchingEndpoints });
        t.matchingRouteIndexes.push(routeIndex);
      } else if (r.nextHopAlias === null || t.cloudflareEndpointAlias === null || t.customerEndpointAlias === null) {
        unresolvedTunnelIndexes.push(tunnelIndex);
        t.unresolvedRouteIndexes.push(routeIndex);
      }
    });
    return { ...r, matchingTunnels, unresolvedTunnelIndexes, ...classify(s, r, matchingTunnels.length, unresolvedTunnelIndexes.length) };
  });
  const presentReferences = routes.filter(r => r.reference === "present").length;
  const notObservedReferences = routes.filter(r => r.reference === "not_observed").length;
  const unresolvedReferences = routes.filter(r => r.reference === "unknown").length;
  const matchingPairs = routes.reduce((n, r) => n + r.matchingTunnels.length, 0);
  const unresolvedPairs = routes.reduce((n, r) => n + r.unresolvedTunnelIndexes.length, 0);
  const determinate = presentReferences + notObservedReferences;
  const unreferencedTunnelIndexes = tunnels.flatMap((t, i) => t.matchingRouteIndexes.length ? [] : [i]);
  return {
    scopeAlias: s.scopeAlias, accountAlias: s.accountAlias, capturedAt: s.capturedAt, basis: s.basis,
    tunnels: { ...s.tunnels, records: tunnels, scopeIdentity: scope(s.tunnels.accountAlias, s.accountAlias),
      captureOffsetSeconds: s.tunnels.observedAt === null ? null : s.capturedAt - s.tunnels.observedAt },
    routes: { ...s.routes, records: routes, scopeIdentity: scope(s.routes.accountAlias, s.accountAlias),
      captureOffsetSeconds: s.routes.observedAt === null ? null : s.capturedAt - s.routes.observedAt },
    unreferencedTunnelIndexes,
    summary: {
      tunnels: tunnels.length, routes: routes.length, presentReferences, notObservedReferences, unresolvedReferences,
      matchingPairs, unresolvedPairs, nonMatchingPairs: routes.length * tunnels.length - matchingPairs - unresolvedPairs,
      referencedTunnels: tunnels.length - unreferencedTunnelIndexes.length, unreferencedTunnels: unreferencedTunnelIndexes.length,
      healthChecksEnabled: tunnels.filter(t => t.healthCheckEnabled === true).length,
      healthChecksDisabled: tunnels.filter(t => t.healthCheckEnabled === false).length,
      unknownHealthChecks: tunnels.filter(t => t.healthCheckEnabled === null).length,
      greTunnels: tunnels.filter(t => t.kind === "gre").length, ipsecTunnels: tunnels.filter(t => t.kind === "ipsec").length,
      otherKindTunnels: tunnels.filter(t => t.kind === "other").length, unknownKindTunnels: tunnels.filter(t => t.kind === "unknown").length,
      routesWithKnownPriority: routes.filter(r => r.priority !== null).length, routesWithKnownWeight: routes.filter(r => r.weight !== null).length,
    },
    presentReferenceSharePercent: determinate ? pct(presentReferences, determinate) : null,
    referenceComparisonCoverage: routes.length ? determinate / routes.length : null,
    dataQuality: s.tunnels.state === "unavailable" && s.routes.state === "unavailable" ? "unavailable"
      : sourceGap(s, "tunnels") || sourceGap(s, "routes") || unresolvedReferences > 0 || unresolvedPairs > 0 ? "partial" : "complete",
  };
}
export const RouteTunnelReferenceFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = RouteTunnelReferenceInput.safeParse({
    scopeAlias: f.scopeAlias, accountAlias: f.accountAlias, capturedAt: f.capturedAt, basis: f.basis,
    tunnels: { state: f.tunnels.state, accountAlias: f.tunnels.accountAlias, observedAt: f.tunnels.observedAt,
      records: f.tunnels.records.map(({ alias, kind, cloudflareEndpointAlias, customerEndpointAlias, healthCheckEnabled }) => ({ alias, kind, cloudflareEndpointAlias, customerEndpointAlias, healthCheckEnabled })) },
    routes: { state: f.routes.state, accountAlias: f.routes.accountAlias, observedAt: f.routes.observedAt,
      records: f.routes.records.map(({ alias, prefixAlias, nextHopAlias, priority, weight }) => ({ alias, prefixAlias, nextHopAlias, priority, weight })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations, all endpoint witnesses and reciprocal indexes, scoped classifications, offsets, counts and quality" });
  }
});
export function assessRouteTunnelReference(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = RouteTunnelReferenceInput.parse(raw);
  const findings = RouteTunnelReferenceFindings.parse(derive(s));
  if (findings.presentReferenceSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.referenceComparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  const determinate = findings.summary.presentReferences + findings.summary.notObservedReferences;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, account: s.accountAlias, captured_at: s.capturedAt, source: "supplied route and tunnel endpoint aliases" },
    decision: {
      verdict: partial ? "partial_route_tunnel_references" : "observed_route_tunnel_references",
      headline: `${findings.summary.presentReferences} / ${determinate} determinate supplied routes reference at least one observed tunnel endpoint alias.`,
      score: findings.presentReferenceSharePercent,
      score_semantics: "Present / determinate supplied route references (%). Describes literal alias presence, not an effective path, unique route, tunnel health, reachability, failover or forwarding correctness.",
      confidence, counts: findings.summary,
      rationale: [
        "Both collection account identities must match. Any exact endpoint witness establishes supplied reference presence, including multiple tunnels or both endpoint labels.",
        "No-match requires complete supplied tunnels with no positive or unresolved pair. A known positive survives an unknown other endpoint and partial selection.",
        "Confidence is determinate / supplied routes, not calibrated operational certainty. Health-check flags, kind, prefix, priority, weight and source times remain independent observations.",
      ],
    },
    sources: [
      { source: "supplied_network_tunnels", status: sourceGap(s, "tunnels") ? "degraded" : "ok", records: s.tunnels.records.length },
      { source: "supplied_static_routes", status: sourceGap(s, "routes") ? "degraded" : "ok", records: s.routes.records.length },
    ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Incomplete selections, unknown configuration or unresolved scoped references remain visible.",
      impact: "Only determinate supplied route references enter the share; missing observations do not diagnose a route failure.", confidence_penalty: 1 - confidence }] : [],
    affected: [], impact: "Supplied route/tunnel reference observations only. No effective path, actual tunnel failure, traffic loss, blackhole, protection efficacy or operational impact is established.",
    skillPath: "packages/cloudflare/src/tools/tl_emergency_network_triage/MIGRATION.md",
    rules: [
      "Supply at most eight route and eight tunnel observations. Completeness is caller-declared for the supplied selection, not independently verified account coverage.",
      "References compare exact aliases with both supplied endpoint roles. Multiple matches and all reciprocal witnesses remain; the analyzer never selects a unique or best route.",
      "Configured health-check false is a known setting, not tunnel failure. Priority and weight, including zero, do not establish effective forwarding. Future timestamps retain signed offsets.",
      "Use consistent non-sensitive aliases. Syntax cannot establish anonymization, authorization or provenance. No API calls, credentials, file access, network probes, persistence or mutations occur.",
    ], findings,
  }, now);
}
