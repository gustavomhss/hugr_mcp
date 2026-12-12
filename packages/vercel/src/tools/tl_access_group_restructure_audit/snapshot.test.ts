import { describe, expect, it } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  AccessGroupAssignmentComparisonInput, AccessGroupAssignmentComparisonFindings,
  assessAccessGroupAssignmentComparison, TOOL,
  type AccessGroupAssignmentComparisonInputValue,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): AccessGroupAssignmentComparisonInputValue => ({
  scopeAlias: "team_a", capturedAt: 500, basis: "supplied_same_team_access_group_assignments",
  sourceGroupAlias: "group_source", targetGroupAlias: "group_target",
  source: {
    members: { state: "complete", records: [
      { alias: "member_a", roleAlias: "role_view" },
      { alias: "member_b", roleAlias: "role_edit" },
      { alias: "member_c", roleAlias: null },
    ] },
    projects: { state: "complete", records: [
      { alias: "project_a", roleAlias: "role_view" },
      { alias: "project_b", roleAlias: "role_edit" },
    ] },
  },
  target: {
    members: { state: "partial", records: [
      { alias: "member_a", roleAlias: "role_view" },
      { alias: "member_b", roleAlias: "role_view" },
      { alias: "member_d", roleAlias: "role_view" },
    ] },
    projects: { state: "complete", records: [
      { alias: "project_a", roleAlias: "role_view" },
      { alias: "project_c", roleAlias: "role_view" },
    ] },
  },
});

const expectedComparisons = {
  members: [
    { alias: "member_a", sourcePresence: "present", targetPresence: "present", sourceRoleAlias: "role_view", targetRoleAlias: "role_view", relation: "same_role", reason: "known_role_labels" },
    { alias: "member_b", sourcePresence: "present", targetPresence: "present", sourceRoleAlias: "role_edit", targetRoleAlias: "role_view", relation: "different_role", reason: "known_role_labels" },
    { alias: "member_c", sourcePresence: "present", targetPresence: "unknown", sourceRoleAlias: null, targetRoleAlias: null, relation: "inconclusive", reason: "missing_membership_observation" },
    { alias: "member_d", sourcePresence: "absent", targetPresence: "present", sourceRoleAlias: null, targetRoleAlias: "role_view", relation: "target_only", reason: "absent_from_complete_source" },
  ],
  projects: [
    { alias: "project_a", sourcePresence: "present", targetPresence: "present", sourceRoleAlias: "role_view", targetRoleAlias: "role_view", relation: "same_role", reason: "known_role_labels" },
    { alias: "project_b", sourcePresence: "present", targetPresence: "absent", sourceRoleAlias: "role_edit", targetRoleAlias: null, relation: "source_only", reason: "absent_from_complete_target" },
    { alias: "project_c", sourcePresence: "absent", targetPresence: "present", sourceRoleAlias: null, targetRoleAlias: "role_view", relation: "target_only", reason: "absent_from_complete_source" },
  ],
};

function findings(raw: unknown = base()) {
  const report = assessAccessGroupAssignmentComparison(raw, now);
  return report.kind === "not_scored" ? report.findings : report.envelope.findings;
}

function scored(raw: unknown = base()) {
  const report = assessAccessGroupAssignmentComparison(raw, now);
  if (report.kind !== "validated_candidate") throw Error("Expected scored comparison");
  const checked = prepareQualifiedEnvelope(TOOL, report.envelope, AccessGroupAssignmentComparisonFindings);
  if (!checked.ok) throw Error(checked.reason);
  return report.envelope;
}

