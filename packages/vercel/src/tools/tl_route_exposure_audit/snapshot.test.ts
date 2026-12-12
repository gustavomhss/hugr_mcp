import { describe, expect, it } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  RouteConfigurationComparisonInput, RouteConfigurationComparisonFindings,
  assessRouteConfigurationComparison, TOOL,
} from "./snapshot.js";

type Input = z.infer<typeof RouteConfigurationComparisonInput>;
type Expected = Input["expectations"]["records"][number];
type Lookup = Input["lookups"]["records"][number];
type Findings = z.infer<typeof RouteConfigurationComparisonFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const expectation = (projectAlias = "p", routeAlias = "a"): Expected => ({
  projectAlias, routeAlias, type: { state: "specified", value: "rewrite" },
  destination: { state: "alias", alias: "api" }, methods: { state: "specified", values: ["GET", "POST"] },
});
const lookup = (project = "p", route = "a"): Lookup => ({
  requestedProjectAlias: project, requestedRouteAlias: route, outcome: "found",
  returnedProjectAlias: project, returnedRouteAlias: route, type: "rewrite",
  destination: { state: "alias", alias: "api" }, methods: { state: "known", values: ["GET", "POST"] },
  headers: { state: "complete", names: ["authorization", "x-auth"] },
});
const noLookup = (project: string, route: string, outcome: "confirmed_absent" | "unknown"): Lookup => ({
  requestedProjectAlias: project, requestedRouteAlias: route, outcome,
  returnedProjectAlias: null, returnedRouteAlias: null, type: "unknown",
  destination: { state: "unknown" }, methods: { state: "unknown" }, headers: { state: "unavailable", names: [] },
});
const single = (): Input => ({
  scopeAlias: "scope", capturedAt: 1000, basis: "supplied_route_configuration_expectations",
  expectations: { state: "complete", records: [expectation()] },
  lookups: { state: "complete", records: [lookup()] },
});
function fixture(): Input {
  const input = single();
  input.expectations.records = [
    expectation(),
    { projectAlias: "p", routeAlias: "b", type: { state: "specified", value: "redirect" }, destination: { state: "not_requested" }, methods: { state: "not_requested" } },
    { projectAlias: "p", routeAlias: "c", type: { state: "not_requested" }, destination: { state: "none" }, methods: { state: "specified", values: [] } },
    { projectAlias: "p", routeAlias: "d", type: { state: "specified", value: "header" }, destination: { state: "not_requested" }, methods: { state: "not_requested" } },
    { projectAlias: "p", routeAlias: "e", type: { state: "not_requested" }, destination: { state: "not_requested" }, methods: { state: "specified", values: ["GET"] } },
    { projectAlias: "p", routeAlias: "f", type: { state: "not_requested" }, destination: { state: "alias", alias: "api" }, methods: { state: "not_requested" } },
  ];
  input.lookups.records = [
    lookup(),
    { ...lookup("p", "b"), destination: { state: "unknown" }, methods: { state: "unknown" }, headers: { state: "partial", names: ["x-token"] } },
    noLookup("p", "c", "confirmed_absent"),
    { ...lookup("p", "d"), returnedProjectAlias: "other", returnedRouteAlias: "wrong", type: "header", destination: { state: "none" }, methods: { state: "known", values: [] }, headers: { state: "complete", names: [] } },
    { ...lookup("p", "x"), type: "other", destination: { state: "none" }, methods: { state: "known", values: [] }, headers: { state: "complete", names: [] } },
    noLookup("p", "y", "unknown"),
  ];
  return input;
}
function findings(raw: unknown = fixture()): Findings {
  const report = assessRouteConfigurationComparison(raw, now);
  return report.kind === "not_scored" ? report.findings : report.envelope.findings;
}
function scored(raw: unknown = fixture()) {
  const report = assessRouteConfigurationComparison(raw, now);
  if (report.kind !== "validated_candidate") throw Error("Expected scored route comparison");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, RouteConfigurationComparisonFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
}

