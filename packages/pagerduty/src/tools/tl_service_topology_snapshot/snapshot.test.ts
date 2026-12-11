import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessDependencyReachability, DependencyReachabilityInput, DependencyReachabilityFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const row = (alias: string, dependsOn: string[] = [], state = "complete") => ({ alias, state, dependsOn });
const base = () => ({
  scopeAlias: "sample", capturedAt: 500, selectionState: "complete",
  basis: "supplied_selected_service_dependencies", focusAliases: ["f"],
  services: [row("z"), row("d", ["c"]), row("b", ["f"]), row("f"), row("c", ["b", "a"]), row("a", ["f"])],
});
const assess = (raw: unknown = base()) => {
  const report = assessDependencyReachability(raw, now);
  if (report.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, DependencyReachabilityFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
};
const bounded = () => {
  const names = Array.from({ length: 24 }, (_, i) => "s" + String(i).padStart(2, "0") + "x".repeat(45));
  const services = names.map((alias, i) => row(alias, [names[(i + 1) % 24]!], i === 0 ? "partial" : "complete"));
  let edges = 24;
  for (const dependency of names.slice(0, 4)) for (const r of services) {
    if (edges < 64 && !r.dependsOn.includes(dependency)) {
      r.dependsOn.push(dependency);
      edges++;
    }
  }
  return {
    ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800,
    selectionState: "partial", focusAliases: names.slice(0, 4), services,
  };
};

describe(TOOL, () => {
  it("retains the original graph and unions chain and diamond dependents", () => {
    const e = assess();
    expect(e.decision).toMatchObject({ score: 80, confidence: 1, verdict: "observed_dependency_reachability" });
    expect(e.findings).toEqual({
      scopeAlias: "sample", capturedAt: 500, selectionState: "complete",
      basis: "supplied_selected_service_dependencies", focusAliases: ["f"],
      services: [row("a", ["f"]), row("b", ["f"]), row("c", ["a", "b"]), row("d", ["c"]), row("f"), row("z")],
      directDependents: ["a", "b"], transitiveDependents: ["a", "b", "c", "d"],
      withoutObservedPath: ["z"], cycleComponents: [],
      coverage: { state: "complete", completeDependencyListFraction: 1 },
      counts: {
        selectedServices: 6, focusServices: 1, nonFocusServices: 5, observedEdges: 5,
        completeDependencyLists: 6, partialDependencyLists: 0, unavailableDependencyLists: 0,
        directDependents: 2, transitiveDependents: 4, withoutObservedPath: 1, cycleComponents: 0,
      },
      observedDependentSharePercent: 80,
    });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
  });

  it("walks dependent-to-support edges in reverse rather than confusing dependencies with dependents", () => {
    const s = { ...base(), services: [row("a"), row("b", ["a"]), row("c", ["b"])] };
    const supportingFocus = assess({ ...s, focusAliases: ["a"] });
    expect(supportingFocus.findings.directDependents).toEqual(["b"]);
    expect(supportingFocus.findings.transitiveDependents).toEqual(["b", "c"]);
    expect(supportingFocus.decision.score).toBe(100);
    const dependentFocus = assess({ ...s, focusAliases: ["c"] });
    expect(dependentFocus.findings.directDependents).toEqual([]);
    expect(dependentFocus.findings.transitiveDependents).toEqual([]);
    expect(dependentFocus.findings.withoutObservedPath).toEqual(["a", "b"]);
    expect(dependentFocus.decision.score).toBe(0);
  });

  it("deduplicates overlapping focus paths and excludes every focus from both sets and the denominator", () => {
    const e = assess({ ...base(), focusAliases: ["b", "f", "a"] });
    expect(e.findings.focusAliases).toEqual(["a", "b", "f"]);
    expect(e.findings.directDependents).toEqual(["c"]);
    expect(e.findings.transitiveDependents).toEqual(["c", "d"]);
    expect(e.findings.withoutObservedPath).toEqual(["z"]);
    expect(e.findings.counts).toMatchObject({ focusServices: 3, nonFocusServices: 3, transitiveDependents: 2 });
    expect(e.decision.score).toBe(66.67);
  });

  it("terminates through cycles and retains SCCs and self-loops even outside the focus paths", () => {
    const e = assess({
      ...base(), services: [
        row("z"), row("v", ["u"]), row("u", ["v", "u"]), row("loop", ["loop"]),
        row("f", ["f"]), row("b", ["f", "a"]), row("a", ["b"]),
      ],
    });
    expect(e.findings.directDependents).toEqual(["b"]);
    expect(e.findings.transitiveDependents).toEqual(["a", "b"]);
    expect(e.findings.withoutObservedPath).toEqual(["loop", "u", "v", "z"]);
    expect(e.findings.cycleComponents).toEqual([["a", "b"], ["f"], ["loop"], ["u", "v"]]);
    expect(e.findings.counts).toMatchObject({ observedEdges: 8, cycleComponents: 4 });
    expect(e.decision.score).toBe(33.33);
  });

  it("preserves unavailable and partial lists without inferring missing paths", () => {
    const e = assess({
      ...base(), services: [row("f"), row("a", ["f"], "partial"), row("b", [], "unavailable"), row("c", [], "partial"), row("d", ["b"])],
    });
    expect(e.decision).toMatchObject({ score: 25, confidence: 0.4, verdict: "partial_dependency_reachability" });
    expect(e.findings.directDependents).toEqual(["a"]);
    expect(e.findings.transitiveDependents).toEqual(["a"]);
    expect(e.findings.withoutObservedPath).toEqual(["b", "c", "d"]);
    expect(e.findings.services).toEqual([row("a", ["f"], "partial"), row("b", [], "unavailable"), row("c", [], "partial"), row("d", ["b"]), row("f")]);
    expect(e.findings.counts).toMatchObject({ completeDependencyLists: 2, partialDependencyLists: 2, unavailableDependencyLists: 1 });
    expect(e.findings.coverage).toEqual({ state: "partial", completeDependencyListFraction: 0.4 });
    expect(e.degraded).toHaveLength(1);
  });

  it("scores supplied partial observations even with no complete lists", () => {
    for (const dependencies of [[], ["f"]]) {
      const e = assess({ ...base(), services: [row("f", [], "partial"), row("a", dependencies, "partial")] });
      expect(e.decision.score).toBe(dependencies.length ? 100 : 0);
      expect(e.decision.confidence).toBe(0);
      expect(e.findings.coverage.state).toBe("partial");
    }
  });

  it("allows known empty lists and distinguishes partial selection from row completeness", () => {
    const s = { ...base(), services: [row("f"), row("a")] };
    const complete = assess(s);
    expect(complete.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_dependency_reachability" });
    expect(complete.findings.withoutObservedPath).toEqual(["a"]);
    const partial = assess({ ...s, selectionState: "partial" });
    expect(partial.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_dependency_reachability" });
    expect(partial.findings.coverage).toEqual({ state: "partial", completeDependencyListFraction: 1 });
    expect(partial.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("retains a self-loop when no selected non-focus denominator exists", () => {
    const report = assessDependencyReachability({ ...base(), services: [row("f", ["f"])] }, now);
    expect(report.kind).toBe("not_scored");
    if (report.kind !== "not_scored") throw Error("expected unscored report");
    expect(report.reason).toBe("insufficient_evidence");
    expect(DependencyReachabilityFindings.safeParse(report.findings).success).toBe(true);
    expect(report.findings).toEqual({
      scopeAlias: "sample", capturedAt: 500, selectionState: "complete",
      basis: "supplied_selected_service_dependencies", focusAliases: ["f"],
      services: [row("f", ["f"])], directDependents: [], transitiveDependents: [], withoutObservedPath: [], cycleComponents: [["f"]],
      coverage: { state: "complete", completeDependencyListFraction: 1 },
      counts: {
        selectedServices: 1, focusServices: 1, nonFocusServices: 0, observedEdges: 1,
        completeDependencyLists: 1, partialDependencyLists: 0, unavailableDependencyLists: 0,
        directDependents: 0, transitiveDependents: 0, withoutObservedPath: 0, cycleComponents: 1,
      },
      observedDependentSharePercent: null,
    });
    expect(report).not.toHaveProperty("envelope");
  });

  it("retains every selected row when all dependency lists are unavailable", () => {
    const report = assessDependencyReachability({
      ...base(), services: [row("z", [], "unavailable"), row("f", [], "unavailable"), row("a", [], "unavailable")],
    }, now);
    if (report.kind !== "not_scored") throw Error("expected unscored report");
    expect(report.findings.services).toEqual([row("a", [], "unavailable"), row("f", [], "unavailable"), row("z", [], "unavailable")]);
    expect(report.findings.withoutObservedPath).toEqual(["a", "z"]);
    expect(report.findings.counts).toMatchObject({ nonFocusServices: 2, unavailableDependencyLists: 3, observedEdges: 0 });
    expect(report.findings.coverage).toEqual({ state: "partial", completeDependencyListFraction: 0 });
    expect(report.findings.observedDependentSharePercent).toBeNull();
    expect(report.findings.cycleComponents).toEqual([]);
  });

  it("rejects dangling focus and dependency references, duplicate rows, duplicate foci and duplicate edges", () => {
    const s = base();
    for (const invalid of [
      { ...s, focusAliases: ["outside"] },
      { ...s, services: [row("f", ["outside"])] },
      { ...s, services: [row("f"), row("f")] },
      { ...s, focusAliases: ["f", "f"] },
      { ...s, services: [row("f"), row("a", ["f", "f"])] },
      { ...s, services: [row("f"), row("a", ["f"], "unavailable")] },
    ]) expect(DependencyReachabilityInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects empty and excessive selections, foci and edges", () => {
    const s = base();
    const tooManyServices = Array.from({ length: 25 }, (_, i) => row("s" + i));
    const max = bounded();
    const sixtyFive = {
      ...max, services: max.services.map((r, i) => i === 23 ? { ...r, dependsOn: [...r.dependsOn, max.services[23]!.alias] } : r),
    };
    expect(sixtyFive.services.reduce((n, r) => n + r.dependsOn.length, 0)).toBe(65);
    for (const invalid of [
      { ...s, services: [] }, { ...s, focusAliases: [] },
      { ...s, services: tooManyServices, focusAliases: ["s0"] },
      { ...s, focusAliases: ["a", "b", "c", "d", "f"] }, sixtyFive,
    ]) expect(DependencyReachabilityInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects raw provider fields, malformed states, unsupported basis and invalid scalar values", () => {
    const s = base();
    for (const invalid of [
      { ...s, apiKey: "unsupported" },
      { ...s, services: [{ ...row("f"), serviceId: "unsupported" }] },
      { ...s, services: [row("f", [], "unknown")] },
      { ...s, basis: "live_provider_topology" }, { ...s, selectionState: "unavailable" },
      { ...s, capturedAt: 0 }, { ...s, capturedAt: 1.5 }, { ...s, capturedAt: 4_102_444_801 },
      { ...s, scopeAlias: "raw service name" }, { ...s, scopeAlias: "x".repeat(49) },
      { ...s, focusAliases: ["x".repeat(49)] }, { ...s, services: [row("x".repeat(49))] },
      { ...s, services: [row("f", ["https://example.invalid"])] },
    ]) expect(DependencyReachabilityInput.safeParse(invalid).success).toBe(false);
  });

  it("normalizes reversed rows, foci and dependency lists without mutating supplied evidence", () => {
    const s = bounded();
    const original = structuredClone(s);
    const expected = assess(s);
    const reversed = {
      ...s, focusAliases: [...s.focusAliases].reverse(),
      services: [...s.services].reverse().map(r => ({ ...r, dependsOn: [...r.dependsOn].reverse() })),
    };
    expect(assess(reversed)).toEqual(expected);
    expect(s).toEqual(original);
  });

  it("publishes 24 maximum-length aliases, four foci and 64 edges under the 20 KB boundary", () => {
    const s = bounded();
    expect(s.services.every(r => r.alias.length === 48)).toBe(true);
    const e = assess(s);
    expect(e.findings.counts).toMatchObject({ selectedServices: 24, focusServices: 4, observedEdges: 64, directDependents: 20, transitiveDependents: 20 });
    expect(e.findings.cycleComponents).toEqual([s.services.map(r => r.alias)]);
    expect(e.decision).toMatchObject({ score: 100, confidence: 23 / 24 });
    const checked = prepareQualifiedEnvelope(TOOL, e, DependencyReachabilityFindings);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    console.info("HUGR_BINDING_TOPOLOGY_VALIDITY " + JSON.stringify({
      tool: TOOL, services: 24, focusAliases: 4, edges: 64, aliasLength: 48,
      envelopeBytes: checked.utf8Bytes, providerCalls: 0,
    }));
  });
});
