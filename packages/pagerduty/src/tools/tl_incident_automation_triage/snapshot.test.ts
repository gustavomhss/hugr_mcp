import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessIncidentAutomationDefinition, IncidentAutomationDefinitionInput,
  IncidentAutomationDefinitionFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_explicit_service_associations",
  incidentAlias: "incident", incidentServiceAlias: "service",
  incidentSourceState: "complete", actionSourceState: "complete", workflowSourceState: "complete",
  recencyThresholdSeconds: 100,
  actions: [
    { alias: "action-unknown", serviceAliases: null, kind: "script", runnerAssignment: "unassigned", lastRunAt: null },
    { alias: "action-match", serviceAliases: ["service"], kind: "process_automation", runnerAssignment: "assigned", lastRunAt: 950 },
  ],
  workflows: [{ alias: "workflow-other", serviceAliases: ["other"], updatedAt: 800 }],
});
const expected = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_explicit_service_associations",
  incidentAlias: "incident", incidentServiceAlias: "service",
  incidentSourceState: "complete", actionSourceState: "complete", workflowSourceState: "complete",
  recencyThresholdSeconds: 100,
  actions: [
    { alias: "action-match", serviceAliases: ["service"], kind: "process_automation", runnerAssignment: "assigned", lastRunAt: 950, association: "matches", lastRunAgeSeconds: 50, recordedRunRecency: "within_threshold" },
    { alias: "action-unknown", serviceAliases: null, kind: "script", runnerAssignment: "unassigned", lastRunAt: null, association: "unknown", lastRunAgeSeconds: null, recordedRunRecency: "unknown" },
  ],
  workflows: [{ alias: "workflow-other", serviceAliases: ["other"], updatedAt: 800, association: "other", updateAgeSeconds: 200, definitionUpdateRecency: "older" }],
  counts: {
    selectedDefinitions: 3, comparableDefinitions: 2, matchingDefinitions: 1,
    otherDefinitions: 1, unknownAssociationDefinitions: 1, matchingActions: 1, matchingWorkflows: 0,
    matchingActionsRunnerAssigned: 1, matchingActionsRunnerUnassigned: 0, matchingActionsRunnerUnknown: 0,
    knownActionRunTimes: 1, knownWorkflowUpdateTimes: 1,
  },
  coverage: { state: "partial", comparableDefinitionFraction: 2 / 3 },
  matchedDefinitionSharePercent: 50,
});
const assess = (raw: unknown = base()) => {
  const r = assessIncidentAutomationDefinition(raw, now);
  if (r.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, r.envelope, IncidentAutomationDefinitionFindings);
  if (!checked.ok) throw Error(checked.reason);
  return r.envelope;
};
const unscored = (raw: unknown) => {
  const r = assessIncidentAutomationDefinition(raw, now);
  if (r.kind !== "not_scored") throw Error("expected unscored report");
  expect(r.reason).toBe("insufficient_evidence");
  expect(r).not.toHaveProperty("envelope");
  expect(IncidentAutomationDefinitionFindings.safeParse(r.findings).success).toBe(true);
  expect(r.findings.matchedDefinitionSharePercent).toBeNull();
  return r.findings;
};