describe("offline route configuration comparison", () => {
  it("retains the complete manual comparison, identity and unused-lookup witnesses", () => {
    const input = fixture();
    expect(findings(input)).toEqual({
      scopeAlias: "scope", capturedAt: 1000, basis: "supplied_route_configuration_expectations",
      expectations: { state: "complete", records: [
        { ...input.expectations.records[0], lookupIndex: 0, lookupResolution: "matched", typeComparison: "match", destinationComparison: "match", methodsComparison: "match", missingMethods: [], unexpectedMethods: [], configurationState: "matches" },
        { ...input.expectations.records[1], lookupIndex: 1, lookupResolution: "matched", typeComparison: "mismatch", destinationComparison: "not_requested", methodsComparison: "not_requested", missingMethods: null, unexpectedMethods: null, configurationState: "differs" },
        { ...input.expectations.records[2], lookupIndex: 2, lookupResolution: "confirmed_absent", typeComparison: "not_requested", destinationComparison: "unknown", methodsComparison: "unknown", missingMethods: null, unexpectedMethods: null, configurationState: "confirmed_absent" },
        { ...input.expectations.records[3], lookupIndex: 3, lookupResolution: "route_identity_mismatch", typeComparison: "unknown", destinationComparison: "not_requested", methodsComparison: "not_requested", missingMethods: null, unexpectedMethods: null, configurationState: "unknown" },
        { ...input.expectations.records[4], lookupIndex: null, lookupResolution: "not_supplied", typeComparison: "not_requested", destinationComparison: "not_requested", methodsComparison: "unknown", missingMethods: null, unexpectedMethods: null, configurationState: "unknown" },
        { ...input.expectations.records[5], lookupIndex: null, lookupResolution: "not_supplied", typeComparison: "not_requested", destinationComparison: "unknown", methodsComparison: "not_requested", missingMethods: null, unexpectedMethods: null, configurationState: "unknown" },
      ] },
      lookups: { state: "complete", records: [
        { ...input.lookups.records[0], expectationIndex: 0, routeIdentity: "matched", projectIdentity: "matched" },
        { ...input.lookups.records[1], expectationIndex: 1, routeIdentity: "matched", projectIdentity: "matched" },
        { ...input.lookups.records[2], expectationIndex: 2, routeIdentity: "not_applicable", projectIdentity: "not_applicable" },
        { ...input.lookups.records[3], expectationIndex: 3, routeIdentity: "mismatch", projectIdentity: "mismatch" },
        { ...input.lookups.records[4], expectationIndex: null, routeIdentity: "matched", projectIdentity: "matched" },
        { ...input.lookups.records[5], expectationIndex: null, routeIdentity: "not_applicable", projectIdentity: "not_applicable" },
      ] },
      summary: { expectedRoutes: 6, matchedRoutes: 1, differentRoutes: 1, absentRoutes: 1, unknownRoutes: 3, determinateRoutes: 3, suppliedLookups: 6, usedLookups: 4, unusedLookups: 2 },
      deviationSharePercent: 66.67, comparisonCoverage: 0.5, dataQuality: "partial",
    });
    expect(scored(input).decision).toMatchObject({ score: 66.67, confidence: 0.5, verdict: "partial_route_configuration_comparison" });
  });

  it("keeps aliases in independent project and route namespaces without delimiter collisions", () => {
    const input = single();
    input.expectations.records = [expectation("a_b", "c"), expectation("a", "b_c")];
    input.lookups.records = [{ ...lookup("a_b", "c"), type: "header" }, lookup("a", "b_c")];
    const f = findings(input);
    expect(f.expectations.records.map(r => [r.projectAlias, r.routeAlias, r.lookupIndex, r.configurationState])).toEqual([
      ["a", "b_c", 0, "matches"], ["a_b", "c", 1, "differs"],
    ]);
    expect(f.lookups.records.map(r => r.expectationIndex)).toEqual([0, 1]);
    expect(f.deviationSharePercent).toBe(50);
  });

  it("allows the same route alias in separate projects and compares exact case-sensitive targets", () => {
    const input = single();
    input.expectations.records = [expectation("q", "a"), expectation("p", "a")];
    input.lookups.records = [lookup("q", "a"), { ...lookup("p", "a"), destination: { state: "alias", alias: "API" } }];
    const f = findings(input);
    expect(f.expectations.records.map(r => [r.projectAlias, r.destinationComparison])).toEqual([["p", "mismatch"], ["q", "match"]]);
  });

  it("sorts both tuple components, methods and header names deterministically without mutating input", () => {
    const input = fixture(), original = structuredClone(input);
    const shuffled = structuredClone(input);
    shuffled.expectations.records.reverse(); shuffled.lookups.records.reverse();
    for (const r of shuffled.expectations.records) if (r.methods.state === "specified") r.methods.values.reverse();
    for (const r of shuffled.lookups.records) { if (r.methods.state === "known") r.methods.values.reverse(); r.headers.names.reverse(); }
    expect(findings(shuffled)).toEqual(findings(input));
    expect(input).toEqual(original);
    const ascii = single(); ascii.expectations.records = [expectation("a", "z"), expectation("A", "z"), expectation("a", "Z")]; ascii.lookups.records = [];
    expect(findings(ascii).expectations.records.map(r => [r.projectAlias, r.routeAlias])).toEqual([["A", "z"], ["a", "Z"], ["a", "z"]]);
  });

  it("does not use returned identities to redirect a lookup or fill a missing requested tuple", () => {
    const input = single();
    input.lookups.records = [{ ...lookup("other", "unused"), returnedProjectAlias: "p", returnedRouteAlias: "a" }];
    const f = findings(input);
    expect(f.expectations.records[0]).toMatchObject({ lookupIndex: null, lookupResolution: "not_supplied", configurationState: "unknown" });
    expect(f.lookups.records[0]).toMatchObject({ expectationIndex: null, routeIdentity: "mismatch", projectIdentity: "mismatch" });
    expect(f.summary).toMatchObject({ usedLookups: 0, unusedLookups: 1 });
  });

  it.each([
    [null, "a", "project_identity_unknown", "matched", "unknown"],
    ["other", "a", "project_identity_mismatch", "matched", "mismatch"],
    ["p", "wrong", "route_identity_mismatch", "mismatch", "matched"],
    [null, "wrong", "route_identity_mismatch", "mismatch", "unknown"],
    ["other", "wrong", "route_identity_mismatch", "mismatch", "mismatch"],
  ] as const)("keeps independent returned identities %s / %s", (project, route, resolution, routeIdentity, projectIdentity) => {
    const input = single(); input.lookups.records[0]!.returnedProjectAlias = project; input.lookups.records[0]!.returnedRouteAlias = route;
    const f = findings(input);
    expect(f.expectations.records[0]).toMatchObject({ lookupResolution: resolution, configurationState: "unknown", typeComparison: "unknown", destinationComparison: "unknown", methodsComparison: "unknown", missingMethods: null, unexpectedMethods: null });
    expect(f.lookups.records[0]).toMatchObject({ routeIdentity, projectIdentity });
    expect(f.comparisonCoverage).toBe(0);
  });

  it("computes exact method-set differences and distinguishes a configured empty set", () => {
    const input = single(); input.lookups.records[0]!.methods = { state: "known", values: ["DELETE", "GET"] };
    expect(findings(input).expectations.records[0]).toMatchObject({ methodsComparison: "mismatch", missingMethods: ["POST"], unexpectedMethods: ["DELETE"], configurationState: "differs" });
    input.expectations.records[0]!.methods = { state: "specified", values: [] };
    expect(findings(input).expectations.records[0]).toMatchObject({ missingMethods: [], unexpectedMethods: ["DELETE", "GET"], configurationState: "differs" });
    input.lookups.records[0]!.methods = { state: "known", values: [] };
    expect(findings(input).expectations.records[0]).toMatchObject({ methodsComparison: "match", missingMethods: [], unexpectedMethods: [], configurationState: "matches" });
  });

  it("distinguishes explicit destination none from a known alias and from unknown", () => {
    const input = single(); input.expectations.records[0]!.destination = { state: "none" };
    expect(findings(input).expectations.records[0]!.destinationComparison).toBe("mismatch");
    input.lookups.records[0]!.destination = { state: "none" };
    expect(findings(input).expectations.records[0]!.destinationComparison).toBe("match");
    input.lookups.records[0]!.destination = { state: "unknown" };
    expect(findings(input).expectations.records[0]).toMatchObject({ destinationComparison: "unknown", configurationState: "unknown" });
    input.expectations.records[0]!.destination = { state: "alias", alias: "api" }; input.lookups.records[0]!.destination = { state: "none" };
    expect(findings(input).expectations.records[0]!.destinationComparison).toBe("mismatch");
  });

  it("uses a known requested mismatch even when another requested criterion is unknown", () => {
    const input = single(); input.lookups.records[0]!.type = "redirect"; input.lookups.records[0]!.destination = { state: "unknown" }; input.lookups.records[0]!.methods = { state: "unknown" };
    const report = scored(input);
    expect(report.findings.expectations.records[0]).toMatchObject({ typeComparison: "mismatch", destinationComparison: "unknown", methodsComparison: "unknown", configurationState: "differs" });
    expect(report.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(report.findings.dataQuality).toBe("partial");
  });

  it("requires all requested criteria to be known for agreement", () => {
    const input = single(); input.lookups.records[0]!.type = "unknown";
    expect(findings(input).expectations.records[0]).toMatchObject({ typeComparison: "unknown", destinationComparison: "match", methodsComparison: "match", configurationState: "unknown" });
    input.expectations.records[0]!.type = { state: "not_requested" };
    expect(scored(input).decision.score).toBe(0);
    expect(findings(input).dataQuality).toBe("partial");
  });

  it.each(["confirmed_absent", "unknown", "mismatch", "missing", "unavailable"] as const)("keeps not_requested when the lookup is %s", state => {
    const input = single(); input.expectations.records[0]!.type = { state: "not_requested" }; input.expectations.records[0]!.methods = { state: "not_requested" };
    if (state === "confirmed_absent" || state === "unknown") input.lookups.records = [noLookup("p", "a", state)];
    else if (state === "mismatch") input.lookups.records[0]!.returnedRouteAlias = "other";
    else { input.lookups.records = []; if (state === "unavailable") input.lookups.state = "unavailable"; }
    expect(findings(input).expectations.records[0]).toMatchObject({ typeComparison: "not_requested", destinationComparison: "unknown", methodsComparison: "not_requested", missingMethods: null, unexpectedMethods: null });
  });

  it("counts explicit absence as a determinate deviation without fabricating field comparisons", () => {
    const input = single(); input.lookups.records = [noLookup("p", "a", "confirmed_absent")];
    const envelope = scored(input);
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(envelope.findings).toMatchObject({ summary: { absentRoutes: 1, differentRoutes: 0, determinateRoutes: 1 }, dataQuality: "complete" });
    expect(envelope.findings.expectations.records[0]).toMatchObject({ typeComparison: "unknown", destinationComparison: "unknown", methodsComparison: "unknown", configurationState: "confirmed_absent" });
  });

  it("keeps missing complete lookups distinct from unavailable sources and explicit unknown outcomes", () => {
    const input = single(); input.lookups.records = [];
    expect(findings(input).expectations.records[0]!.lookupResolution).toBe("not_supplied");
    input.lookups.state = "unavailable";
    expect(findings(input).expectations.records[0]!.lookupResolution).toBe("source_unavailable");
    input.lookups = { state: "complete", records: [noLookup("p", "a", "unknown")] };
    expect(findings(input).expectations.records[0]!.lookupResolution).toBe("lookup_unknown");
    expect(findings(input).summary).toMatchObject({ absentRoutes: 0, determinateRoutes: 0, unknownRoutes: 1 });
  });

  it("retains known subset comparisons under partial source declarations", () => {
    const input = single(); input.expectations.state = "partial"; input.lookups.state = "partial";
    const report = scored(input);
    expect(report.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(report.findings.dataQuality).toBe("partial");
    expect(report.findings.expectations.records[0]!.configurationState).toBe("matches");
  });

  it("keeps header keys independent from the score and from authentication claims", () => {
    const input = single(); const baseline = scored(input);
    for (const headers of [
      { state: "complete" as const, names: [] },
      { state: "complete" as const, names: ["x-token"] },
      { state: "partial" as const, names: ["authorization"] },
      { state: "unavailable" as const, names: [] },
    ]) {
      input.lookups.records[0]!.headers = headers;
      const report = scored(input);
      expect(report.decision.score).toBe(baseline.decision.score);
      expect(report.decision.confidence).toBe(baseline.decision.confidence);
      expect(report.findings.expectations).toEqual(baseline.findings.expectations);
      expect(report.findings.lookups.records[0]!.headers).toEqual(headers);
      expect(report.findings.dataQuality).toBe(headers.state === "complete" ? "complete" : "partial");
      expect(JSON.stringify(report)).not.toMatch(/AUTH_ENFORCED|EXPOSED/);
    }
  });

  it("retains unused lookup context and lets unknown metadata degrade quality without changing the ratio", () => {
    const input = single(); input.lookups.records.push(lookup("q", "unused"));
    expect(findings(input)).toMatchObject({ dataQuality: "complete", summary: { usedLookups: 1, unusedLookups: 1 } });
    const variants: Array<(r: Lookup) => void> = [
      r => { r.returnedProjectAlias = "wrong"; }, r => { r.returnedRouteAlias = "wrong"; }, r => { r.returnedProjectAlias = null; },
      r => { r.type = "unknown"; }, r => { r.destination = { state: "unknown" }; }, r => { r.methods = { state: "unknown" }; },
      r => { r.headers = { state: "partial", names: [] }; },
    ];
    for (const mutate of variants) {
      const copy = structuredClone(input); mutate(copy.lookups.records[1]!);
      const report = scored(copy);
      expect(report.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(report.findings.dataQuality).toBe("partial");
      expect(report.findings.lookups.records[1]!.expectationIndex).toBeNull();
    }
  });

  it("retains complete unscored evidence with positive known context and unused rows", () => {
    const input = fixture(); input.lookups.records[0]!.type = "unknown"; input.lookups.records[1]!.type = "unknown";
    input.lookups.records[2] = noLookup("p", "c", "unknown");
    const report = assessRouteConfigurationComparison(input, now);
    expect(report.kind).toBe("not_scored");
    if (report.kind !== "not_scored") throw Error("Expected unscored evidence");
    expect(report.findings).toMatchObject({ summary: { expectedRoutes: 6, determinateRoutes: 0, unknownRoutes: 6, suppliedLookups: 6, usedLookups: 4, unusedLookups: 2 }, deviationSharePercent: null, comparisonCoverage: 0, dataQuality: "partial" });
    expect(report.findings.expectations.records).toHaveLength(6);
    expect(report.findings.lookups.records).toHaveLength(6);
    expect(report.findings.expectations.records[0]).toMatchObject({ typeComparison: "unknown", destinationComparison: "match", methodsComparison: "match", missingMethods: [], unexpectedMethods: [] });
    expect(report.findings.lookups.records[4]).toMatchObject({ requestedRouteAlias: "x", type: "other", destination: { state: "none" }, methods: { state: "known", values: [] } });
    expect(RouteConfigurationComparisonFindings.safeParse(report.findings).success).toBe(true);
  });

  it("distinguishes empty complete observations from unavailable sources without inventing a score", () => {
    const input = single(); input.expectations.records = []; input.lookups.records = [];
    expect(findings(input)).toMatchObject({ deviationSharePercent: null, comparisonCoverage: null, dataQuality: "complete" });
    input.expectations.state = "unavailable"; input.lookups.state = "unavailable";
    expect(findings(input)).toMatchObject({ deviationSharePercent: null, comparisonCoverage: null, dataQuality: "unavailable" });
    input.expectations.state = "complete";
    expect(findings(input).dataQuality).toBe("partial");
  });

  it("keeps capturedAt as declared context with no freshness or time-window interpretation", () => {
    const input = single(); input.capturedAt = 1; const past = scored(input);
    input.capturedAt = 4_102_444_800; const future = scored(input);
    expect(past.findings.dataQuality).toBe("complete"); expect(future.findings.dataQuality).toBe("complete");
    expect(past.decision).toEqual(future.decision);
    expect(future.generated_at).toBe("2026-01-01T00:00:00.000Z");
    expect(future.findings.capturedAt).toBe(4_102_444_800);
  });

  it("rejects malformed records, unknown fields, inconsistent outcomes and out-of-contract values", () => {
    const mutations: Array<(s: any) => void> = [
      s => { s.extra = true; }, s => { s.scopeAlias = "raw/path"; }, s => { s.scopeAlias = "x".repeat(49); },
      s => { s.capturedAt = 0; }, s => { s.capturedAt = 4_102_444_801; }, s => { s.capturedAt = 1.5; },
      s => { s.basis = "exposure"; }, s => { s.expectations.state = "denied"; }, s => { s.expectations.extra = true; },
      s => { s.expectations.state = "unavailable"; }, s => { s.lookups.state = "unavailable"; },
      s => { s.expectations.records.push(structuredClone(s.expectations.records[0])); },
      s => { s.lookups.records.push(structuredClone(s.lookups.records[0])); },
      s => { s.expectations.records = Array.from({ length: 9 }, (_, i) => ({ ...expectation(), routeAlias: "r" + i })); },
      s => { s.lookups.records = Array.from({ length: 9 }, (_, i) => lookup("p", "r" + i)); },
      s => { s.expectations.records[0].type = { state: "not_requested" }; s.expectations.records[0].destination = { state: "not_requested" }; s.expectations.records[0].methods = { state: "not_requested" }; },
      s => { s.expectations.records[0].type = { state: "not_requested", value: "rewrite" }; },
      s => { s.expectations.records[0].type.value = "function"; }, s => { s.expectations.records[0].destination = { state: "none", alias: "api" }; },
      s => { s.expectations.records[0].methods.values = ["GET", "GET"]; }, s => { s.lookups.records[0].methods.values = ["GET", "GET"]; },
      s => { s.expectations.records[0].methods.values = ["get"]; }, s => { s.lookups.records[0].methods = { state: "unknown", values: [] }; },
      s => { s.lookups.records[0].returnedRouteAlias = null; },
      s => { s.lookups.records[0].outcome = "confirmed_absent"; }, s => { s.lookups.records[0].outcome = "unknown"; },
      s => { s.lookups.records[0].headers.names = ["Authorization"]; }, s => { s.lookups.records[0].headers.names = ["raw:key"]; },
      s => { s.lookups.records[0].headers.names = ["authorization", "authorization"]; },
      s => { s.lookups.records[0].headers.names = ["a", "b", "c", "d", "e"]; },
      s => { s.lookups.records[0].headers.names = ["a".repeat(49)]; }, s => { s.lookups.records[0].headers.state = "unavailable"; },
      s => { s.lookups.records[0].headers.values = { authorization: "secret" }; }, s => { s.lookups.records[0].url = "https://example.invalid"; },
      s => { s.lookups.records[0].destination = { state: "alias", alias: "https://example.invalid" }; },
      s => { delete s.lookups.records[0].headers; },
    ];
    for (const [i, mutate] of mutations.entries()) {
      const input = structuredClone(single()) as unknown; mutate(input);
      expect(RouteConfigurationComparisonInput.safeParse(input).success, "mutation " + i).toBe(false);
      expect(() => assessRouteConfigurationComparison(input, now), "mutation " + i).toThrow();
    }
  });

  it("rejects non-found metadata in every independent field", () => {
    const mutations: Array<(r: any) => void> = [
      r => { r.returnedProjectAlias = "p"; }, r => { r.returnedRouteAlias = "a"; }, r => { r.type = "rewrite"; },
      r => { r.destination = { state: "none" }; }, r => { r.methods = { state: "known", values: [] }; },
      r => { r.headers = { state: "complete", names: [] }; },
    ];
    for (const outcome of ["unknown", "confirmed_absent"] as const) for (const mutate of mutations) {
      const input = single(); input.lookups.records = [noLookup("p", "a", outcome)]; mutate(input.lookups.records[0]);
      expect(RouteConfigurationComparisonInput.safeParse(input).success).toBe(false);
    }
  });

  it("rejects tampered joins, order, identities, field witnesses, summaries, ratios and quality", () => {
    const original = findings();
    const mutations: Array<(f: Findings) => void> = [
      f => { f.expectations.records[0]!.lookupIndex = 1; }, f => { f.lookups.records[0]!.expectationIndex = null; },
      f => { f.expectations.records[0]!.lookupResolution = "project_identity_mismatch"; },
      f => { f.lookups.records[3]!.routeIdentity = "matched"; }, f => { f.lookups.records[3]!.projectIdentity = "matched"; },
      f => { f.expectations.records[1]!.typeComparison = "match"; }, f => { f.expectations.records[2]!.typeComparison = "unknown"; },
      f => { f.expectations.records[0]!.destinationComparison = "mismatch"; },
      f => { f.expectations.records[0]!.methodsComparison = "mismatch"; }, f => { f.expectations.records[0]!.missingMethods = ["GET"]; },
      f => { f.expectations.records[0]!.unexpectedMethods = ["DELETE"]; }, f => { f.expectations.records[0]!.missingMethods = null; },
      f => { f.expectations.records[0]!.configurationState = "differs"; }, f => { f.summary.differentRoutes = 2; },
      f => { f.summary.usedLookups = 5; }, f => { f.summary.unusedLookups = 1; },
      f => { f.deviationSharePercent = 50; }, f => { f.comparisonCoverage = 1; }, f => { f.dataQuality = "complete"; },
      f => { f.expectations.records.reverse(); }, f => { f.lookups.records.reverse(); },
      f => { f.lookups.records[0]!.headers.names.reverse(); },
      f => { if (f.lookups.records[0]!.methods.state === "known") f.lookups.records[0]!.methods.values.reverse(); },
      f => { f.lookups.records[0]!.destination = { state: "alias", alias: "other" }; },
      f => { f.expectations.state = "unavailable"; },
    ];
    for (const [i, mutate] of mutations.entries()) { const copy = structuredClone(original); mutate(copy); expect(RouteConfigurationComparisonFindings.safeParse(copy).success, "tamper " + i).toBe(false); }
    expect(RouteConfigurationComparisonFindings.safeParse({ ...original, extra: true }).success).toBe(false);
  });

  it("keeps maximum-cardinality dense, sparse, mixed and full unscored evidence below 20,000 bytes", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const allMethods = ["CONNECT", "DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT", "TRACE"] as const;
    const dense = single(); dense.scopeAlias = "s".repeat(48); dense.capturedAt = 4_102_444_800;
    dense.expectations.records = Array.from({ length: 8 }, (_, i) => ({
      projectAlias: alias("p", i), routeAlias: alias("r", i), type: { state: "specified", value: "redirect" },
      destination: { state: "alias", alias: alias("d", i) }, methods: { state: "specified", values: [...allMethods] },
    }));
    dense.lookups.records = Array.from({ length: 8 }, (_, i) => ({
      ...lookup(alias("p", i), alias("r", i)), type: "rewrite", destination: { state: "alias", alias: alias("t", i) },
      methods: { state: "known", values: [] }, headers: { state: "complete", names: Array.from({ length: 4 }, (_, j) => alias("h", j)) },
    }));
    const measure = (input: Input) => {
      const report = scored(input); const checked = prepareQualifiedEnvelope(TOOL, report, RouteConfigurationComparisonFindings, 20_000);
      if (!checked.ok) throw Error(checked.reason);
      expect(checked.utf8Bytes).toBeLessThan(20_000);
      expect(report.findings.expectations.records).toHaveLength(8); expect(report.findings.lookups.records).toHaveLength(8);
      return checked.utf8Bytes;
    };
    const denseBytes = measure(dense);
    expect(findings(dense).summary).toMatchObject({ differentRoutes: 8, determinateRoutes: 8, usedLookups: 8, unusedLookups: 0 });
    const degraded = structuredClone(dense); degraded.expectations.state = "partial"; degraded.lookups.state = "partial";
    const degradedDenseBytes = measure(degraded);
    const sparse = structuredClone(dense);
    for (let i = 1; i < 8; i++) { sparse.lookups.records[i]!.requestedProjectAlias = alias("u", i); sparse.lookups.records[i]!.returnedProjectAlias = alias("u", i); }
    const sparseBytes = measure(sparse);
    expect(findings(sparse).summary).toMatchObject({ determinateRoutes: 1, unknownRoutes: 7, usedLookups: 1, unusedLookups: 7 });
    const mixed = structuredClone(dense);
    for (let i = 1; i < 8; i++) {
      if (i % 3 === 0) mixed.lookups.records[i] = noLookup(alias("p", i), alias("r", i), "confirmed_absent");
      else if (i % 3 === 1) mixed.lookups.records[i]!.returnedProjectAlias = null;
      else { mixed.lookups.records[i]!.returnedRouteAlias = alias("z", i); mixed.lookups.records[i]!.headers.state = "partial"; }
    }
    const mixedBytes = measure(mixed);
    const unscored = structuredClone(dense);
    for (const r of unscored.lookups.records) r.returnedRouteAlias = alias("z", 0);
    const report = assessRouteConfigurationComparison(unscored, now);
    if (report.kind !== "not_scored") throw Error("Expected full unscored evidence");
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: report.findings }));
    expect(unscoredBytes).toBeLessThan(20_000);
    expect(report.findings).toMatchObject({ summary: { expectedRoutes: 8, suppliedLookups: 8, usedLookups: 8, unknownRoutes: 8, determinateRoutes: 0 }, deviationSharePercent: null, comparisonCoverage: 0 });
    console.info("HUGR_ROUTE_CONFIGURATION_COMPARISON_BOUND " + JSON.stringify({
      tool: TOOL, expectations: 8, lookups: 8, aliasLength: 48, headerNamesPerLookup: 4, methodsPerSet: 9,
      inputBytes: Buffer.byteLength(JSON.stringify(dense)), denseBytes, degradedDenseBytes, sparseBytes, mixedBytes, unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
