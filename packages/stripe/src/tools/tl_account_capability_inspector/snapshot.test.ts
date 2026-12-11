import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, CapabilityRequirementTransitionInput, CapabilityRequirementTransitionFindings, assessCapabilityRequirementTransition } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
type State = "complete" | "partial" | "unavailable";
type Status = "active" | "inactive" | "pending" | "unrequested" | "unknown";
type Deadline = { state: "known"; timestamp: number } | { state: "none" } | { state: "unknown" };
const keys = ["currentlyDue", "pastDue", "eventuallyDue", "pendingVerification"] as const;
const list = (aliases: string[] = [], state: State = "complete") => ({ state, aliases });
const observation = (status: Status = "active", requested: boolean | null = true, deadline: Deadline = { state: "none" }) => ({
  requested, status, deadline,
  requirements: { currentlyDue: list(), pastDue: list(), eventuallyDue: list(), pendingVerification: list() },
});
const row = (alias: string, baseline = observation(), current = observation()) => ({ alias, baseline, current });
const base = () => ({
  scopeAlias: "sample", basis: "supplied_same_account_capability_observations", baselineAt: 100, currentAt: 200,
  selectionState: "complete", capabilities: [row("card")],
});
const scoredCase = () => ({
  ...base(), capabilities: [
    row("transfers", observation("unrequested", false), observation("unrequested", true)),
    {
      alias: "card",
      baseline: {
        requested: true, status: "active", deadline: { state: "known", timestamp: 150 },
        requirements: { currentlyDue: list(["shared", "old"]), pastDue: list(), eventuallyDue: list(["shared"]), pendingVerification: list(["review"]) },
      },
      current: {
        requested: true, status: "inactive", deadline: { state: "known", timestamp: 250 },
        requirements: { currentlyDue: list(["shared", "new"]), pastDue: list(["shared"]), eventuallyDue: list(["shared"]), pendingVerification: list() },
      },
    },
  ],
});
// These expected literals are reasoned from the two supplied rows, not captured from the assessor.
const scoredCounts = {
  selectedCapabilities: 2, comparableStatusPairs: 2, changedStatusPairs: 1,
  comparableRequestPairs: 2, changedRequestPairs: 1, unknownStatuses: 0, unknownRequests: 0,
  activeGains: 0, activeLosses: 1, completeRequirementPairs: 8, incompleteRequirementPairs: 0,
  observedRequirementMemberships: 8, knownDeadlines: 2, absentDeadlines: 2, unknownDeadlines: 0,
  comparableDeadlinePairs: 1, changedDeadlinePairs: 1,
};
const scoredFindings = {
  scopeAlias: "sample", basis: "supplied_same_account_capability_observations", baselineAt: 100, currentAt: 200, selectionState: "complete",
  capabilities: [
    {
      alias: "card",
      baseline: {
        requested: true, status: "active", deadline: { state: "known", timestamp: 150 },
        requirements: {
          currentlyDue: { state: "complete", aliases: ["old", "shared"] },
          pastDue: { state: "complete", aliases: [] },
          eventuallyDue: { state: "complete", aliases: ["shared"] },
          pendingVerification: { state: "complete", aliases: ["review"] },
        },
      },
      current: {
        requested: true, status: "inactive", deadline: { state: "known", timestamp: 250 },
        requirements: {
          currentlyDue: { state: "complete", aliases: ["new", "shared"] },
          pastDue: { state: "complete", aliases: ["shared"] },
          eventuallyDue: { state: "complete", aliases: ["shared"] },
          pendingVerification: { state: "complete", aliases: [] },
        },
      },
      statusComparison: "changed", requestedComparison: "unchanged", activeTransition: "lost_active",
      baselineDeadline: { relation: "after_capture", secondsToDeadline: 50 },
      currentDeadline: { relation: "after_capture", secondsToDeadline: 50 },
      deadlineShiftSeconds: 100, deadlineComparison: "moved_later",
      requirementChanges: {
        currentlyDue: { comparable: true, added: ["new"], removed: ["old"], observedIntersectionCount: 1 },
        pastDue: { comparable: true, added: ["shared"], removed: [], observedIntersectionCount: 0 },
        eventuallyDue: { comparable: true, added: [], removed: [], observedIntersectionCount: 1 },
        pendingVerification: { comparable: true, added: [], removed: ["review"], observedIntersectionCount: 0 },
      },
    },
    {
      alias: "transfers",
      baseline: {
        requested: false, status: "unrequested", deadline: { state: "none" },
        requirements: {
          currentlyDue: { state: "complete", aliases: [] }, pastDue: { state: "complete", aliases: [] },
          eventuallyDue: { state: "complete", aliases: [] }, pendingVerification: { state: "complete", aliases: [] },
        },
      },
      current: {
        requested: true, status: "unrequested", deadline: { state: "none" },
        requirements: {
          currentlyDue: { state: "complete", aliases: [] }, pastDue: { state: "complete", aliases: [] },
          eventuallyDue: { state: "complete", aliases: [] }, pendingVerification: { state: "complete", aliases: [] },
        },
      },
      statusComparison: "unchanged", requestedComparison: "requested", activeTransition: "neither_active",
      baselineDeadline: { relation: "none", secondsToDeadline: null }, currentDeadline: { relation: "none", secondsToDeadline: null },
      deadlineShiftSeconds: null, deadlineComparison: "not_comparable",
      requirementChanges: {
        currentlyDue: { comparable: true, added: [], removed: [], observedIntersectionCount: 0 },
        pastDue: { comparable: true, added: [], removed: [], observedIntersectionCount: 0 },
        eventuallyDue: { comparable: true, added: [], removed: [], observedIntersectionCount: 0 },
        pendingVerification: { comparable: true, added: [], removed: [], observedIntersectionCount: 0 },
      },
    },
  ],
  counts: scoredCounts, statusPairCoverageFraction: 1, statusTransitionPercent: 50, hasIncompleteEvidence: false,
};
const scoredDecision = {
  verdict: "observed_capability_status_change", headline: "1 / 2 comparable supplied capability status pairs changed.",
  score: 50, score_semantics: "Changed / comparable known status pairs (%); descriptive change prevalence, not risk, readiness or payment availability.",
  confidence: 1, counts: scoredCounts,
  rationale: [
    "Statuses are compared independently of requested flags, requirement evidence and deadlines.",
    "Confidence is observed status-pair coverage, not statistical certainty; supplied completeness and provenance are unverified.",
  ],
};
const unscoredCase = () => ({
  ...base(), scopeAlias: "unknown_sample", selectionState: "partial", capabilities: [{
    alias: "card",
    baseline: {
      requested: false, status: "unknown", deadline: { state: "known", timestamp: 90 },
      requirements: { currentlyDue: list(["tax"]), pastDue: list([], "partial"), eventuallyDue: list([], "unavailable"), pendingVerification: list(["review"]) },
    },
    current: {
      requested: true, status: "unknown", deadline: { state: "known", timestamp: 200 },
      requirements: { currentlyDue: list(["new_tax"]), pastDue: list(["tax"]), eventuallyDue: list(["future"], "partial"), pendingVerification: list() },
    },
  }],
});
const unscoredFindings = {
  scopeAlias: "unknown_sample", basis: "supplied_same_account_capability_observations", baselineAt: 100, currentAt: 200, selectionState: "partial",
  capabilities: [{
    alias: "card",
    baseline: {
      requested: false, status: "unknown", deadline: { state: "known", timestamp: 90 },
      requirements: {
        currentlyDue: { state: "complete", aliases: ["tax"] }, pastDue: { state: "partial", aliases: [] },
        eventuallyDue: { state: "unavailable", aliases: [] }, pendingVerification: { state: "complete", aliases: ["review"] },
      },
    },
    current: {
      requested: true, status: "unknown", deadline: { state: "known", timestamp: 200 },
      requirements: {
        currentlyDue: { state: "complete", aliases: ["new_tax"] }, pastDue: { state: "complete", aliases: ["tax"] },
        eventuallyDue: { state: "partial", aliases: ["future"] }, pendingVerification: { state: "complete", aliases: [] },
      },
    },
    statusComparison: "both_unknown", requestedComparison: "requested", activeTransition: "unknown",
    baselineDeadline: { relation: "before_capture", secondsToDeadline: -10 }, currentDeadline: { relation: "at_capture", secondsToDeadline: 0 },
    deadlineShiftSeconds: 110, deadlineComparison: "moved_later",
    requirementChanges: {
      currentlyDue: { comparable: true, added: ["new_tax"], removed: ["tax"], observedIntersectionCount: 0 },
      pastDue: { comparable: false, added: null, removed: null, observedIntersectionCount: 0 },
      eventuallyDue: { comparable: false, added: null, removed: null, observedIntersectionCount: 0 },
      pendingVerification: { comparable: true, added: [], removed: ["review"], observedIntersectionCount: 0 },
    },
  }],
  counts: {
    selectedCapabilities: 1, comparableStatusPairs: 0, changedStatusPairs: 0,
    comparableRequestPairs: 1, changedRequestPairs: 1, unknownStatuses: 2, unknownRequests: 0,
    activeGains: 0, activeLosses: 0, completeRequirementPairs: 2, incompleteRequirementPairs: 2,
    observedRequirementMemberships: 5, knownDeadlines: 2, absentDeadlines: 0, unknownDeadlines: 0,
    comparableDeadlinePairs: 1, changedDeadlinePairs: 1,
  },
  statusPairCoverageFraction: 0, statusTransitionPercent: null, hasIncompleteEvidence: true,
};
const assessed = (raw: unknown = base()) => {
  const result = assessCapabilityRequirementTransition(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected a scored report");
  expect(prepareQualifiedEnvelope(TOOL, result.envelope, CapabilityRequirementTransitionFindings).ok).toBe(true);
  return result.envelope;
};
const findings = (raw: unknown) => {
  const result = assessCapabilityRequirementTransition(raw, now);
  return result.kind === "not_scored" ? result.findings : result.envelope.findings;
};
function permutations<T>(values: T[]): T[][] {
  return values.length ? values.flatMap((value, index) => permutations(values.filter((_, i) => i !== index)).map(tail => [value, ...tail])) : [[]];
}
function freeze(value: unknown): void {
  if (value !== null && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
}
function maximumCase(unscored: boolean) {
  const capabilities = Array.from({ length: 6 }, (_, index) => {
    const baseline = observation(unscored ? "unknown" : "inactive", null, { state: "known", timestamp: 4_102_444_800 });
    const current = observation("unrequested", false, { state: "known", timestamp: 1 });
    for (const key of keys) {
      baseline.requirements[key] = list([], "unavailable");
      current.requirements[key] = list([], "unavailable");
    }
    if (index === 0) for (const [keyIndex, key] of (["currentlyDue", "pendingVerification"] as const).entries()) {
      baseline.requirements[key] = list(Array.from({ length: 12 }, (_, item) => "b" + keyIndex + String(item).padStart(2, "0") + "x".repeat(44)));
      current.requirements[key] = list(Array.from({ length: 12 }, (_, item) => "c" + keyIndex + String(item).padStart(2, "0") + "x".repeat(44)));
    }
    return row("cap_" + index + "x".repeat(43), baseline, current);
  });
  return { ...base(), scopeAlias: "s".repeat(48), baselineAt: 1, currentAt: 4_102_444_800, capabilities };
}

describe("offline supplied capability requirement transitions", () => {
  it("matches independently reasoned full findings and every decision field", () => {
    const envelope = assessed(scoredCase());
    expect(envelope.findings).toEqual(scoredFindings);
    expect(envelope.decision).toEqual(scoredDecision);
    expect(envelope.degraded).toEqual([]);
    expect(envelope.next_actions).toEqual([]);
    expect(envelope.impact.affected_resources).toEqual(["card"]);
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.impact.estimated_cost_usd).toBeNull();
  });

  it("retains full independently reasoned unscored request, requirement and timing evidence", () => {
    expect(assessCapabilityRequirementTransition(unscoredCase(), now)).toEqual({
      kind: "not_scored", reason: "insufficient_evidence", findings: unscoredFindings,
    });
    expect(CapabilityRequirementTransitionFindings.parse(unscoredFindings)).toEqual(unscoredFindings);
  });

  it("compares every pair of known and unknown statuses without deriving requested state", () => {
    const statuses: Status[] = ["active", "inactive", "pending", "unrequested", "unknown"];
    const expected = [
      ["unchanged", "changed", "changed", "changed", "current_unknown"],
      ["changed", "unchanged", "changed", "changed", "current_unknown"],
      ["changed", "changed", "unchanged", "changed", "current_unknown"],
      ["changed", "changed", "changed", "unchanged", "current_unknown"],
      ["baseline_unknown", "baseline_unknown", "baseline_unknown", "baseline_unknown", "both_unknown"],
    ];
    for (const [i, before] of statuses.entries()) for (const [j, after] of statuses.entries()) {
      const result = assessCapabilityRequirementTransition({ ...base(), capabilities: [row("a", observation(before, false), observation(after, false))] }, now);
      const output = result.kind === "not_scored" ? result.findings : result.envelope.findings;
      expect(output.capabilities[0]!.statusComparison).toBe(expected[i]![j]);
      expect(output.capabilities[0]!.baseline.requested).toBe(false);
      expect(output.capabilities[0]!.current.requested).toBe(false);
      expect(output.statusTransitionPercent).toBe(i === 4 || j === 4 ? null : i === j ? 0 : 100);
    }
  });

  it("compares all request flag pairs independently even with no known statuses", () => {
    const states = [false, true, null];
    const expected = [
      ["unchanged", "requested", "current_unknown"],
      ["unrequested", "unchanged", "current_unknown"],
      ["baseline_unknown", "baseline_unknown", "both_unknown"],
    ];
    for (const [i, before] of states.entries()) for (const [j, after] of states.entries()) {
      const output = findings({ ...base(), capabilities: [row("a", observation("unknown", before), observation("unknown", after))] });
      expect(output.capabilities[0]!.requestedComparison).toBe(expected[i]![j]);
      expect(output.counts.comparableRequestPairs).toBe(i === 2 || j === 2 ? 0 : 1);
      expect(output.counts.changedRequestPairs).toBe(i < 2 && j < 2 && i !== j ? 1 : 0);
      expect(output.statusTransitionPercent).toBeNull();
    }
  });

  it("reports active gain, loss, continued activity, neither active and unknown separately", () => {
    const output = findings({ ...base(), capabilities: [
      row("a", observation("pending"), observation("active")), row("b", observation("active"), observation("inactive")),
      row("c", observation("active"), observation("active")), row("d", observation("unrequested"), observation("pending")),
      row("e", observation("active"), observation("unknown")),
    ] });
    expect(output.capabilities.map(value => value.activeTransition)).toEqual(["gained_active", "lost_active", "stayed_active", "neither_active", "unknown"]);
    expect(output.counts).toMatchObject({ comparableStatusPairs: 4, changedStatusPairs: 3, activeGains: 1, activeLosses: 1 });
    expect(output.statusTransitionPercent).toBe(75);
    expect(output.statusPairCoverageFraction).toBe(0.8);
  });

  it("uses known status pairs as the exact denominator and reports structural coverage", () => {
    const envelope = assessed({ ...base(), capabilities: [
      row("a", observation("inactive"), observation("active")), row("b"), row("c"),
      row("d", observation("unknown"), observation("inactive")), row("e", observation("pending"), observation("unknown")),
      row("f", observation("unknown"), observation("unknown")),
    ] });
    expect(envelope.decision).toMatchObject({ score: 33.33, confidence: 0.5, verdict: "partial_capability_observations" });
    expect(envelope.findings.counts).toMatchObject({ selectedCapabilities: 6, comparableStatusPairs: 3, changedStatusPairs: 1, unknownStatuses: 4 });
    expect(envelope.findings.statusPairCoverageFraction).toBe(0.5);
    expect(envelope.degraded[0]!.confidence_penalty).toBe(0.5);
  });

  it("does not label an unchanged inactive capability as blocked or unrequested", () => {
    const envelope = assessed({ ...base(), capabilities: [row("a", observation("inactive", true), observation("inactive", true))] });
    expect(envelope.decision).toMatchObject({ verdict: "observed_capability_status_stability", score: 0 });
    expect(envelope.findings.capabilities[0]).toMatchObject({ statusComparison: "unchanged", requestedComparison: "unchanged", activeTransition: "neither_active" });
    expect(envelope.impact.affected_resources).toEqual([]);
    expect(JSON.stringify(envelope)).not.toContain("blocked");
  });

  it("keeps empty selection unscored with null coverage rather than inventing zero-percent change", () => {
    expect(assessCapabilityRequirementTransition({ ...base(), capabilities: [] }, now)).toEqual({
      kind: "not_scored", reason: "insufficient_evidence", findings: {
        scopeAlias: "sample", basis: "supplied_same_account_capability_observations", baselineAt: 100, currentAt: 200,
        selectionState: "complete", capabilities: [],
        counts: {
          selectedCapabilities: 0, comparableStatusPairs: 0, changedStatusPairs: 0, comparableRequestPairs: 0, changedRequestPairs: 0,
          unknownStatuses: 0, unknownRequests: 0, activeGains: 0, activeLosses: 0, completeRequirementPairs: 0, incompleteRequirementPairs: 0,
          observedRequirementMemberships: 0, knownDeadlines: 0, absentDeadlines: 0, unknownDeadlines: 0, comparableDeadlinePairs: 0, changedDeadlinePairs: 0,
        },
        statusPairCoverageFraction: null, statusTransitionPercent: null, hasIncompleteEvidence: false,
      },
    });
  });

  it("marks partial selection as degraded without changing a measured status denominator", () => {
    const envelope = assessed({ ...scoredCase(), selectionState: "partial" });
    expect(envelope.decision).toMatchObject({ score: 50, confidence: 1, verdict: "partial_capability_observations" });
    expect(envelope.findings.hasIncompleteEvidence).toBe(true);
    expect(envelope.join.sources[0]!.status).toBe("degraded");
  });

  it("degrades unknown request, unknown deadline and each noncomplete requirement independently", () => {
    const mutations = [
      (value: ReturnType<typeof observation>) => { value.requested = null; },
      (value: ReturnType<typeof observation>) => { value.deadline = { state: "unknown" }; },
      ...keys.flatMap(key => (["partial", "unavailable"] as State[]).map(state =>
        (value: ReturnType<typeof observation>) => { value.requirements[key] = list([], state); })),
    ];
    for (const mutation of mutations) {
      const input = base(); mutation(input.capabilities[0]!.baseline);
      const envelope = assessed(input);
      expect(envelope.findings.hasIncompleteEvidence).toBe(true);
      expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_capability_observations" });
      expect(envelope.degraded).toHaveLength(1);
    }
  });

  it("distinguishes complete empty, partial empty and unavailable requirement evidence", () => {
    for (const state of ["complete", "partial", "unavailable"] as State[]) {
      const before = observation(), after = observation();
      before.requirements.currentlyDue = list([], state);
      after.requirements.currentlyDue = list(["tax"]);
      const output = findings({ ...base(), capabilities: [row("a", before, after)] });
      expect(output.capabilities[0]!.baseline.requirements.currentlyDue).toEqual({ state, aliases: [] });
      expect(output.capabilities[0]!.requirementChanges.currentlyDue).toEqual(state === "complete"
        ? { comparable: true, added: ["tax"], removed: [], observedIntersectionCount: 0 }
        : { comparable: false, added: null, removed: null, observedIntersectionCount: 0 });
    }
  });

  it("keeps observed intersection for partial lists while leaving additions and removals unknown", () => {
    const before = observation(), after = observation();
    before.requirements.pendingVerification = list(["review", "old"], "partial");
    after.requirements.pendingVerification = list(["review", "new"], "partial");
    const output = findings({ ...base(), capabilities: [row("a", before, after)] });
    expect(output.capabilities[0]!.requirementChanges.pendingVerification).toEqual({ comparable: false, added: null, removed: null, observedIntersectionCount: 1 });
    expect(output.counts).toMatchObject({ completeRequirementPairs: 3, incompleteRequirementPairs: 1, observedRequirementMemberships: 4 });
  });

  it("requires two complete lists for exact deltas across every list-state pair", () => {
    const states: State[] = ["complete", "partial", "unavailable"];
    for (const beforeState of states) for (const afterState of states) for (const key of keys) {
      const before = observation(), after = observation();
      before.requirements[key] = list(beforeState === "unavailable" ? [] : ["old"], beforeState);
      after.requirements[key] = list(afterState === "unavailable" ? [] : ["new"], afterState);
      const change = findings({ ...base(), capabilities: [row("a", before, after)] }).capabilities[0]!.requirementChanges[key];
      expect(change).toEqual(beforeState === "complete" && afterState === "complete"
        ? { comparable: true, added: ["new"], removed: ["old"], observedIntersectionCount: 0 }
        : { comparable: false, added: null, removed: null, observedIntersectionCount: 0 });
    }
  });

  it("preserves capability and category links for overlapping and inconsistent supplied memberships", () => {
    const first = row("a"), second = row("b");
    first.current.requirements.currentlyDue = list(["shared"]);
    first.current.requirements.pendingVerification = list(["shared"]);
    first.current.requirements.pastDue = list(["past_only"]);
    second.current.requirements.eventuallyDue = list(["shared"]);
    const output = findings({ ...base(), capabilities: [second, first] });
    expect(output.capabilities.map(value => value.current.requirements)).toEqual([
      { currentlyDue: { state: "complete", aliases: ["shared"] }, pastDue: { state: "complete", aliases: ["past_only"] }, eventuallyDue: { state: "complete", aliases: [] }, pendingVerification: { state: "complete", aliases: ["shared"] } },
      { currentlyDue: { state: "complete", aliases: [] }, pastDue: { state: "complete", aliases: [] }, eventuallyDue: { state: "complete", aliases: ["shared"] }, pendingVerification: { state: "complete", aliases: [] } },
    ]);
    expect(output.counts.observedRequirementMemberships).toBe(4);
    expect(output.statusTransitionPercent).toBe(0);
  });

  it("computes deadline distance before, at and after each own capture time", () => {
    const output = findings({ ...base(), capabilities: [
      row("a", observation("unknown", true, { state: "known", timestamp: 99 }), observation("unknown", true, { state: "known", timestamp: 199 })),
      row("b", observation("unknown", true, { state: "known", timestamp: 100 }), observation("unknown", true, { state: "known", timestamp: 200 })),
      row("c", observation("unknown", true, { state: "known", timestamp: 101 }), observation("unknown", true, { state: "known", timestamp: 201 })),
    ] });
    expect(output.capabilities.map(value => [value.baselineDeadline, value.currentDeadline])).toEqual([
      [{ relation: "before_capture", secondsToDeadline: -1 }, { relation: "before_capture", secondsToDeadline: -1 }],
      [{ relation: "at_capture", secondsToDeadline: 0 }, { relation: "at_capture", secondsToDeadline: 0 }],
      [{ relation: "after_capture", secondsToDeadline: 1 }, { relation: "after_capture", secondsToDeadline: 1 }],
    ]);
    expect(output.counts.comparableDeadlinePairs).toBe(3);
    expect(output.capabilities.map(value => value.deadlineShiftSeconds)).toEqual([100, 100, 100]);
    expect(output.statusTransitionPercent).toBeNull();
  });

  it("preserves known deadline shifts earlier, later and unchanged independently of request state", () => {
    const output = findings({ ...base(), capabilities: [
      row("a", observation("active", null, { state: "known", timestamp: 300 }), observation("active", null, { state: "known", timestamp: 250 })),
      row("b", observation("active", null, { state: "known", timestamp: 300 }), observation("active", null, { state: "known", timestamp: 300 })),
      row("c", observation("active", null, { state: "known", timestamp: 300 }), observation("active", null, { state: "known", timestamp: 350 })),
    ] });
    expect(output.capabilities.map(value => [value.deadlineComparison, value.deadlineShiftSeconds])).toEqual([["moved_earlier", -50], ["unchanged", 0], ["moved_later", 50]]);
    expect(output.counts).toMatchObject({ comparableRequestPairs: 0, comparableDeadlinePairs: 3, changedDeadlinePairs: 2, knownDeadlines: 6 });
  });

  it("keeps confirmed no deadline distinct from unknown and does not manufacture a timestamp pair", () => {
    const values: Deadline[] = [{ state: "known", timestamp: 150 }, { state: "none" }, { state: "unknown" }];
    const expectedRelations = ["after_capture", "none", "unknown"];
    for (const [i, before] of values.entries()) for (const [j, after] of values.entries()) {
      const output = findings({ ...base(), capabilities: [row("a", observation("active", true, before), observation("active", true, after))] });
      expect(output.capabilities[0]!.baselineDeadline.relation).toBe(expectedRelations[i]);
      expect(output.capabilities[0]!.currentDeadline.relation).toBe(j === 0 ? "before_capture" : expectedRelations[j]);
      expect(output.capabilities[0]!.deadlineShiftSeconds).toBe(i === 0 && j === 0 ? 0 : null);
      expect(output.hasIncompleteEvidence).toBe(i === 2 || j === 2);
    }
  });

  it("does not create past-due memberships from an elapsed deadline", () => {
    const before = observation("active", true, { state: "known", timestamp: 50 });
    const after = observation("active", true, { state: "known", timestamp: 50 });
    after.requirements.pendingVerification = list(["review"]);
    const output = findings({ ...base(), capabilities: [row("a", before, after)] });
    expect(output.capabilities[0]!.currentDeadline).toEqual({ relation: "before_capture", secondsToDeadline: -150 });
    expect(output.capabilities[0]!.current.requirements.pastDue.aliases).toEqual([]);
    expect(output.capabilities[0]!.requirementChanges.pastDue).toEqual({ comparable: true, added: [], removed: [], observedIntersectionCount: 0 });
    expect(output.capabilities[0]!.current.status).toBe("active");
  });

  it("is deterministic across all 216 row and requirement-order permutations", () => {
    const rows = [row("a", observation("active"), observation("inactive")), row("b", observation("pending"), observation("active")), row("c", observation("unrequested"), observation("unrequested"))];
    const canonical = structuredClone(rows);
    canonical[0]!.baseline.requirements.currentlyDue = list(["a", "b", "d"]);
    canonical[0]!.current.requirements.currentlyDue = list(["a", "c", "d"]);
    const expected = assessed({ ...base(), capabilities: canonical });
    expect(expected.findings.statusTransitionPercent).toBe(66.67);
    expect(expected.findings.capabilities[0]!.requirementChanges.currentlyDue).toEqual({ comparable: true, added: ["c"], removed: ["b"], observedIntersectionCount: 2 });
    let compared = 0;
    for (const ordering of permutations(rows)) for (const before of permutations(["b", "a", "d"])) for (const after of permutations(["d", "c", "a"])) {
      const capabilities = structuredClone(ordering);
      const selected = capabilities.find(value => value.alias === "a")!;
      selected.baseline.requirements.currentlyDue = list(before);
      selected.current.requirements.currentlyDue = list(after);
      const result = assessCapabilityRequirementTransition({ ...base(), capabilities }, now);
      expect(result.kind).toBe("validated_candidate");
      if (result.kind !== "validated_candidate") throw Error("Expected scored permutation");
      expect(result.envelope).toEqual(expected);
      compared++;
    }
    expect(compared).toBe(216);
  });

  it("does not mutate deeply frozen supplied observations", () => {
    const input = scoredCase(), before = JSON.stringify(input);
    freeze(input);
    expect(assessed(input).findings).toEqual(scoredFindings);
    expect(JSON.stringify(input)).toBe(before);
  });

  it("rejects unknown fields at every strict input level", () => {
    const input = base(), selected = input.capabilities[0]!;
    const invalid = [
      { ...input, apiKey: "unsupported" },
      { ...input, capabilities: [{ ...selected, accountId: "unsupported" }] },
      { ...input, capabilities: [{ ...selected, baseline: { ...selected.baseline, raw: true } }] },
      { ...input, capabilities: [{ ...selected, current: { ...selected.current, requirements: { ...selected.current.requirements, other: list() } } }] },
      { ...input, capabilities: [{ ...selected, baseline: { ...selected.baseline, requirements: { ...selected.baseline.requirements, currentlyDue: { ...list(), other: 1 } } } }] },
      { ...input, capabilities: [{ ...selected, current: { ...selected.current, deadline: { state: "known", timestamp: 150, other: 1 } } }] },
      { ...input, capabilities: [{ ...selected, current: { ...selected.current, deadline: { state: "none", timestamp: 150 } } }] },
      { ...input, capabilities: [{ ...selected, current: { ...selected.current, deadline: { state: "unknown", timestamp: 150 } } }] },
    ];
    for (const value of invalid) expect(CapabilityRequirementTransitionInput.safeParse(value).success).toBe(false);
  });

  it("requires explicit fields and rejects unsupported state values or coercions", () => {
    const input = base(), selected = input.capabilities[0]!;
    const invalid = [
      { ...input, basis: "raw_provider_response" }, { ...input, selectionState: "unavailable" },
      { ...input, currentAt: "200" }, { ...input, baselineAt: undefined },
      ...[undefined, "disabled", "restricted", "unrestricted_on_request", null].map(status => ({ ...input, capabilities: [{ ...selected, baseline: { ...selected.baseline, status } }] })),
      ...[undefined, "unknown", "true", 0].map(requested => ({ ...input, capabilities: [{ ...selected, current: { ...selected.current, requested } }] })),
      { ...input, capabilities: [{ ...selected, current: { ...selected.current, deadline: null } }] },
      { ...input, capabilities: [{ ...selected, current: { ...selected.current, deadline: { state: "known" } } }] },
      { ...input, capabilities: [{ ...selected, baseline: { ...selected.baseline, requirements: { ...selected.baseline.requirements, pendingVerification: undefined } } }] },
      { ...input, capabilities: [{ ...selected, baseline: { ...selected.baseline, requirements: { ...selected.baseline.requirements, currentlyDue: { aliases: [] } } } }] },
      { ...input, capabilities: [{ ...selected, baseline: { ...selected.baseline, requirements: { ...selected.baseline.requirements, currentlyDue: { state: "complete" } } } }] },
    ];
    for (const value of invalid) expect(CapabilityRequirementTransitionInput.safeParse(value).success).toBe(false);
  });

  it("rejects duplicate capability aliases and duplicate memberships within one list", () => {
    const input = base(), duplicate = row("a"); duplicate.current.requirements.currentlyDue = list(["tax", "tax"]);
    expect(CapabilityRequirementTransitionInput.safeParse({ ...input, capabilities: [input.capabilities[0], input.capabilities[0]] }).success).toBe(false);
    expect(CapabilityRequirementTransitionInput.safeParse({ ...input, capabilities: [duplicate] }).success).toBe(false);
  });

  it("rejects observed aliases on unavailable lists", () => {
    for (const key of keys) for (const point of ["baseline", "current"] as const) {
      const input = base(); input.capabilities[0]![point].requirements[key] = list(["observed"], "unavailable");
      expect(CapabilityRequirementTransitionInput.safeParse(input).success).toBe(false);
    }
  });

  it("accepts maximum alias length and rejects empty, non-ASCII and excessive aliases", () => {
    const input = base();
    expect(CapabilityRequirementTransitionInput.safeParse({ ...input, scopeAlias: "x".repeat(48) }).success).toBe(true);
    for (const alias of ["", "x".repeat(49), "with space", "company.tax_id", "é", "line\nbreak"]) {
      expect(CapabilityRequirementTransitionInput.safeParse({ ...input, scopeAlias: alias }).success).toBe(false);
      expect(CapabilityRequirementTransitionInput.safeParse({ ...input, capabilities: [row(alias)] }).success).toBe(false);
      const selected = row("a"); selected.baseline.requirements.pastDue = list([alias]);
      expect(CapabilityRequirementTransitionInput.safeParse({ ...input, capabilities: [selected] }).success).toBe(false);
    }
  });

  it("accepts timestamp endpoints and preserves extreme signed seconds exactly", () => {
    const input = { ...base(), baselineAt: 1, currentAt: 4_102_444_800, capabilities: [row("a",
      observation("active", true, { state: "known", timestamp: 4_102_444_800 }), observation("active", true, { state: "known", timestamp: 1 }))] };
    const selected = assessed(input).findings.capabilities[0]!;
    expect(selected.baselineDeadline).toEqual({ relation: "after_capture", secondsToDeadline: 4_102_444_799 });
    expect(selected.currentDeadline).toEqual({ relation: "before_capture", secondsToDeadline: -4_102_444_799 });
    expect(selected.deadlineShiftSeconds).toBe(-4_102_444_799);
  });

  it("rejects invalid epochs and non-increasing capture times", () => {
    for (const timestamp of [0, -1, 1.5, 4_102_444_801, NaN, Infinity]) {
      expect(CapabilityRequirementTransitionInput.safeParse({ ...base(), baselineAt: timestamp }).success).toBe(false);
      expect(CapabilityRequirementTransitionInput.safeParse({ ...base(), currentAt: timestamp }).success).toBe(false);
      const selected = row("a", observation("active", true, { state: "known", timestamp }));
      expect(CapabilityRequirementTransitionInput.safeParse({ ...base(), capabilities: [selected] }).success).toBe(false);
    }
    for (const currentAt of [99, 100]) expect(CapabilityRequirementTransitionInput.safeParse({ ...base(), currentAt }).success).toBe(false);
  });

  it("rejects seven capabilities, thirteen list memberships and forty-nine total memberships", () => {
    expect(CapabilityRequirementTransitionInput.safeParse({ ...base(), capabilities: Array.from({ length: 7 }, (_, i) => row("a" + i)) }).success).toBe(false);
    const tooManyInList = base(); tooManyInList.capabilities[0]!.baseline.requirements.currentlyDue = list(Array.from({ length: 13 }, (_, i) => "a" + i));
    expect(CapabilityRequirementTransitionInput.safeParse(tooManyInList).success).toBe(false);
    const tooManyTotal = maximumCase(false); tooManyTotal.capabilities[1]!.current.requirements.currentlyDue = list(["extra"]);
    expect(CapabilityRequirementTransitionInput.safeParse(tooManyTotal).success).toBe(false);
  });

  it("accepts twelve memberships per list while enforcing the aggregate limit", () => {
    const selected = row("a");
    selected.baseline.requirements.currentlyDue = list(Array.from({ length: 12 }, (_, i) => "a" + i));
    selected.current.requirements.currentlyDue = list(Array.from({ length: 12 }, (_, i) => "b" + i));
    const output = assessed({ ...base(), capabilities: [selected] }).findings;
    expect(output.counts.observedRequirementMemberships).toBe(24);
    expect(output.capabilities[0]!.requirementChanges.currentlyDue.added).toHaveLength(12);
    expect(output.capabilities[0]!.requirementChanges.currentlyDue.removed).toHaveLength(12);
  });

  it("validates findings strictly without silently dropping unexpected evidence", () => {
    expect(CapabilityRequirementTransitionFindings.safeParse({ ...scoredFindings, hidden: true }).success).toBe(false);
    const changed = structuredClone(scoredFindings);
    const first = changed.capabilities[0]!;
    expect(CapabilityRequirementTransitionFindings.safeParse({ ...changed, capabilities: [{ ...first, statusComparison: "blocked" }] }).success).toBe(false);
    expect(CapabilityRequirementTransitionFindings.safeParse({ ...changed, capabilities: [{ ...first, requirementChanges: { ...first.requirementChanges, currentlyDue: { ...first.requirementChanges.currentlyDue, discarded: true } } }] }).success).toBe(false);
  });

  it("prints and bounds the maximum scored payload before its publication gate", () => {
    const input = maximumCase(false), result = assessCapabilityRequirementTransition(input, now);
    if (result.kind !== "validated_candidate") throw Error("Expected scored maximum");
    const bytes = Buffer.byteLength(JSON.stringify(result.envelope));
    // providerCalls is a source-reviewed offline-import assertion, not network instrumentation.
    console.info("HUGR_INGRESS_CAPABILITY_FINDING " + JSON.stringify({ case: "max_scored", rows: 6, memberships: 48, inputBytes: Buffer.byteLength(JSON.stringify(input)), envelopeBytes: bytes, providerCalls: 0 }));
    expect(bytes).toBeLessThanOrEqual(20_000);
    const checked = prepareQualifiedEnvelope(TOOL, result.envelope, CapabilityRequirementTransitionFindings);
    expect(checked.ok).toBe(true);
    expect(result.envelope.findings.counts).toMatchObject({ selectedCapabilities: 6, comparableStatusPairs: 6, changedStatusPairs: 6, observedRequirementMemberships: 48, completeRequirementPairs: 2, incompleteRequirementPairs: 22 });
    expect(result.envelope.findings.capabilities).toHaveLength(6);
    expect(result.envelope.findings.capabilities.flatMap(value => keys.flatMap(key => [...(value.requirementChanges[key].added ?? []), ...(value.requirementChanges[key].removed ?? [])]))).toHaveLength(48);
    expect(result.envelope.impact.affected_resources).toHaveLength(6);
    expect(result.envelope.findings.capabilities.every(value => value.alias.length === 48)).toBe(true);
    expect(result.envelope.findings.capabilities.flatMap(value => [value.baseline, value.current]).every(value => keys.every(key => value.requirements[key].aliases.every(alias => alias.length === 48)))).toBe(true);
  });

  it("prints and bounds the maximum unscored evidence before findings validation", () => {
    const input = maximumCase(true), result = assessCapabilityRequirementTransition(input, now);
    if (result.kind !== "not_scored") throw Error("Expected unscored maximum");
    const evidence = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: result.findings };
    const bytes = Buffer.byteLength(JSON.stringify(evidence));
    console.info("HUGR_INGRESS_CAPABILITY_FINDING " + JSON.stringify({ case: "max_unscored", rows: 6, memberships: 48, inputBytes: Buffer.byteLength(JSON.stringify(input)), evidenceBytes: bytes, providerCalls: 0 }));
    expect(bytes).toBeLessThanOrEqual(20_000);
    expect(CapabilityRequirementTransitionFindings.parse(result.findings)).toEqual(result.findings);
    expect(result.findings.counts).toMatchObject({ selectedCapabilities: 6, comparableStatusPairs: 0, unknownStatuses: 6, observedRequirementMemberships: 48, completeRequirementPairs: 2, incompleteRequirementPairs: 22, comparableDeadlinePairs: 6 });
    expect(result.findings.capabilities.flatMap(value => keys.flatMap(key => [...(value.requirementChanges[key].added ?? []), ...(value.requirementChanges[key].removed ?? [])]))).toHaveLength(48);
    expect(result.findings.statusPairCoverageFraction).toBe(0);
    expect(result.findings.statusTransitionPercent).toBeNull();
  });
});
