// Pure comparison of supplied route intent and configuration observations.
// No route probes, credential loading, authentication inference or provider access.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "vercel_route_configuration_comparison_snapshot";
const routeKind = z.enum(["redirect", "rewrite", "header", "other"]);
const method = z.enum(["CONNECT", "DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT", "TRACE"]);
const methodSet = z.array(method).max(9);
const expectedType = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("specified"), value: routeKind }),
  z.strictObject({ state: z.literal("not_requested") }),
]);
const expectedDestination = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("alias"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("not_requested") }),
]);
const expectedMethods = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("specified"), values: methodSet }),
  z.strictObject({ state: z.literal("not_requested") }),
]);
const observedDestination = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("alias"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const observedMethods = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), values: methodSet }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const headerName = z.string().min(1).max(48).regex(/^[a-z][a-z0-9-]*$/);
const expectedRoute = z.strictObject({
  projectAlias: observationId, routeAlias: observationId,
  type: expectedType, destination: expectedDestination, methods: expectedMethods,
});
const routeLookup = z.strictObject({
  requestedProjectAlias: observationId, requestedRouteAlias: observationId,
  outcome: z.enum(["found", "confirmed_absent", "unknown"]),
  returnedProjectAlias: observationId.nullable(), returnedRouteAlias: observationId.nullable(),
  type: z.enum(["redirect", "rewrite", "header", "other", "unknown"]),
  destination: observedDestination, methods: observedMethods,
  headers: z.strictObject({ state: sourceState, names: z.array(headerName).max(4) }),
});
const context = {
  scopeAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_route_configuration_expectations"),
};
// JSON tuple encoding is injective for these string pairs. Delimiters that are
// allowed inside an alias must never merge distinct project/route namespaces.
const key = (project: string, route: string) => JSON.stringify([project, route]);

export const RouteConfigurationComparisonInput = z.strictObject({
  ...context,
  expectations: z.strictObject({ state: sourceState, records: z.array(expectedRoute).max(8) }),
  lookups: z.strictObject({ state: sourceState, records: z.array(routeLookup).max(8) }),
}).superRefine((s, ctx) => {
  for (const [name, state, keys] of [
    ["expectations", s.expectations.state, s.expectations.records.map(r => key(r.projectAlias, r.routeAlias))],
    ["lookups", s.lookups.state, s.lookups.records.map(r => key(r.requestedProjectAlias, r.requestedRouteAlias))],
  ] as const) {
    if (state === "unavailable" && keys.length) {
      ctx.addIssue({ code: "custom", path: [name], message: "Unavailable source cannot contain records" });
    }
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: [name, "records"], message: "Duplicate project and route pair" });
    }
  }
  s.expectations.records.forEach((r, i) => {
    if (r.type.state === "not_requested" && r.destination.state === "not_requested" && r.methods.state === "not_requested") {
      ctx.addIssue({ code: "custom", path: ["expectations", "records", i], message: "At least one configuration criterion must be requested" });
    }
    if (r.methods.state === "specified" && new Set(r.methods.values).size !== r.methods.values.length) {
      ctx.addIssue({ code: "custom", path: ["expectations", "records", i, "methods"], message: "Duplicate expected method" });
    }
  });
  s.lookups.records.forEach((r, i) => {
    if (r.outcome === "found" ? r.returnedRouteAlias === null
      : r.returnedProjectAlias !== null || r.returnedRouteAlias !== null || r.type !== "unknown"
        || r.destination.state !== "unknown" || r.methods.state !== "unknown"
        || r.headers.state !== "unavailable" || r.headers.names.length > 0) {
      ctx.addIssue({ code: "custom", path: ["lookups", "records", i], message: "Lookup outcome and returned configuration disagree" });
    }
    if (r.methods.state === "known" && new Set(r.methods.values).size !== r.methods.values.length) {
      ctx.addIssue({ code: "custom", path: ["lookups", "records", i, "methods"], message: "Duplicate observed method" });
    }
    if (r.headers.state === "unavailable" && r.headers.names.length > 0) {
      ctx.addIssue({ code: "custom", path: ["lookups", "records", i, "headers"], message: "Unavailable headers must have no supplied names" });
    }
    if (new Set(r.headers.names).size !== r.headers.names.length) {
      ctx.addIssue({ code: "custom", path: ["lookups", "records", i, "headers"], message: "Duplicate header name" });
    }
  });
});
type Input = z.infer<typeof RouteConfigurationComparisonInput>;
type Expectation = z.infer<typeof expectedRoute>;
type Lookup = z.infer<typeof routeLookup>;
const index = z.number().int().min(0).max(7);
const count = z.number().int().min(0).max(8);
const comparison = z.enum(["match", "mismatch", "unknown", "not_requested"]);
const resolution = z.enum([
  "matched", "route_identity_mismatch", "project_identity_unknown", "project_identity_mismatch",
  "confirmed_absent", "lookup_unknown", "not_supplied", "source_unavailable",
]);
const expectedFinding = expectedRoute.extend({
  lookupIndex: index.nullable(), lookupResolution: resolution,
  typeComparison: comparison, destinationComparison: comparison, methodsComparison: comparison,
  missingMethods: methodSet.nullable(), unexpectedMethods: methodSet.nullable(),
  configurationState: z.enum(["matches", "differs", "confirmed_absent", "unknown"]),
});
const lookupFinding = routeLookup.extend({
  expectationIndex: index.nullable(),
  routeIdentity: z.enum(["matched", "mismatch", "not_applicable"]),
  projectIdentity: z.enum(["matched", "mismatch", "unknown", "not_applicable"]),
});
const findingsShape = z.strictObject({
  ...context,
  expectations: z.strictObject({ state: sourceState, records: z.array(expectedFinding).max(8) }),
  lookups: z.strictObject({ state: sourceState, records: z.array(lookupFinding).max(8) }),
  summary: z.strictObject({
    expectedRoutes: count, matchedRoutes: count, differentRoutes: count, absentRoutes: count,
    unknownRoutes: count, determinateRoutes: count, suppliedLookups: count, usedLookups: count, unusedLookups: count,
  }),
  deviationSharePercent: z.number().min(0).max(100).nullable(),
  comparisonCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: z.enum(["complete", "partial", "unavailable"]),
});
type Findings = z.infer<typeof findingsShape>;
type ExpectedFinding = z.infer<typeof expectedFinding>;
type LookupFinding = z.infer<typeof lookupFinding>;
type Comparison = z.infer<typeof comparison>;