describe(TOOL, () => {
  it("joins exact supplied service aliases and retains unmatched and unknown definitions", () => {
    const e = assess();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, verdict: "partial_automation_definition_association" });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.join.correlations).toEqual([]);
    expect(e.degraded).toHaveLength(1);
  });

  it("does not infer aliases from substrings or fall back to unrelated definitions", () => {
    const e = assess({ ...base(), actions: [], workflows: [
      { alias: "a", serviceAliases: ["my-service"], updatedAt: 900 },
      { alias: "b", serviceAliases: ["Service"], updatedAt: 900 },
      { alias: "c", serviceAliases: [], updatedAt: 900 },
    ] });
    expect(e.findings.workflows.map(r => r.association)).toEqual(["other", "other", "other"]);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_automation_definition_association" });
    expect(e.degraded).toEqual([]);
  });

  it("retains a known empty mapping separately from an unknown mapping", () => {
    const e = assess({ ...base(), actions: [], workflows: [
      { alias: "empty", serviceAliases: [], updatedAt: 950 },
      { alias: "unknown", serviceAliases: null, updatedAt: 950 },
    ] });
    expect(e.findings.workflows.map(r => [r.serviceAliases, r.association])).toEqual([[[], "other"], [null, "unknown"]]);
    expect(e.decision).toMatchObject({ score: 0, confidence: 0.5 });
  });

  it("counts a multi-service definition once and retains every explicit service association", () => {
    const e = assess({ ...base(), workflows: [], actions: [{ ...base().actions[1]!, serviceAliases: ["z", "service", "a"] }] });
    expect(e.findings.actions[0]?.serviceAliases).toEqual(["a", "service", "z"]);
    expect(e.findings.counts).toMatchObject({ selectedDefinitions: 1, comparableDefinitions: 1, matchingDefinitions: 1 });
    expect(e.decision.score).toBe(100);
  });

  it("reports runner assignment without treating it as execution readiness for any action kind", () => {
    for (const kind of ["process_automation", "script", "unknown"]) {
      const e = assess({ ...base(), workflows: [], actions: ["assigned", "unassigned", "unknown"].map(runnerAssignment => ({
        alias: runnerAssignment, serviceAliases: ["service"], kind, runnerAssignment, lastRunAt: 950,
      })) });
      expect(e.findings.counts).toMatchObject({ matchingActions: 3, matchingActionsRunnerAssigned: 1, matchingActionsRunnerUnassigned: 1, matchingActionsRunnerUnknown: 1 });
      expect(e.decision.score).toBe(100);
      expect(JSON.stringify(e.findings)).not.toContain("ready");
      expect(e.next_actions).toEqual([]);
    }
  });

  it("uses inclusive recency boundaries and distinguishes unknown timestamps", () => {
    const actions = [1000, 900, 899, null].map((lastRunAt, i) => ({ ...base().actions[1]!, alias: "a" + i, lastRunAt }));
    const workflows = [1000, 900, 899, null].map((updatedAt, i) => ({ alias: "w" + i, serviceAliases: ["service"], updatedAt }));
    const e = assess({ ...base(), actions, workflows });
    expect(e.findings.actions.map(r => [r.lastRunAgeSeconds, r.recordedRunRecency])).toEqual([[0, "within_threshold"], [100, "within_threshold"], [101, "older"], [null, "unknown"]]);
    expect(e.findings.workflows.map(r => [r.updateAgeSeconds, r.definitionUpdateRecency])).toEqual([[0, "within_threshold"], [100, "within_threshold"], [101, "older"], [null, "unknown"]]);
    expect(e.findings.counts).toMatchObject({ knownActionRunTimes: 3, knownWorkflowUpdateTimes: 3 });
  });

  it("retains metadata under unavailable incident context without scoring associations", () => {
    const f = unscored({ ...base(), incidentSourceState: "unavailable", incidentServiceAlias: null });
    expect(f.actions.map(r => r.association)).toEqual(["unknown", "unknown"]);
    expect(f.workflows[0]?.association).toBe("unknown");
    expect(f.actions[0]).toMatchObject({ runnerAssignment: "assigned", lastRunAt: 950, lastRunAgeSeconds: 50 });
    expect(f.workflows[0]).toMatchObject({ updatedAt: 800, updateAgeSeconds: 200 });
    expect(f.counts).toMatchObject({ selectedDefinitions: 3, comparableDefinitions: 0, unknownAssociationDefinitions: 3 });
    expect(f.coverage.comparableDefinitionFraction).toBe(0);
  });

  it("retains unknown incident service separately from an unavailable incident source", () => {
    const f = unscored({ ...base(), incidentServiceAlias: null });
    expect(f.incidentSourceState).toBe("complete");
    expect(f.incidentServiceAlias).toBeNull();
    expect(f.counts.comparableDefinitions).toBe(0);
  });

  it("retains complete empty, partial empty and unavailable sources as distinct unscored evidence", () => {
    for (const state of ["complete", "partial", "unavailable"]) {
      const f = unscored({ ...base(), actionSourceState: state, workflowSourceState: state, actions: [], workflows: [] });
      expect(f.actionSourceState).toBe(state);
      expect(f.workflowSourceState).toBe(state);
      expect(f.counts).toMatchObject({ selectedDefinitions: 0, comparableDefinitions: 0 });
      expect(f.coverage).toEqual({ state: state === "complete" ? "complete" : "partial", comparableDefinitionFraction: null });
    }
  });

  it("retains known comparisons from partial sources without claiming full source coverage", () => {
    const e = assess({ ...base(), actionSourceState: "partial", workflowSourceState: "unavailable", workflows: [], actions: [base().actions[1]!] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_automation_definition_association" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.findings.workflowSourceState).toBe("unavailable");
  });

  it("retains all-unknown definition associations without converting them to zero", () => {
    const f = unscored({ ...base(), actions: [base().actions[0]!], workflows: [{ ...base().workflows[0]!, serviceAliases: null }] });
    expect(f.counts).toMatchObject({ selectedDefinitions: 2, comparableDefinitions: 0, matchingDefinitions: 0 });
    expect(f.actions).toHaveLength(1);
    expect(f.workflows).toHaveLength(1);
  });

  it("rejects contradictory unavailable sources, duplicates and future timestamps", () => {
    for (const invalid of [
      { ...base(), incidentSourceState: "unavailable" },
      { ...base(), actionSourceState: "unavailable" },
      { ...base(), workflowSourceState: "unavailable" },
      { ...base(), actions: [base().actions[1]!, base().actions[1]!] },
      { ...base(), workflows: [base().workflows[0]!, base().workflows[0]!] },
      { ...base(), actions: [{ ...base().actions[1]!, serviceAliases: ["service", "service"] }] },
      { ...base(), workflows: [{ ...base().workflows[0]!, serviceAliases: ["other", "other"] }] },
      { ...base(), actions: [{ ...base().actions[1]!, lastRunAt: 1001 }] },
      { ...base(), workflows: [{ ...base().workflows[0]!, updatedAt: 1001 }] },
    ]) expect(IncidentAutomationDefinitionInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects unsupported provider payloads and invalid scalars at every level", () => {
    for (const invalid of [
      { ...base(), apiKey: "unsupported" }, { ...base(), scopeAlias: "unsafe name" },
      { ...base(), incidentAlias: "https://example.invalid" }, { ...base(), incidentServiceAlias: "x".repeat(49) },
      { ...base(), capturedAt: 0 }, { ...base(), capturedAt: 1.5 },
      { ...base(), capturedAt: Number.POSITIVE_INFINITY }, { ...base(), capturedAt: Number.NaN },
      { ...base(), capturedAt: 4_102_444_801 }, { ...base(), recencyThresholdSeconds: 0 },
      { ...base(), recencyThresholdSeconds: 0.5 }, { ...base(), recencyThresholdSeconds: 2_678_401 },
      { ...base(), basis: "name_substring" }, { ...base(), incidentSourceState: "unknown" },
      { ...base(), actions: [{ ...base().actions[1]!, script: "echo unwanted" }] },
      { ...base(), actions: [{ ...base().actions[1]!, kind: "webhook" }] },
      { ...base(), actions: [{ ...base().actions[1]!, runnerAssignment: "ready" }] },
      { ...base(), actions: [{ ...base().actions[1]!, lastRunAt: 0 }] },
      { ...base(), actions: [{ ...base().actions[1]!, serviceAliases: ["raw service"] }] },
      { ...base(), workflows: [{ ...base().workflows[0]!, executionStatus: "success" }] },
      { ...base(), workflows: [{ ...base().workflows[0]!, updatedAt: 10.1 }] },
      { ...base(), workflows: [{ alias: "w", updatedAt: null }] },
    ]) expect(IncidentAutomationDefinitionInput.safeParse(invalid).success).toBe(false);
  });

  it("enforces source cardinality and association limits", () => {
    for (const invalid of [
      { ...base(), actions: Array.from({ length: 13 }, (_, i) => ({ ...base().actions[1]!, alias: "a" + i })) },
      { ...base(), workflows: Array.from({ length: 13 }, (_, i) => ({ ...base().workflows[0]!, alias: "w" + i })) },
      { ...base(), actions: [{ ...base().actions[1]!, serviceAliases: ["a", "b", "c", "d", "e"] }] },
      { ...base(), workflows: [{ ...base().workflows[0]!, serviceAliases: ["a", "b", "c", "d", "e"] }] },
    ]) expect(IncidentAutomationDefinitionInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects fabricated derived relationship, recency, count and coverage claims", () => {
    const f = expected();
    expect(IncidentAutomationDefinitionFindings.safeParse(f).success).toBe(true);
    for (const invalid of [
      { ...f, extra: true },
      { ...f, actions: [{ ...f.actions[0]!, association: "other" }, f.actions[1]!] },
      { ...f, actions: [{ ...f.actions[0]!, lastRunAgeSeconds: 49 }, f.actions[1]!] },
      { ...f, actions: [{ ...f.actions[0]!, recordedRunRecency: "older" }, f.actions[1]!] },
      { ...f, workflows: [{ ...f.workflows[0]!, updateAgeSeconds: null }] },
      { ...f, workflows: [{ ...f.workflows[0]!, definitionUpdateRecency: "within_threshold" }] },
      { ...f, counts: { ...f.counts, matchingActionsRunnerAssigned: 2 } },
      { ...f, counts: { ...f.counts, comparableDefinitions: 3 } },
      { ...f, coverage: { ...f.coverage, comparableDefinitionFraction: 1 } },
      { ...f, coverage: { ...f.coverage, state: "complete" } },
      { ...f, matchedDefinitionSharePercent: 33.33 },
      { ...f, matchedDefinitionSharePercent: null },
      { ...f, actionSourceState: "unavailable" },
      { ...f, actions: [f.actions[1]!, f.actions[0]!] },
    ]) expect(IncidentAutomationDefinitionFindings.safeParse(invalid).success).toBe(false);
  });

  it("sorts input observations deterministically without mutation", () => {
    const s = { ...base(), workflows: [{ ...base().workflows[0]!, serviceAliases: ["z", "a", "other"] }] };
    const original = structuredClone(s);
    expect(assess({ ...s, actions: [...s.actions].reverse(), workflows: s.workflows.map(r => ({ ...r, serviceAliases: [...r.serviceAliases].reverse() })) })).toEqual(assess(s));
    expect(s).toEqual(original);
  });

  it("retains maximum-bound observations under both canonical payload limits", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const aliases = Array.from({ length: 4 }, (_, i) => alias("s", i));
    const s = {
      ...base(), scopeAlias: "s".repeat(48), incidentAlias: "i".repeat(48), incidentServiceAlias: aliases[0]!,
      capturedAt: 4_102_444_800, recencyThresholdSeconds: 2_678_400,
      actions: Array.from({ length: 12 }, (_, i) => ({ alias: alias("a", i), serviceAliases: aliases, kind: "process_automation", runnerAssignment: "unassigned", lastRunAt: 1 })),
      workflows: Array.from({ length: 12 }, (_, i) => ({ alias: alias("w", i), serviceAliases: aliases, updatedAt: 1 })),
    };
    const e = assess(s);
    expect(e.findings.actions).toHaveLength(12);
    expect(e.findings.workflows).toHaveLength(12);
    expect(e.findings.counts).toMatchObject({ selectedDefinitions: 24, matchingDefinitions: 24 });
    const checked = prepareQualifiedEnvelope(TOOL, e, IncidentAutomationDefinitionFindings);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    const u = unscored({ ...s, incidentServiceAlias: null, incidentSourceState: "unavailable" });
    expect(u.actions).toHaveLength(12);
    expect(u.workflows).toHaveLength(12);
    const unscoredBytes = new TextEncoder().encode(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: u })).byteLength;
    expect(unscoredBytes).toBeLessThan(20_000);
    console.log("HUGR_PD_AUTOMATION_DEFINITIONS " + JSON.stringify({ tool: TOOL, qualifiedBytes: checked.utf8Bytes, unscoredBytes, providerCalls: 0, providerCallsBasis: "source-reviewed; not an instrumented network trace" }));
  });
});
