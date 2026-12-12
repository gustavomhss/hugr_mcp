import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, ReleaseTargetReferenceInput, ReleaseTargetReferenceFindings, assessReleaseTargetReference } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", projectAlias: "project", capturedAt: 1000, basis: "supplied_release_target_references",
  releaseEnabled: true, releaseUpdatedAt: 950, currentStage: { state: "known", alias: "stage_b" },
  stages: { state: "complete", records: [
    { alias: "stage_c", target: { state: "unknown" }, trafficPercent: null, status: "pending" },
    { alias: "stage_b", target: { state: "known", alias: "dep_b" }, trafficPercent: 50, status: "active" },
    { alias: "stage_a", target: { state: "known", alias: "dep_a" }, trafficPercent: 100, status: "complete" },
  ] },
  aliases: { state: "complete", records: [
    { alias: "alias_c", target: { state: "known", alias: "dep_missing" }, createdAt: null },
    { alias: "alias_b", target: { state: "none" }, createdAt: 800 },
    { alias: "alias_a", target: { state: "known", alias: "dep_a" }, createdAt: 900 },
  ] },
  deployments: { state: "complete", records: [
    { requestedAlias: "dep_unused", outcome: "found", returnedAlias: "dep_unused", status: "ready", createdAt: 700 },
    { requestedAlias: "dep_b", outcome: "found", returnedAlias: "dep_wrong", status: "error", createdAt: 950 },
    { requestedAlias: "dep_absent", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", createdAt: null },
    { requestedAlias: "dep_a", outcome: "found", returnedAlias: "dep_a", status: "building", createdAt: 800 },
  ] },
});
const expectedCounts = {
  selectedStageReferences: 3, supportedStageReferences: 1, gapOrMismatchStageReferences: 1, unknownStageReferences: 1, determinateStageReferences: 2,
  selectedAliasReferences: 3, supportedAliasReferences: 1, gapOrMismatchAliasReferences: 1, unknownAliasReferences: 1, determinateAliasReferences: 2,
  selectedReferences: 6, supportedReferences: 2, gapOrMismatchReferences: 2, unknownReferences: 2, determinateReferences: 4,
  suppliedDeployments: 4, usedDeployments: 2, unusedDeployments: 2,
};
const expected = () => ({
  scopeAlias: "sample", projectAlias: "project", capturedAt: 1000, basis: "supplied_release_target_references",
  releaseEnabled: true, releaseUpdatedAt: 950, currentStage: { state: "known", alias: "stage_b" },
  stages: { state: "complete", records: [
    { alias: "stage_a", target: { state: "known", alias: "dep_a" }, trafficPercent: 100, status: "complete", deploymentIndex: 0, classification: "supported", reason: "identity_matched" },
    { alias: "stage_b", target: { state: "known", alias: "dep_b" }, trafficPercent: 50, status: "active", deploymentIndex: 2, classification: "gap_or_mismatch", reason: "identity_mismatch" },
    { alias: "stage_c", target: { state: "unknown" }, trafficPercent: null, status: "pending", deploymentIndex: null, classification: "unknown", reason: "reference_unknown" },
  ] },
  aliases: { state: "complete", records: [
    { alias: "alias_a", target: { state: "known", alias: "dep_a" }, createdAt: 900, deploymentIndex: 0, classification: "supported", reason: "identity_matched" },
    { alias: "alias_b", target: { state: "none" }, createdAt: 800, deploymentIndex: null, classification: "gap_or_mismatch", reason: "reference_absent" },
    { alias: "alias_c", target: { state: "known", alias: "dep_missing" }, createdAt: null, deploymentIndex: null, classification: "unknown", reason: "lookup_not_supplied" },
  ] },
  deployments: { state: "complete", records: [
    { requestedAlias: "dep_a", outcome: "found", returnedAlias: "dep_a", status: "building", createdAt: 800, stageIndexes: [0], aliasIndexes: [0] },
    { requestedAlias: "dep_absent", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", createdAt: null, stageIndexes: [], aliasIndexes: [] },
    { requestedAlias: "dep_b", outcome: "found", returnedAlias: "dep_wrong", status: "error", createdAt: 950, stageIndexes: [1], aliasIndexes: [] },
    { requestedAlias: "dep_unused", outcome: "found", returnedAlias: "dep_unused", status: "ready", createdAt: 700, stageIndexes: [], aliasIndexes: [] },
  ] },
  currentStageResolution: { stageIndex: 1, classification: "stage_observed", trafficPercent: 50 },
  counts: expectedCounts,
  coverage: { state: "partial", referenceResolutionFraction: 2 / 3 }, gapOrMismatchSharePercent: 50,
});
const known = () => ({
  ...base(), currentStage: { state: "known", alias: "stage_a" },
  stages: { state: "complete", records: [{ alias: "stage_a", target: { state: "known", alias: "dep_a" }, trafficPercent: 0, status: "active" }] },
  aliases: { state: "complete", records: [] },
  deployments: { state: "complete", records: [{ requestedAlias: "dep_a", outcome: "found", returnedAlias: "dep_a", status: "ready", createdAt: 800 }] },
});
function scored(raw: unknown = base()) {
  const result = assessReleaseTargetReference(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected determinate target references");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, ReleaseTargetReferenceFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}
function unscored(raw: unknown) {
  const result = assessReleaseTargetReference(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected unscored reference evidence");
  expect(ReleaseTargetReferenceFindings.safeParse(result.findings).success).toBe(true);
  return result;
}

describe(TOOL, () => {
  it("preserves complete handwritten target findings and separate family denominators", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, verdict: "partial_release_target_references", counts: expectedCounts });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius.operational_impact_known).toBe(false);
    expect(e.next_actions).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.join.sources).toEqual([
      { source: "supplied_release_metadata", status: "ok", records: 1 },
      { source: "supplied_stage_references", status: "degraded", records: 3 },
      { source: "supplied_alias_references", status: "degraded", records: 3 },
      { source: "supplied_deployment_lookups", status: "degraded", records: 4 },
    ]);
  });

  it("retains known current traffic, lifecycle metadata and unused deployment records without a score", () => {
    const input = base();
    input.stages.records = [
      { alias: "stage_c", target: { state: "unknown" }, trafficPercent: null, status: "pending" },
      { alias: "stage_b", target: { state: "unknown" }, trafficPercent: 50, status: "active" },
      { alias: "stage_a", target: { state: "known", alias: "dep_missing" }, trafficPercent: 100, status: "complete" },
    ];
    input.aliases.records = [
      { alias: "alias_c", target: { state: "known", alias: "dep_missing" }, createdAt: null },
      { alias: "alias_b", target: { state: "unknown" }, createdAt: 800 },
      { alias: "alias_a", target: { state: "unknown" }, createdAt: 900 },
    ];
    const findings = {
      ...expected(),
      stages: { state: "complete", records: [
        { alias: "stage_a", target: { state: "known", alias: "dep_missing" }, trafficPercent: 100, status: "complete", deploymentIndex: null, classification: "unknown", reason: "lookup_not_supplied" },
        { alias: "stage_b", target: { state: "unknown" }, trafficPercent: 50, status: "active", deploymentIndex: null, classification: "unknown", reason: "reference_unknown" },
        { alias: "stage_c", target: { state: "unknown" }, trafficPercent: null, status: "pending", deploymentIndex: null, classification: "unknown", reason: "reference_unknown" },
      ] },
      aliases: { state: "complete", records: [
        { alias: "alias_a", target: { state: "unknown" }, createdAt: 900, deploymentIndex: null, classification: "unknown", reason: "reference_unknown" },
        { alias: "alias_b", target: { state: "unknown" }, createdAt: 800, deploymentIndex: null, classification: "unknown", reason: "reference_unknown" },
        { alias: "alias_c", target: { state: "known", alias: "dep_missing" }, createdAt: null, deploymentIndex: null, classification: "unknown", reason: "lookup_not_supplied" },
      ] },
      deployments: { state: "complete", records: expected().deployments.records.map(r => ({ ...r, stageIndexes: [], aliasIndexes: [] })) },
      counts: {
        selectedStageReferences: 3, supportedStageReferences: 0, gapOrMismatchStageReferences: 0, unknownStageReferences: 3, determinateStageReferences: 0,
        selectedAliasReferences: 3, supportedAliasReferences: 0, gapOrMismatchAliasReferences: 0, unknownAliasReferences: 3, determinateAliasReferences: 0,
        selectedReferences: 6, supportedReferences: 0, gapOrMismatchReferences: 0, unknownReferences: 6, determinateReferences: 0,
        suppliedDeployments: 4, usedDeployments: 0, unusedDeployments: 4,
      },
      coverage: { state: "partial", referenceResolutionFraction: 0 }, gapOrMismatchSharePercent: null,
    };
    expect(unscored(input)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings });
  });

  it("joins only the requested deployment identity and retains mismatched returns as evidence", () => {
    const input = { ...known(),
      aliases: { state: "complete", records: [{ alias: "alias_returned", target: { state: "known", alias: "dep_wrong" }, createdAt: 900 }] },
      deployments: { state: "complete", records: [{ requestedAlias: "dep_a", outcome: "found", returnedAlias: "dep_wrong", status: "ready", createdAt: 800 }] },
    };
    const e = scored(input);
    expect(e.findings.stages.records[0]).toMatchObject({ deploymentIndex: 0, classification: "gap_or_mismatch", reason: "identity_mismatch" });
    expect(e.findings.aliases.records[0]).toMatchObject({ deploymentIndex: null, classification: "unknown", reason: "lookup_not_supplied" });
    expect(e.findings.deployments.records[0]).toMatchObject({ requestedAlias: "dep_a", returnedAlias: "dep_wrong", stageIndexes: [0], aliasIndexes: [] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5 });
  });

  it("counts each supplied stage and alias reference even when all share one deployment", () => {
    const e = scored({ ...known(),
      stages: { state: "complete", records: Array.from({ length: 6 }, (_, i) => ({ alias: "stage_" + i, target: { state: "known", alias: "dep_a" }, trafficPercent: 100, status: "complete" })) },
      aliases: { state: "complete", records: Array.from({ length: 6 }, (_, i) => ({ alias: "alias_" + i, target: { state: "known", alias: "dep_a" }, createdAt: 900 })) },
      currentStage: { state: "known", alias: "stage_0" },
    });
    expect(e.findings.counts).toMatchObject({ selectedStageReferences: 6, selectedAliasReferences: 6, selectedReferences: 12, supportedReferences: 12, determinateReferences: 12, suppliedDeployments: 1, usedDeployments: 1 });
    expect(e.findings.deployments.records[0]?.stageIndexes).toEqual([0, 1, 2, 3, 4, 5]);
    expect(e.findings.deployments.records[0]?.aliasIndexes).toEqual([0, 1, 2, 3, 4, 5]);
    expect(e.findings.currentStageResolution).toEqual({ stageIndex: 0, classification: "stage_observed", trafficPercent: 100 });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings).not.toHaveProperty("totalTrafficPercent");
  });

  it("keeps explicit absent references determinate while unknown references remain unscored", () => {
    for (const state of ["none", "unknown"]) {
      const input = { ...known(), stages: { state: "complete", records: [{ alias: "stage_a", target: { state }, trafficPercent: 0, status: "active" }] }, deployments: { state: "unavailable", records: [] } };
      if (state === "none") {
        const e = scored(input);
        expect(e.findings.stages.records[0]).toMatchObject({ deploymentIndex: null, classification: "gap_or_mismatch", reason: "reference_absent" });
        expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      } else expect(unscored(input).findings.stages.records[0]).toMatchObject({ classification: "unknown", reason: "reference_unknown" });
    }
  });

  it("distinguishes confirmed-absent deployment lookups from unknown outcomes", () => {
    const absent = { ...known(), deployments: { state: "complete", records: [{ requestedAlias: "dep_a", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", createdAt: null }] } };
    const e = scored(absent);
    expect(e.findings.stages.records[0]).toMatchObject({ deploymentIndex: 0, classification: "gap_or_mismatch", reason: "deployment_confirmed_absent" });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "release_target_reference_gaps" });
    expect(e.findings.coverage.state).toBe("complete");
    const unknown = unscored({ ...absent, deployments: { ...absent.deployments, records: [{ ...absent.deployments.records[0], outcome: "unknown" }] } });
    expect(unknown.findings.stages.records[0]).toMatchObject({ deploymentIndex: 0, classification: "unknown", reason: "lookup_unknown" });
    expect(unknown.findings.counts).toMatchObject({ usedDeployments: 1, determinateReferences: 0 });
  });

  it.each(["complete", "partial", "unavailable"] as const)("preserves missing target lookups under a %s deployment source", state => {
    const f = unscored({ ...known(), deployments: { state, records: [] } }).findings;
    expect(f.deployments).toEqual({ state, records: [] });
    expect(f.stages.records[0]).toMatchObject({ deploymentIndex: null, classification: "unknown", reason: state === "unavailable" ? "source_unavailable" : "lookup_not_supplied" });
    expect(f.currentStageResolution).toEqual({ stageIndex: 0, classification: "stage_observed", trafficPercent: 0 });
    expect(f.counts.gapOrMismatchReferences).toBe(0);
  });

  it.each(["complete", "partial", "unavailable"] as const)("resolves missing current stage separately under a %s stage source without zero traffic", state => {
    const e = scored({ ...known(), stages: { state, records: [] },
      aliases: { state: "complete", records: [{ alias: "stage_a", target: { state: "known", alias: "dep_a" }, createdAt: 900 }] },
    });
    expect(e.findings.currentStageResolution).toEqual({ stageIndex: null,
      classification: state === "complete" ? "not_in_supplied_configuration" : state === "partial" ? "observation_not_supplied" : "source_unavailable", trafficPercent: null });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_release_target_references" });
    expect(e.findings.counts).toMatchObject({ selectedStageReferences: 0, selectedAliasReferences: 1, determinateReferences: 1 });
  });

  it("retains absent and unknown current-stage references without changing target denominators", () => {
    for (const state of ["none", "unknown"]) {
      const e = scored({ ...known(), currentStage: { state } });
      expect(e.findings.currentStageResolution).toEqual({ stageIndex: null, classification: state === "none" ? "reference_absent" : "reference_unknown", trafficPercent: null });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.coverage.state).toBe(state === "none" ? "complete" : "partial");
    }
  });

  it("preserves observed zero and unknown traffic independently of current-stage identity", () => {
    for (const trafficPercent of [0, null, 0.25, 100]) {
      const input = known();
      const e = scored({ ...input, stages: { ...input.stages, records: [{ ...input.stages.records[0], trafficPercent }] } });
      expect(e.findings.currentStageResolution).toEqual({ stageIndex: 0, classification: "stage_observed", trafficPercent });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.coverage.state).toBe(trafficPercent === null ? "partial" : "complete");
    }
  });

  it.each(["ready", "building", "error", "other"])("treats a found matching identity with status %s as reference support only", status => {
    const input = known();
    const e = scored({ ...input, deployments: { state: "complete", records: [{ ...input.deployments.records[0], status }] } });
    expect(e.findings.stages.records[0]?.classification).toBe("supported");
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "supported_release_target_references" });
    expect(e.next_actions).toEqual([]);
    expect(e.findings).not.toHaveProperty("stableDeployment");
    expect(e.findings).not.toHaveProperty("productionAlias");
  });

  it("preserves false release flags and known timestamps without freshness or stability inference", () => {
    for (const timestamp of [1, 4_102_444_800]) {
      const input = known();
      const e = scored({ ...input, releaseEnabled: false, releaseUpdatedAt: timestamp,
        aliases: { state: "complete", records: [{ alias: "alias_a", target: { state: "known", alias: "dep_a" }, createdAt: timestamp }] },
        deployments: { state: "complete", records: [{ ...input.deployments.records[0], createdAt: timestamp }] },
      });
      expect(e.findings.releaseEnabled).toBe(false);
      expect(e.findings.releaseUpdatedAt).toBe(timestamp);
      expect(e.findings.aliases.records[0]?.createdAt).toBe(timestamp);
      expect(e.findings.deployments.records[0]?.createdAt).toBe(timestamp);
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.coverage.state).toBe("complete");
    }
  });

  it("degrades unknown independent metadata while retaining full reference confidence", () => {
    const input = known();
    for (const raw of [
      { ...input, releaseEnabled: null }, { ...input, releaseUpdatedAt: null },
      { ...input, stages: { state: "complete", records: [{ ...input.stages.records[0], status: "unknown" }] } },
      { ...input, aliases: { state: "complete", records: [{ alias: "alias_a", target: { state: "known", alias: "dep_a" }, createdAt: null }] } },
      { ...input, deployments: { state: "complete", records: [{ ...input.deployments.records[0], status: "unknown" }] } },
      { ...input, deployments: { state: "complete", records: [{ ...input.deployments.records[0], createdAt: null }] } },
    ]) {
      const e = scored(raw);
      expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_release_target_references" });
      expect(e.degraded[0]?.confidence_penalty).toBe(0);
    }
  });

  it("keeps unused unknown deployment metadata visible without affecting the reference denominator", () => {
    const input = known();
    for (const unused of [
      { requestedAlias: "unused", outcome: "unknown", returnedAlias: null, status: "unknown", createdAt: null },
      { requestedAlias: "unused", outcome: "found", returnedAlias: "unused", status: "unknown", createdAt: 900 },
      { requestedAlias: "unused", outcome: "found", returnedAlias: "unused", status: "ready", createdAt: null },
    ]) {
      const e = scored({ ...input, deployments: { state: "complete", records: [...input.deployments.records, unused] } });
      expect(e.findings.deployments.records[1]).toEqual({ ...unused, stageIndexes: [], aliasIndexes: [] });
      expect(e.findings.counts).toMatchObject({ selectedReferences: 1, determinateReferences: 1, usedDeployments: 1, unusedDeployments: 1 });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_release_target_references" });
      expect(e.join.sources[3]?.status).toBe("degraded");
    }
    const absent = scored({ ...input, deployments: { state: "complete", records: [...input.deployments.records,
      { requestedAlias: "unused", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", createdAt: null },
    ] } });
    expect(absent.findings.coverage.state).toBe("complete");
  });

  it("preserves known observations in partial sources without expanding selected populations", () => {
    const input = known();
    const e = scored({ ...input, stages: { ...input.stages, state: "partial" }, aliases: { state: "partial", records: [] }, deployments: { ...input.deployments, state: "partial" } });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_release_target_references" });
    expect(e.findings.counts).toMatchObject({ selectedStageReferences: 1, selectedAliasReferences: 0, selectedReferences: 1 });
    expect(e.join.sources.map(r => r.records)).toEqual([1, 1, 0, 1]);
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains empty %s reference collections and known independent deployments without a score", state => {
    const result = unscored({ ...known(), currentStage: { state: "none" }, stages: { state, records: [] }, aliases: { state, records: [] } });
    expect(result.findings.stages).toEqual({ state, records: [] });
    expect(result.findings.aliases).toEqual({ state, records: [] });
    expect(result.findings.coverage).toEqual({ state: state === "complete" ? "complete" : "partial", referenceResolutionFraction: null });
    expect(result.findings.deployments.records[0]).toMatchObject({ outcome: "found", status: "ready", createdAt: 800, stageIndexes: [], aliasIndexes: [] });
    expect(result.findings.gapOrMismatchSharePercent).toBeNull();
  });

  it("keeps stage and alias namespaces distinct and requires an explicit target reference", () => {
    const e = scored({ ...known(),
      stages: { state: "complete", records: [{ alias: "same", target: { state: "known", alias: "dep_a" }, trafficPercent: 10, status: "active" }] },
      aliases: { state: "complete", records: [{ alias: "same", target: { state: "unknown" }, createdAt: 900 }] },
      currentStage: { state: "known", alias: "dep_a" },
    });
    expect(e.findings.currentStageResolution).toEqual({ stageIndex: null, classification: "not_in_supplied_configuration", trafficPercent: null });
    expect(e.findings.aliases.records[0]).toMatchObject({ deploymentIndex: null, classification: "unknown", reason: "reference_unknown" });
    expect(e.decision).toMatchObject({ score: 0, confidence: 0.5 });
  });

  it("rejects contradictory deployment outcomes, unavailable collections and ambiguous identities", () => {
    const input = base();
    const d = input.deployments.records[3]!;
    for (const invalid of [
      { ...input, stages: { ...input.stages, state: "unavailable" } },
      { ...input, aliases: { ...input.aliases, state: "unavailable" } },
      { ...input, deployments: { ...input.deployments, state: "unavailable" } },
      { ...input, stages: { state: "complete", records: [input.stages.records[0], input.stages.records[0]] } },
      { ...input, aliases: { state: "complete", records: [input.aliases.records[0], input.aliases.records[0]] } },
      { ...input, deployments: { state: "complete", records: [d, { ...d, returnedAlias: "different" }] } },
      { ...input, deployments: { state: "complete", records: [{ ...d, returnedAlias: null }] } },
      { ...input, deployments: { state: "complete", records: [{ ...d, outcome: "confirmed_absent" }] } },
      { ...input, deployments: { state: "complete", records: [{ ...d, outcome: "unknown" }] } },
      { ...input, deployments: { state: "complete", records: [{ requestedAlias: "one", outcome: "confirmed_absent", returnedAlias: null, status: "ready", createdAt: null }] } },
      { ...input, deployments: { state: "complete", records: [{ requestedAlias: "one", outcome: "unknown", returnedAlias: null, status: "unknown", createdAt: 1000 }] } },
    ]) expect(ReleaseTargetReferenceInput.safeParse(invalid).success).toBe(false);
  });

  it("enforces every collection, alias, epoch and traffic bound without coercing raw data", () => {
    const input = known();
    for (const invalid of [
      { ...input, stages: { state: "complete", records: Array.from({ length: 7 }, (_, i) => ({ ...input.stages.records[0], alias: "s" + i })) } },
      { ...input, aliases: { state: "complete", records: Array.from({ length: 7 }, (_, i) => ({ alias: "a" + i, target: { state: "none" }, createdAt: 900 })) } },
      { ...input, deployments: { state: "complete", records: Array.from({ length: 13 }, (_, i) => ({ ...input.deployments.records[0], requestedAlias: "d" + i })) } },
    ]) expect(ReleaseTargetReferenceInput.safeParse(invalid).success).toBe(false);
    for (const alias of ["", "x".repeat(49), "a/b", "example.invalid", "a b", "é", "person@example.invalid", 1]) {
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, projectAlias: alias }).success).toBe(false);
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, currentStage: { state: "known", alias } }).success).toBe(false);
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, deployments: { state: "complete", records: [{ ...input.deployments.records[0], returnedAlias: alias }] } }).success).toBe(false);
    }
    for (const value of [0, -1, 1.5, 4_102_444_801, Infinity, Number.NaN, "1000", undefined]) {
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, capturedAt: value }).success).toBe(false);
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, releaseUpdatedAt: value }).success).toBe(false);
    }
    for (const value of [-1, 100.01, Infinity, Number.NaN, "50", undefined]) {
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, stages: { state: "complete", records: [{ ...input.stages.records[0], trafficPercent: value }] } }).success).toBe(false);
    }
  });

  it("rejects raw identifiers, URLs, commands, cross-variant fields and omitted observations", () => {
    const input = known();
    for (const field of ["deploymentId", "projectId", "url", "domain", "user", "token", "command", "commitSha", "config"]) {
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, [field]: "unsupported" }).success).toBe(false);
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, stages: { state: "complete", records: [{ ...input.stages.records[0], [field]: "unsupported" }] } }).success).toBe(false);
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, aliases: { state: "complete", records: [{ alias: "one", target: { state: "none" }, createdAt: 900, [field]: "unsupported" }] } }).success).toBe(false);
      expect(ReleaseTargetReferenceInput.safeParse({ ...input, deployments: { state: "complete", records: [{ ...input.deployments.records[0], [field]: "unsupported" }] } }).success).toBe(false);
    }
    for (const invalid of [
      { ...input, basis: "live_rollback" }, { ...input, releaseEnabled: "true" },
      { ...input, currentStage: { state: "none", alias: "hidden" } }, { ...input, currentStage: { state: "unknown", alias: "hidden" } },
      { ...input, stages: { state: "complete", records: [{ ...input.stages.records[0], target: { state: "known" } }] } },
      { ...input, stages: { state: "complete", records: [{ ...input.stages.records[0], status: undefined }] } },
      { ...input, deployments: { state: "complete", records: [{ ...input.deployments.records[0], createdAt: undefined }] } },
    ]) expect(ReleaseTargetReferenceInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects fabricated resolutions, reverse witnesses, family counts, coverage and ordering", () => {
    const f = expected();
    for (const key of Object.keys(f.counts) as (keyof typeof f.counts)[]) {
      expect(ReleaseTargetReferenceFindings.safeParse({ ...f, counts: { ...f.counts, [key]: f.counts[key] + 1 } }).success).toBe(false);
    }
    for (const invalid of [
      { ...f, stages: { ...f.stages, records: f.stages.records.map((r, i) => i === 1 ? { ...r, classification: "supported" } : r) } },
      { ...f, stages: { ...f.stages, records: f.stages.records.map((r, i) => i === 0 ? { ...r, deploymentIndex: 1 } : r) } },
      { ...f, stages: { ...f.stages, records: [...f.stages.records].reverse() } },
      { ...f, aliases: { ...f.aliases, records: f.aliases.records.map((r, i) => i === 2 ? { ...r, reason: "deployment_confirmed_absent" } : r) } },
      { ...f, aliases: { ...f.aliases, records: [...f.aliases.records].reverse() } },
      { ...f, deployments: { ...f.deployments, records: f.deployments.records.map((r, i) => i === 3 ? { ...r, stageIndexes: [2] } : r) } },
      { ...f, deployments: { ...f.deployments, records: f.deployments.records.map((r, i) => i === 0 ? { ...r, aliasIndexes: [] } : r) } },
      { ...f, deployments: { ...f.deployments, records: [...f.deployments.records].reverse() } },
      { ...f, currentStageResolution: { ...f.currentStageResolution, trafficPercent: 0 } },
      { ...f, currentStageResolution: { ...f.currentStageResolution, stageIndex: 0 } },
      { ...f, currentStageResolution: { stageIndex: null, classification: "not_in_supplied_configuration", trafficPercent: null } },
      { ...f, coverage: { state: "complete", referenceResolutionFraction: 2 / 3 } },
      { ...f, coverage: { state: "partial", referenceResolutionFraction: 1 } },
      { ...f, gapOrMismatchSharePercent: 100 }, { ...f, gapOrMismatchSharePercent: null },
      { ...f, deployments: { ...f.deployments, state: "unavailable" } }, { ...f, currentStage: { state: "unknown" } },
      { ...f, hidden: true },
    ]) expect(ReleaseTargetReferenceFindings.safeParse(invalid).success).toBe(false);
  });

  it("sorts deterministically without mutating input or tying findings to report generation time", () => {
    const input = base(), original = JSON.stringify(input), e = scored(input);
    expect(scored({ ...input, stages: { ...input.stages, records: [...input.stages.records].reverse() },
      aliases: { ...input.aliases, records: [...input.aliases.records].reverse() },
      deployments: { ...input.deployments, records: [...input.deployments.records].reverse() },
    })).toEqual(e);
    expect(JSON.stringify(input)).toBe(original);
    const later = assessReleaseTargetReference(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored reference evidence");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum collections and 48-character aliases in complete scored and unscored records", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const input = { ...base(), scopeAlias: "s".repeat(48), projectAlias: "p".repeat(48), capturedAt: 4_102_444_800,
      releaseEnabled: false, releaseUpdatedAt: 4_102_444_800, currentStage: { state: "known", alias: "c".repeat(48) },
      stages: { state: "complete", records: Array.from({ length: 6 }, (_, i) => ({ alias: alias("s", i), target: { state: "known", alias: alias("d", i) }, trafficPercent: 99.99999999999999, status: "complete" })) },
      aliases: { state: "complete", records: Array.from({ length: 6 }, (_, i) => ({ alias: alias("a", i), target: { state: "known", alias: alias("d", i + 6) }, createdAt: 4_102_444_800 })) },
      deployments: { state: "complete", records: Array.from({ length: 12 }, (_, i) => ({ requestedAlias: alias(i === 0 ? "d" : "u", i), outcome: "found", returnedAlias: alias("r", i), status: "building", createdAt: 4_102_444_800 })) },
    };
    const sparse = scored(input);
    const dense = scored({ ...input, deployments: { ...input.deployments, records: input.deployments.records.map((r, i) => ({ ...r, requestedAlias: alias("d", i) })) } });
    const unresolved = unscored({ ...input, deployments: { ...input.deployments, records: input.deployments.records.map((r, i) => ({ ...r, requestedAlias: alias("u", i) })) } });
    const record = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unresolved.findings };
    const sparseBytes = Buffer.byteLength(JSON.stringify(sparse), "utf8");
    const denseBytes = Buffer.byteLength(JSON.stringify(dense), "utf8");
    const unscoredBytes = Buffer.byteLength(JSON.stringify(record), "utf8");
    expect(Math.max(sparseBytes, denseBytes)).toBeLessThan(20_000);
    expect(unscoredBytes).toBeLessThan(20_000);
    for (const f of [sparse.findings, dense.findings, unresolved.findings]) {
      expect(f.stages.records).toHaveLength(6); expect(f.aliases.records).toHaveLength(6); expect(f.deployments.records).toHaveLength(12);
      expect(f.stages.records.every(r => r.alias.length === 48)).toBe(true);
      expect(f.aliases.records.every(r => r.alias.length === 48)).toBe(true);
      expect(f.deployments.records.every(r => r.requestedAlias.length === 48 && r.returnedAlias?.length === 48)).toBe(true);
      expect(f.currentStageResolution).toEqual({ stageIndex: null, classification: "not_in_supplied_configuration", trafficPercent: null });
    }
    expect(sparse.findings.counts).toMatchObject({ selectedReferences: 12, determinateReferences: 1, unknownReferences: 11, usedDeployments: 1, unusedDeployments: 11 });
    expect(dense.findings.counts).toMatchObject({ determinateReferences: 12, gapOrMismatchReferences: 12, usedDeployments: 12 });
    expect(unresolved.findings.counts).toMatchObject({ selectedReferences: 12, determinateReferences: 0, unusedDeployments: 12 });
    expect(unresolved.findings.deployments.records.every(r => r.status === "building" && r.createdAt === 4_102_444_800 && r.stageIndexes.length === 0 && r.aliasIndexes.length === 0)).toBe(true);
    console.info("HUGR_RELEASE_TARGET_REFERENCE_BOUND " + JSON.stringify({ tool: TOOL, stages: 6, aliases: 6, deployments: 12,
      inputBytes: Buffer.byteLength(JSON.stringify(input), "utf8"), sparseBytes, denseBytes, unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only" }));
  });
});