describe("offline access-group assignment comparison", () => {
  it("retains the exact supplied lists and unions with separate known differences and unknowns", () => {
    const envelope = scored();
    expect(envelope.findings).toEqual({
      ...base(), comparisons: expectedComparisons,
      counts: { memberRows: 4, projectRows: 3, observedRows: 7, comparable: 6, sameRole: 2, differentRole: 1, sourceOnly: 1, targetOnly: 2, inconclusive: 1 },
      differenceSharePercent: 66.67, comparisonFraction: 6 / 7,
    });
    expect(envelope.decision).toMatchObject({ score: 66.67, confidence: 6 / 7, verdict: "partial_group_assignment_comparison" });
    expect(envelope.impact.affected_resources).toEqual(["members:member_b", "members:member_d", "projects:project_b", "projects:project_c"]);
    expect(envelope.join.sources).toEqual([
      { source: "source_members", status: "ok", records: 3 },
      { source: "source_projects", status: "ok", records: 2 },
      { source: "target_members", status: "degraded", records: 3 },
      { source: "target_projects", status: "ok", records: 2 },
    ]);
  });

  it("distinguishes confirmed source-only rows from missing partial or unavailable target observations", () => {
    const input = base();
    input.target.members = { state: "complete", records: [] };
    const complete = findings(input).comparisons.members;
    expect(complete.map(r => r.relation)).toEqual(["source_only", "source_only", "source_only"]);
    expect(complete[2]).toMatchObject({ sourceRoleAlias: null, targetPresence: "absent", reason: "absent_from_complete_target" });
    for (const state of ["partial", "unavailable"] as const) {
      const partial = findings({ ...input, target: { ...input.target, members: { state, records: [] } } });
      expect(partial.comparisons.members.every(r => r.relation === "inconclusive" && r.targetPresence === "unknown")).toBe(true);
      expect(partial.counts.comparable).toBe(3);
    }
  });

  it("does not prove target-only membership from an incomplete source list", () => {
    const input = base();
    input.source.members.state = "partial";
    expect(findings(input).comparisons.members[3]).toMatchObject({ sourcePresence: "unknown", relation: "inconclusive", reason: "missing_membership_observation" });
    expect(findings(input).counts).toMatchObject({ comparable: 5, inconclusive: 2, targetOnly: 1 });
  });

  it("compares known pairs even when the list is partial without claiming unseen coverage", () => {
    const input = base();
    for (const side of [input.source, input.target]) {
      for (const kind of ["members", "projects"] as const) side[kind].state = "partial";
    }
    const envelope = scored(input);
    expect(envelope.findings.counts).toMatchObject({ comparable: 3, inconclusive: 4, sameRole: 2, differentRole: 1 });
    expect(envelope.decision).toMatchObject({ score: 33.33, confidence: 3 / 7 });
    expect(envelope.degraded).toHaveLength(1);
  });

  it("keeps paired unknown roles inconclusive, including two null labels", () => {
    const input = base();
    input.source.members.records = [{ alias: "member_a", roleAlias: null }];
    input.target.members.records = [{ alias: "member_a", roleAlias: null }];
    const row = findings(input).comparisons.members[0];
    expect(row).toMatchObject({ sourcePresence: "present", targetPresence: "present", relation: "inconclusive", reason: "unknown_role_label" });
    input.source.members.records[0]!.roleAlias = "known_role";
    expect(findings(input).comparisons.members[0]).toMatchObject({ relation: "inconclusive", reason: "unknown_role_label" });
  });

  it("uses exact role labels without inferring hierarchy or effective access", () => {
    const input = base();
    input.source.members.records = [{ alias: "a", roleAlias: "admin" }];
    input.target.members = { state: "complete", records: [{ alias: "a", roleAlias: "Admin" }] };
    input.source.projects.records = [];
    input.target.projects.records = [];
    const envelope = scored(input);
    expect(envelope.findings.comparisons.members[0]).toMatchObject({ relation: "different_role" });
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_group_assignment_differences" });
    expect(envelope.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(envelope.impact.estimated_cost_usd).toBeNull();
    expect(envelope.join.edges).toEqual([]);
    expect(envelope.onset.detected).toBe(false);
    expect(envelope.memory.persisted).toBe(false);
    expect(envelope.next_actions).toEqual([]);
  });

  it("allows the same alias in the separate member/project namespaces without merging assignments", () => {
    const input = base();
    input.source.members.records = [{ alias: "shared", roleAlias: "member_role" }];
    input.target.members = { state: "complete", records: [] };
    input.source.projects.records = [{ alias: "shared", roleAlias: "project_role" }];
    input.target.projects.records = [];
    const envelope = scored(input);
    expect(envelope.findings.counts).toMatchObject({ observedRows: 2, sourceOnly: 2, comparable: 2 });
    expect(envelope.impact.affected_resources).toEqual(["members:shared", "projects:shared"]);
  });

  it("returns a scored zero for known equality and unscored evidence for known empty lists", () => {
    const input = base();
    input.target = structuredClone(input.source);
    input.source.members.records[2]!.roleAlias = "role_view";
    input.target.members.records[2]!.roleAlias = "role_view";
    const envelope = scored(input);
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_group_assignments_match" });
    expect(envelope.degraded).toEqual([]);
    expect(envelope.impact.affected_resources).toEqual([]);
    for (const side of [input.source, input.target]) {
      for (const kind of ["members", "projects"] as const) side[kind].records = [];
    }
    const report = assessAccessGroupAssignmentComparison(input, now);
    expect(report.kind).toBe("not_scored");
    expect(findings(input)).toEqual({
      ...input, comparisons: { members: [], projects: [] },
      counts: { memberRows: 0, projectRows: 0, observedRows: 0, comparable: 0, sameRole: 0, differentRole: 0, sourceOnly: 0, targetOnly: 0, inconclusive: 0 },
      differenceSharePercent: null, comparisonFraction: null,
    });
  });

  it("retains all unscored known witnesses and differentiates unavailable from empty complete observations", () => {
    const input = base();
    input.target = { members: { state: "unavailable", records: [] }, projects: { state: "partial", records: [] } };
    const report = assessAccessGroupAssignmentComparison(input, now);
    expect(report.kind).toBe("not_scored");
    if (report.kind !== "not_scored") throw Error("Expected unscored comparison");
    expect(report).not.toHaveProperty("envelope");
    expect(report.findings.source).toEqual(input.source);
    expect(report.findings.target).toEqual(input.target);
    expect(report.findings.comparisons.members).toHaveLength(3);
    expect(report.findings.comparisons.projects).toHaveLength(2);
    expect(report.findings.counts).toMatchObject({ observedRows: 5, comparable: 0, inconclusive: 5 });
    expect(report.findings.comparisonFraction).toBe(0);
    expect(report.findings.differenceSharePercent).toBeNull();
    expect(AccessGroupAssignmentComparisonFindings.parse(JSON.parse(JSON.stringify(report.findings)))).toEqual(report.findings);
    const complete = findings({ ...input, target: { members: { state: "complete", records: [] }, projects: { state: "complete", records: [] } } });
    expect(complete.counts.sourceOnly).toBe(5);
    expect(complete.differenceSharePercent).toBe(100);
  });

  it("is deterministic under input ordering and does not mutate supplied observations", () => {
    const input = base();
    const expected = scored(input);
    const before = structuredClone(input);
    for (const side of [input.source, input.target]) {
      for (const kind of ["members", "projects"] as const) side[kind].records.reverse();
    }
    const reversed = structuredClone(input);
    expect(scored(input)).toEqual(expected);
    expect(input).toEqual(reversed);
    expect(expected.findings.source).toEqual(before.source);
  });

  it("reports partial collection state even when every observed row is comparable", () => {
    const input = base();
    input.target = structuredClone(input.source);
    input.source.members.records[2]!.roleAlias = "role_view";
    input.target.members.records[2]!.roleAlias = "role_view";
    input.target.projects.state = "partial";
    const envelope = scored(input);
    expect(envelope.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_group_assignment_comparison" });
    expect(envelope.degraded[0]!.confidence_penalty).toBe(0);
  });

  it("rejects equal group aliases, duplicate list aliases and unavailable sources containing observations", () => {
    const input = base();
    expect(AccessGroupAssignmentComparisonInput.safeParse({ ...input, targetGroupAlias: input.sourceGroupAlias }).success).toBe(false);
    for (const side of ["source", "target"] as const) {
      for (const kind of ["members", "projects"] as const) {
        const duplicate = structuredClone(input);
        duplicate[side][kind].records.push({ ...duplicate[side][kind].records[0]! });
        expect(AccessGroupAssignmentComparisonInput.safeParse(duplicate).success).toBe(false);
        const unavailable = structuredClone(input);
        unavailable[side][kind].state = "unavailable";
        expect(AccessGroupAssignmentComparisonInput.safeParse(unavailable).success).toBe(false);
      }
    }
  });

  it("rejects unknown fields, malformed aliases, omitted roles, raw identities and unsupported bounds", () => {
    const input = base();
    for (const invalid of [
      { ...input, teamId: "team_actual" },
      { ...input, scopeAlias: "team/raw" },
      { ...input, basis: "live_access_groups" },
      { ...input, capturedAt: 0 },
      { ...input, capturedAt: 2.5 },
      { ...input, capturedAt: 4_102_444_801 },
      { ...input, sourceGroupAlias: "g".repeat(49) },
      { ...input, source: { ...input.source, teamId: "team_actual" } },
      { ...input, source: { ...input.source, members: { state: "stale", records: [] } } },
      { ...input, source: { ...input.source, members: { state: "complete", records: [{ alias: "a" }] } } },
      { ...input, source: { ...input.source, members: { state: "complete", records: [{ alias: "a", roleAlias: "role", email: "a@example.test" }] } } },
      { ...input, source: { ...input.source, members: { state: "complete", records: [{ alias: "a@example.test", roleAlias: "role" }] } } },
      { ...input, source: { ...input.source, members: { state: "complete", records: [{ alias: "a", roleAlias: "read:write" }] } } },
    ]) {
      expect(AccessGroupAssignmentComparisonInput.safeParse(invalid).success).toBe(false);
      expect(() => assessAccessGroupAssignmentComparison(invalid, now)).toThrow();
    }
    for (const side of ["source", "target"] as const) {
      for (const kind of ["members", "projects"] as const) {
        const overflow = structuredClone(input);
        overflow[side][kind].records = Array.from({ length: 9 }, (_, i) => ({ alias: `alias_${i}`, roleAlias: "role" }));
        expect(AccessGroupAssignmentComparisonInput.safeParse(overflow).success).toBe(false);
      }
    }
  });

  it("rejects fabricated counts, scores, union witnesses, ordering or omitted evidence", () => {
    const original = findings();
    const bad = (edit: (value: typeof original) => void) => {
      const value = structuredClone(original);
      edit(value);
      expect(AccessGroupAssignmentComparisonFindings.safeParse(value).success).toBe(false);
    };
    bad(v => { v.counts.comparable = 7; });
    bad(v => { v.counts.sourceOnly = 2; });
    bad(v => { v.differenceSharePercent = 100; });
    bad(v => { v.comparisonFraction = 1; });
    bad(v => { v.comparisons.members[2]!.targetPresence = "absent"; });
    bad(v => { v.comparisons.members[0]!.relation = "different_role"; });
    bad(v => { v.comparisons.members[1]!.sourceRoleAlias = "role_view"; });
    bad(v => { v.comparisons.members[3]!.reason = "missing_membership_observation"; });
    bad(v => { v.comparisons.members.reverse(); });
    bad(v => { v.source.members.records.reverse(); });
    bad(v => { v.comparisons.projects.pop(); });
    bad(v => { v.source.members.records.pop(); });
    bad(v => { v.targetGroupAlias = v.sourceGroupAlias; });
    bad(v => { v.source.members.state = "unavailable"; });
    expect(AccessGroupAssignmentComparisonFindings.safeParse({ ...original, rawMembership: [] }).success).toBe(false);
  });

  it("keeps maximum-cardinality maximum-alias scored and unscored payloads below 20,000 UTF-8 bytes", () => {
    const alias = (prefix: string, i: number) => `${prefix}${String(i).padStart(2, "0")}${"x".repeat(45)}`;
    const records = (prefix: string) => Array.from({ length: 8 }, (_, i) => ({ alias: alias(prefix, i), roleAlias: alias("r", i) }));
    const input: AccessGroupAssignmentComparisonInputValue = {
      ...base(), scopeAlias: "s".repeat(48), sourceGroupAlias: "a".repeat(48), targetGroupAlias: "b".repeat(48), capturedAt: 4_102_444_800,
      source: { members: { state: "complete", records: records("m") }, projects: { state: "complete", records: records("p") } },
      target: { members: { state: "complete", records: records("n") }, projects: { state: "complete", records: records("q") } },
    };
    const envelope = scored(input);
    const checked = prepareQualifiedEnvelope(TOOL, envelope, AccessGroupAssignmentComparisonFindings, 20_000);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    expect(envelope.findings.counts).toMatchObject({ observedRows: 32, comparable: 32, sourceOnly: 16, targetOnly: 16 });
    expect(envelope.impact.affected_resources).toHaveLength(32);
    const onePartial = structuredClone(input);
    onePartial.source.members.state = "partial";
    const onePartialEnvelope = scored(onePartial);
    const onePartialChecked = prepareQualifiedEnvelope(TOOL, onePartialEnvelope, AccessGroupAssignmentComparisonFindings, 20_000);
    if (!onePartialChecked.ok) throw Error(onePartialChecked.reason);
    expect(onePartialChecked.utf8Bytes).toBeLessThan(20_000);
    expect(onePartialEnvelope.findings.counts).toMatchObject({ observedRows: 32, comparable: 24, inconclusive: 8 });
    for (const side of [input.source, input.target]) {
      for (const kind of ["members", "projects"] as const) side[kind].state = "partial";
    }
    const report = assessAccessGroupAssignmentComparison(input, now);
    expect(report.kind).toBe("not_scored");
    if (report.kind !== "not_scored") throw Error("Expected maximum unscored evidence");
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: report.findings }));
    expect(unscoredBytes).toBeLessThan(20_000);
    expect(report.findings.counts).toMatchObject({ observedRows: 32, comparable: 0, inconclusive: 32 });
    // A partial list and one known pair retain full-cardinality evidence plus degradation.
    input.target.members.records[0]!.alias = input.source.members.records[0]!.alias;
    input.target.members.records[0]!.roleAlias = "different_role";
    const partialEnvelope = scored(input);
    const partialChecked = prepareQualifiedEnvelope(TOOL, partialEnvelope, AccessGroupAssignmentComparisonFindings, 20_000);
    if (!partialChecked.ok) throw Error(partialChecked.reason);
    expect(partialChecked.utf8Bytes).toBeLessThan(20_000);
    expect(partialEnvelope.findings.counts).toMatchObject({ observedRows: 31, comparable: 1, inconclusive: 30 });
    console.info("HUGR_ACCESS_GROUP_COMPARISON_BOUND " + JSON.stringify({ tool: TOOL, rowsPerList: 8, observedUnionRows: 32, envelopeBytes: checked.utf8Bytes, onePartialEnvelopeBytes: onePartialChecked.utf8Bytes, partialEnvelopeBytes: partialChecked.utf8Bytes, unscoredBytes }));
  });
});