function identities(r: Lookup): Pick<LookupFinding, "routeIdentity" | "projectIdentity"> {
  if (r.outcome !== "found") return { routeIdentity: "not_applicable", projectIdentity: "not_applicable" };
  return {
    routeIdentity: r.returnedRouteAlias === r.requestedRouteAlias ? "matched" : "mismatch",
    projectIdentity: r.returnedProjectAlias === null ? "unknown"
      : r.returnedProjectAlias === r.requestedProjectAlias ? "matched" : "mismatch",
  };
}

function resolve(r: LookupFinding | null, state: Input["lookups"]["state"]): ExpectedFinding["lookupResolution"] {
  if (!r) return state === "unavailable" ? "source_unavailable" : "not_supplied";
  if (r.outcome === "confirmed_absent") return "confirmed_absent";
  if (r.outcome === "unknown") return "lookup_unknown";
  if (r.routeIdentity === "mismatch") return "route_identity_mismatch";
  if (r.projectIdentity === "unknown") return "project_identity_unknown";
  return r.projectIdentity === "mismatch" ? "project_identity_mismatch" : "matched";
}

function derive(s: Input): Findings {
  const expectations: Expectation[] = s.expectations.records.map((r): Expectation => ({
    ...r, methods: r.methods.state === "specified" ? { state: "specified", values: [...r.methods.values].sort(compare) } : { state: "not_requested" },
  })).sort((a, b) => compare(a.projectAlias, b.projectAlias) || compare(a.routeAlias, b.routeAlias));
  const expectedIndexes = new Map(expectations.map((r, i) => [key(r.projectAlias, r.routeAlias), i]));
  const lookups: LookupFinding[] = [...s.lookups.records]
    .sort((a, b) => compare(a.requestedProjectAlias, b.requestedProjectAlias) || compare(a.requestedRouteAlias, b.requestedRouteAlias))
    .map((r): LookupFinding => ({
      ...r,
      methods: r.methods.state === "known" ? { state: "known", values: [...r.methods.values].sort(compare) } : { state: "unknown" },
      headers: { state: r.headers.state, names: [...r.headers.names].sort(compare) },
      expectationIndex: expectedIndexes.get(key(r.requestedProjectAlias, r.requestedRouteAlias)) ?? null,
      ...identities(r),
    }));
  const lookupIndexes = new Map(lookups.map((r, i) => [key(r.requestedProjectAlias, r.requestedRouteAlias), i]));
  const rows: ExpectedFinding[] = expectations.map(r => {
    const lookupIndex = lookupIndexes.get(key(r.projectAlias, r.routeAlias)) ?? null;
    const lookup = lookupIndex === null ? null : lookups[lookupIndex]!;
    const lookupResolution = resolve(lookup, s.lookups.state);
    const matched = lookupResolution === "matched";
    const typeComparison: Comparison = r.type.state === "not_requested" ? "not_requested"
      : !matched || !lookup || lookup.type === "unknown" ? "unknown"
        : r.type.value === lookup.type ? "match" : "mismatch";
    let destinationComparison: Comparison = r.destination.state === "not_requested" ? "not_requested" : "unknown";
    if (matched && lookup && r.destination.state !== "not_requested" && lookup.destination.state !== "unknown") {
      destinationComparison = r.destination.state === "none" ? lookup.destination.state === "none" ? "match" : "mismatch"
        : lookup.destination.state === "alias" && r.destination.alias === lookup.destination.alias ? "match" : "mismatch";
    }
    let methodsComparison: Comparison = r.methods.state === "not_requested" ? "not_requested" : "unknown";
    let missingMethods: ExpectedFinding["missingMethods"] = null, unexpectedMethods: ExpectedFinding["unexpectedMethods"] = null;
    if (matched && lookup && r.methods.state === "specified" && lookup.methods.state === "known") {
      const expectedValues = r.methods.values, observedValues = lookup.methods.values;
      missingMethods = expectedValues.filter(value => !observedValues.includes(value));
      unexpectedMethods = observedValues.filter(value => !expectedValues.includes(value));
      methodsComparison = missingMethods.length || unexpectedMethods.length ? "mismatch" : "match";
    }
    const comparisons = [typeComparison, destinationComparison, methodsComparison];
    const configurationState: ExpectedFinding["configurationState"] = lookupResolution === "confirmed_absent" ? "confirmed_absent"
      : comparisons.includes("mismatch") ? "differs"
        : matched && comparisons.every(c => c === "match" || c === "not_requested") ? "matches" : "unknown";
    return {
      ...r, lookupIndex, lookupResolution, typeComparison, destinationComparison, methodsComparison,
      missingMethods, unexpectedMethods, configurationState,
    };
  });
  const matchedRoutes = rows.filter(r => r.configurationState === "matches").length;
  const differentRoutes = rows.filter(r => r.configurationState === "differs").length;
  const absentRoutes = rows.filter(r => r.configurationState === "confirmed_absent").length;
  const determinateRoutes = matchedRoutes + differentRoutes + absentRoutes;
  const usedLookups = lookups.filter(r => r.expectationIndex !== null).length;
  const dataQuality: Findings["dataQuality"] = s.expectations.state === "unavailable" && s.lookups.state === "unavailable" ? "unavailable"
    : s.expectations.state === "complete" && s.lookups.state === "complete" && rows.every(r => r.configurationState !== "unknown")
      && lookups.every(r => r.outcome === "confirmed_absent" || (r.outcome === "found"
        && r.routeIdentity === "matched" && r.projectIdentity === "matched"
        && r.type !== "unknown" && r.destination.state !== "unknown" && r.methods.state === "known" && r.headers.state === "complete"))
      ? "complete" : "partial";
  return {
    scopeAlias: s.scopeAlias, capturedAt: s.capturedAt, basis: s.basis,
    expectations: { state: s.expectations.state, records: rows },
    lookups: { state: s.lookups.state, records: lookups },
    summary: {
      expectedRoutes: rows.length, matchedRoutes, differentRoutes, absentRoutes,
      unknownRoutes: rows.length - determinateRoutes, determinateRoutes,
      suppliedLookups: lookups.length, usedLookups, unusedLookups: lookups.length - usedLookups,
    },
    deviationSharePercent: determinateRoutes ? pct(differentRoutes + absentRoutes, determinateRoutes) : null,
    comparisonCoverage: rows.length ? determinateRoutes / rows.length : null,
    dataQuality,
  };
}

export const RouteConfigurationComparisonFindings = findingsShape.superRefine((f, ctx) => {
  const input = RouteConfigurationComparisonInput.safeParse({
    scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis,
    expectations: { state: f.expectations.state, records: f.expectations.records.map(r => ({
      projectAlias: r.projectAlias, routeAlias: r.routeAlias, type: r.type, destination: r.destination, methods: r.methods,
    })) },
    lookups: { state: f.lookups.state, records: f.lookups.records.map(r => ({
      requestedProjectAlias: r.requestedProjectAlias, requestedRouteAlias: r.requestedRouteAlias,
      outcome: r.outcome, returnedProjectAlias: r.returnedProjectAlias, returnedRouteAlias: r.returnedRouteAlias,
      type: r.type, destination: r.destination, methods: r.methods, headers: r.headers,
    })) },
  });
  if (!input.success || JSON.stringify(f) !== JSON.stringify(derive(input.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must preserve every sorted observation and exact tuple joins, identities, requested comparisons, method differences, counts, ratios and contextual quality" });
  }
});

export function assessRouteConfigurationComparison(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const input = RouteConfigurationComparisonInput.parse(raw);
  const findings = RouteConfigurationComparisonFindings.parse(derive(input));
  if (findings.deviationSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.comparisonCoverage!;
  const partial = findings.dataQuality !== "complete";
  const deviations = findings.summary.differentRoutes + findings.summary.absentRoutes;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: input.scopeAlias, captured_at: input.capturedAt, source: "supplied normalized route expectations and configuration lookups" },
    decision: {
      verdict: partial ? "partial_route_configuration_comparison" : deviations ? "observed_route_configuration_deviations" : "observed_route_configuration_agreement",
      headline: `${deviations} / ${findings.summary.determinateRoutes} determinate supplied route expectations differ or have explicitly absent routes.`,
      score: findings.deviationSharePercent,
      score_semantics: "Different or explicitly absent routes / determinate supplied route expectations (%). This compares declared configuration, not exposure, authentication, authorization or risk.",
      confidence, counts: findings.summary,
      rationale: [
        "A requested project/route tuple selects a lookup; both returned identities must match before configuration comparison. Missing lookups and unknown outcomes remain unresolved.",
        "Any known requested mismatch establishes a deviation even if another requested dimension is unknown. Agreement requires every requested criterion to be known and equal.",
        "Confidence is determinate expected routes / supplied expected routes. Header names and unused-row metadata affect retained context and quality, never the score denominator.",
      ],
    },
    sources: [
      { source: "supplied_route_expectations", status: input.expectations.state === "complete" ? "ok" : "degraded", records: input.expectations.records.length },
      { source: "supplied_route_lookups", status: input.lookups.state === "complete" ? "ok" : "degraded", records: input.lookups.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_route_configuration", code: "partial_data",
      reason: "Incomplete sources, unresolved comparisons, identity discrepancies or unknown configuration metadata remain visible, including unused lookups.",
      impact: "Known deviations or agreements remain descriptive of supplied expectations only; full comparison coverage can coexist with incomplete context.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Configuration observations do not establish effective routing, public exposure, authentication, authorization, middleware behavior, deployment success or remediation safety.",
    skillPath: "packages/vercel/src/tools/tl_route_exposure_audit/MIGRATION.md",
    rules: [
      "Supply at most eight route expectations and eight normalized lookups, with stable aliases in the same declared scope. Complete describes the supplied selection, not verified provider pagination or all routes.",
      "Requested project and route aliases form a tuple. Returned identities never redirect a lookup to another expectation. Explicit absence cannot represent a denied or failed lookup.",
      "Each expectation requests at least one criterion. Not-requested criteria remain not_requested for absent or unresolved lookups. Method lists are exact configured sets; an empty list does not mean all HTTP methods.",
      "Destination none is explicit absence, not unknown. The other route kind is a normalized category, not proof that two original provider type strings were identical. No path or regular expression is evaluated.",
      "Header names are normalized context only. No header values, URLs, credentials, provider calls, probes, authentication inference or configuration mutation are accepted or performed. Alias syntax alone does not establish anonymization or provenance.",
    ], findings,
  }, now);
}
