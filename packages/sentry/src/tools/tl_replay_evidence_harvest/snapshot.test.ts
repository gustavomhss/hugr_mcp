import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, ReplayIssueAssociationInput, ReplayIssueAssociationFindings, assessReplayIssueAssociation,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", replayAlias: "replay", capturedAt: 1000, basis: "supplied_replay_error_issue_associations",
  references: { state: "complete", errorAliases: ["d", "b", "a", "c"] },
  associations: { state: "complete", records: [
    { errorAlias: "z_unused", outcome: "linked", issueAlias: "unused_issue" },
    { errorAlias: "c", outcome: "confirmed_unlinked", issueAlias: null },
    { errorAlias: "b", outcome: "linked", issueAlias: "issue_missing" },
    { errorAlias: "a", outcome: "linked", issueAlias: "issue_one" },
  ] },
  issues: { state: "complete", records: [
    { issueAlias: "unused_issue", presence: "present", status: "resolved" },
    { issueAlias: "issue_one", presence: "present", status: "unresolved" },
    { issueAlias: "issue_missing", presence: "confirmed_absent", status: "unknown" },
  ] },
});
const expectedCounts = {
  selectedReferences: 4, linkedIssuePresent: 1, linkedIssueAbsent: 1, confirmedUnlinked: 1,
  unresolvedReferences: 1, determinateReferences: 3, evidenceGaps: 2,
  suppliedAssociations: 4, usedAssociations: 3, unusedAssociations: 1,
  suppliedIssueObservations: 3, usedIssueObservations: 2, unusedIssueObservations: 1,
};
const expected = () => ({
  scopeAlias: "sample", replayAlias: "replay", capturedAt: 1000, basis: "supplied_replay_error_issue_associations",
  references: { state: "complete", records: [
    { errorAlias: "a", associationIndex: 0, issueIndex: 1, classification: "linked_issue_present", reason: "issue_present" },
    { errorAlias: "b", associationIndex: 1, issueIndex: 0, classification: "linked_issue_absent", reason: "issue_confirmed_absent" },
    { errorAlias: "c", associationIndex: 2, issueIndex: null, classification: "confirmed_unlinked", reason: "association_confirmed_unlinked" },
    { errorAlias: "d", associationIndex: null, issueIndex: null, classification: "unresolved", reason: "association_not_supplied" },
  ] },
  associations: { state: "complete", records: [
    { errorAlias: "a", outcome: "linked", issueAlias: "issue_one", referenceIndex: 0 },
    { errorAlias: "b", outcome: "linked", issueAlias: "issue_missing", referenceIndex: 1 },
    { errorAlias: "c", outcome: "confirmed_unlinked", issueAlias: null, referenceIndex: 2 },
    { errorAlias: "z_unused", outcome: "linked", issueAlias: "unused_issue", referenceIndex: null },
  ] },
  issues: { state: "complete", records: [
    { issueAlias: "issue_missing", presence: "confirmed_absent", status: "unknown", referenceIndexes: [1] },
    { issueAlias: "issue_one", presence: "present", status: "unresolved", referenceIndexes: [0] },
    { issueAlias: "unused_issue", presence: "present", status: "resolved", referenceIndexes: [] },
  ] },
  counts: expectedCounts,
  coverage: { state: "partial", determinateReferenceFraction: 0.75 },
  evidenceGapSharePercent: 66.67,
});
const known = () => ({
  ...base(),
  references: { state: "complete", errorAliases: ["error_one"] },
  associations: { state: "complete", records: [{ errorAlias: "error_one", outcome: "linked", issueAlias: "issue_one" }] },
  issues: { state: "complete", records: [{ issueAlias: "issue_one", presence: "present", status: "unresolved" }] },
});
function scored(raw: unknown = base()) {
  const result = assessReplayIssueAssociation(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected a scored reference association audit");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, ReplayIssueAssociationFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}

describe(TOOL, () => {
  it("joins explicit associations and retains unused evidence with fully handwritten findings", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({
      verdict: "partial_replay_issue_association_evidence", score: 66.67, confidence: 0.75, counts: expectedCounts,
      headline: "2 / 3 determinate replay references are confirmed unlinked or linked to a confirmed-absent issue observation.",
    });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius).toEqual({ operational_impact_known: false });
    expect(e.next_actions).toEqual([]);
    expect(e.join.edges).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.join.sources).toEqual([
      { source: "supplied_replay_error_references", status: "ok", records: 4 },
      { source: "supplied_error_issue_associations", status: "degraded", records: 4 },
      { source: "supplied_issue_observations", status: "ok", records: 3 },
    ]);
  });

  it("retains every unused association and known issue status in a complete typed unscored result", () => {
    const f = expected();
    const findings = {
      ...f,
      references: { state: "complete", records: [
        { errorAlias: "d", associationIndex: null, issueIndex: null, classification: "unresolved", reason: "association_not_supplied" },
      ] },
      associations: { state: "complete", records: f.associations.records.map(r => ({ ...r, referenceIndex: null })) },
      issues: { state: "complete", records: f.issues.records.map(r => ({ ...r, referenceIndexes: [] })) },
      counts: {
        selectedReferences: 1, linkedIssuePresent: 0, linkedIssueAbsent: 0, confirmedUnlinked: 0,
        unresolvedReferences: 1, determinateReferences: 0, evidenceGaps: 0,
        suppliedAssociations: 4, usedAssociations: 0, unusedAssociations: 4,
        suppliedIssueObservations: 3, usedIssueObservations: 0, unusedIssueObservations: 3,
      },
      coverage: { state: "partial", determinateReferenceFraction: 0 }, evidenceGapSharePercent: null,
    };
    expect(assessReplayIssueAssociation({ ...base(), references: { state: "complete", errorAliases: ["d"] } }, now))
      .toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings });
    expect(ReplayIssueAssociationFindings.parse(findings)).toEqual(findings);
  });

  it("counts references separately when multiple explicitly map to one supplied issue", () => {
    const input = known();
    input.references.errorAliases = ["error_two", "error_one"];
    input.associations.records.push({ errorAlias: "error_two", outcome: "linked", issueAlias: "issue_one" });
    const e = scored(input);
    expect(e.findings.counts).toMatchObject({ selectedReferences: 2, linkedIssuePresent: 2, determinateReferences: 2, usedAssociations: 2, usedIssueObservations: 1 });
    expect(e.findings.issues.records[0]?.referenceIndexes).toEqual([0, 1]);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
  });

  it("never joins identical text in the error and issue namespaces without an explicit association", () => {
    const input = {
      ...known(), references: { state: "complete", errorAliases: ["same"] },
      associations: { state: "complete", records: [] },
      issues: { state: "complete", records: [{ issueAlias: "same", presence: "present", status: "resolved" }] },
    };
    expect(assessReplayIssueAssociation(input, now)).toMatchObject({ kind: "not_scored", findings: {
      references: { records: [{ errorAlias: "same", associationIndex: null, issueIndex: null, classification: "unresolved", reason: "association_not_supplied" }] },
      issues: { records: [{ issueAlias: "same", presence: "present", status: "resolved", referenceIndexes: [] }] },
      counts: { determinateReferences: 0, unusedIssueObservations: 1 },
    } });
    const explicit = scored({ ...input, associations: { state: "complete", records: [{ errorAlias: "same", outcome: "linked", issueAlias: "same" }] } });
    expect(explicit.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(explicit.findings.issues.records[0]?.referenceIndexes).toEqual([0]);
  });

  it("separates omitted and unknown lookups from confirmed unlinked or absent observations", () => {
    const e = scored({
      ...known(), references: { state: "complete", errorAliases: ["g", "f", "e", "d", "c", "b", "a"] },
      associations: { state: "complete", records: [
        { errorAlias: "b", outcome: "unknown", issueAlias: null },
        { errorAlias: "c", outcome: "linked", issueAlias: "not_supplied" },
        { errorAlias: "d", outcome: "linked", issueAlias: "issue_unknown" },
        { errorAlias: "e", outcome: "confirmed_unlinked", issueAlias: null },
        { errorAlias: "f", outcome: "linked", issueAlias: "issue_absent" },
        { errorAlias: "g", outcome: "linked", issueAlias: "issue_present" },
      ] },
      issues: { state: "complete", records: [
        { issueAlias: "issue_unknown", presence: "unknown", status: "unknown" },
        { issueAlias: "issue_absent", presence: "confirmed_absent", status: "unknown" },
        { issueAlias: "issue_present", presence: "present", status: "resolved" },
      ] },
    });
    expect(e.findings.references.records.map(r => [r.errorAlias, r.classification, r.reason])).toEqual([
      ["a", "unresolved", "association_not_supplied"], ["b", "unresolved", "association_unknown"],
      ["c", "unresolved", "issue_not_supplied"], ["d", "unresolved", "issue_presence_unknown"],
      ["e", "confirmed_unlinked", "association_confirmed_unlinked"],
      ["f", "linked_issue_absent", "issue_confirmed_absent"], ["g", "linked_issue_present", "issue_present"],
    ]);
    expect(e.findings.counts).toMatchObject({ selectedReferences: 7, determinateReferences: 3, evidenceGaps: 2, unresolvedReferences: 4 });
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 3 / 7 });
  });

  it.each(["complete", "partial", "unavailable"] as const)("preserves empty %s references without a score or clean-session assertion", state => {
    const result = assessReplayIssueAssociation({ ...known(), references: { state, errorAliases: [] } }, now);
    expect(result).toMatchObject({ kind: "not_scored", findings: {
      references: { state, records: [] },
      associations: { records: [{ errorAlias: "error_one", outcome: "linked", issueAlias: "issue_one", referenceIndex: null }] },
      issues: { records: [{ issueAlias: "issue_one", presence: "present", status: "unresolved", referenceIndexes: [] }] },
      coverage: { state: state === "complete" ? "complete" : "partial", determinateReferenceFraction: null },
      evidenceGapSharePercent: null,
    } });
    expect(result).not.toHaveProperty("envelope");
  });

  it.each(["complete", "partial", "unavailable"] as const)("never infers no association from an empty %s association source", state => {
    expect(assessReplayIssueAssociation({ ...known(), associations: { state, records: [] } }, now)).toMatchObject({
      kind: "not_scored", findings: {
        associations: { state, records: [] },
        references: { records: [{ classification: "unresolved", reason: "association_not_supplied" }] },
        counts: { confirmedUnlinked: 0, evidenceGaps: 0, unresolvedReferences: 1 },
      },
    });
  });

  it.each(["complete", "partial", "unavailable"] as const)("never infers issue absence from an empty %s issue source", state => {
    expect(assessReplayIssueAssociation({ ...known(), issues: { state, records: [] } }, now)).toMatchObject({
      kind: "not_scored", findings: {
        issues: { state, records: [] },
        references: { records: [{ associationIndex: 0, issueIndex: null, classification: "unresolved", reason: "issue_not_supplied" }] },
        counts: { linkedIssueAbsent: 0, evidenceGaps: 0, unresolvedReferences: 1 },
      },
    });
  });

  it("scores explicit confirmed absence without treating its required unknown status as missing metadata", () => {
    const input = known();
    input.issues.records[0] = { issueAlias: "issue_one", presence: "confirmed_absent", status: "unknown" };
    const e = scored(input);
    expect(e.decision).toMatchObject({ verdict: "observed_replay_issue_association_evidence", score: 100, confidence: 1 });
    expect(e.findings.coverage).toEqual({ state: "complete", determinateReferenceFraction: 1 });
    expect(e.degraded).toEqual([]);
    expect(e.join.sources.every(r => r.status === "ok")).toBe(true);
  });

  it("keeps a confirmed-unlinked association determinate even when the independent issue source is unavailable", () => {
    const e = scored({ ...known(),
      associations: { state: "complete", records: [{ errorAlias: "error_one", outcome: "confirmed_unlinked", issueAlias: null }] },
      issues: { state: "unavailable", records: [] },
    });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_replay_issue_association_evidence" });
    expect(e.findings.counts).toMatchObject({ confirmedUnlinked: 1, determinateReferences: 1, evidenceGaps: 1, suppliedIssueObservations: 0 });
    expect(e.join.sources[2]).toEqual({ source: "supplied_issue_observations", status: "degraded", records: 0 });
  });

  it.each(["unresolved", "resolved", "other"])("retains known issue status %s independently of the evidence-gap denominator", status => {
    const input = known();
    input.issues.records[0]!.status = status;
    const e = scored(input);
    expect(e.findings.issues.records[0]?.status).toBe(status);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_replay_issue_association_evidence" });
  });

  it("discloses unknown status on a present linked issue without reducing reference confidence", () => {
    const input = known();
    input.issues.records[0]!.status = "unknown";
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_replay_issue_association_evidence" });
    expect(e.findings.coverage).toEqual({ state: "partial", determinateReferenceFraction: 1 });
    expect(e.join.sources[2]?.status).toBe("degraded");
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it.each(["association", "issue_presence", "present_issue_status"])("keeps unused unknown %s evidence degraded with full selected-reference coverage", kind => {
    const input = base();
    input.references.errorAliases = ["a"];
    if (kind === "association") input.associations.records.push({ errorAlias: "z_unknown", outcome: "unknown", issueAlias: null });
    else input.issues.records.push({ issueAlias: "z_unknown", presence: kind === "issue_presence" ? "unknown" : "present", status: "unknown" });
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_replay_issue_association_evidence" });
    expect(e.findings.coverage).toEqual({ state: "partial", determinateReferenceFraction: 1 });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
    expect(e.join.sources[kind === "association" ? 1 : 2]?.status).toBe("degraded");
  });

  it("retains partial source declarations and witnessed counts with full reference resolution", () => {
    const input = known();
    input.references.state = input.associations.state = input.issues.state = "partial";
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_replay_issue_association_evidence" });
    expect(e.join.sources.map(r => [r.status, r.records])).toEqual([["degraded", 1], ["degraded", 1], ["degraded", 1]]);
    expect(e.findings.counts).toMatchObject({ selectedReferences: 1, suppliedAssociations: 1, suppliedIssueObservations: 1 });
  });

  it("rejects duplicate keys and more than sixteen records in any collection", () => {
    const input = known();
    for (const invalid of [
      { ...input, references: { state: "complete", errorAliases: ["same", "same"] } },
      { ...input, associations: { state: "complete", records: [...input.associations.records, ...input.associations.records] } },
      { ...input, issues: { state: "complete", records: [...input.issues.records, ...input.issues.records] } },
      { ...input, references: { state: "complete", errorAliases: Array.from({ length: 17 }, (_, i) => "error_" + i) } },
      { ...input, associations: { state: "complete", records: Array.from({ length: 17 }, (_, i) => ({ errorAlias: "error_" + i, outcome: "unknown", issueAlias: null })) } },
      { ...input, issues: { state: "complete", records: Array.from({ length: 17 }, (_, i) => ({ issueAlias: "issue_" + i, presence: "unknown", status: "unknown" })) } },
    ]) expect(ReplayIssueAssociationInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects inconsistent association, issue-presence and unavailable-source observations", () => {
    const input = known();
    for (const invalid of [
      ...["references", "associations", "issues"].map(family => ({ ...input, [family]: { ...input[family as keyof Pick<typeof input, "references" | "associations" | "issues">], state: "unavailable" } })),
      { ...input, associations: { state: "complete", records: [{ errorAlias: "a", outcome: "linked", issueAlias: null }] } },
      { ...input, associations: { state: "complete", records: [{ errorAlias: "a", outcome: "confirmed_unlinked", issueAlias: "issue" }] } },
      { ...input, associations: { state: "complete", records: [{ errorAlias: "a", outcome: "unknown", issueAlias: "issue" }] } },
      { ...input, issues: { state: "complete", records: [{ issueAlias: "issue", presence: "confirmed_absent", status: "resolved" }] } },
      { ...input, issues: { state: "complete", records: [{ issueAlias: "issue", presence: "unknown", status: "unresolved" }] } },
    ]) expect(ReplayIssueAssociationInput.safeParse(invalid).success).toBe(false);
  });

  it("requires bounded aliases, capture time and explicit normalized observations without coercion", () => {
    const input = known();
    for (const capturedAt of [0, 1.5, 4_102_444_801, "1000", Number.NaN, Infinity, null, undefined]) {
      expect(ReplayIssueAssociationInput.safeParse({ ...input, capturedAt }).success).toBe(false);
    }
    for (const capturedAt of [1, 4_102_444_800]) expect(ReplayIssueAssociationInput.safeParse({ ...input, capturedAt }).success).toBe(true);
    for (const alias of ["", "x".repeat(49), "person@example.invalid", "https://example.invalid", "event.id", "a b", "á", 1]) {
      expect(ReplayIssueAssociationInput.safeParse({ ...input, replayAlias: alias }).success).toBe(false);
      expect(ReplayIssueAssociationInput.safeParse({ ...input, references: { state: "complete", errorAliases: [alias] } }).success).toBe(false);
      expect(ReplayIssueAssociationInput.safeParse({ ...input, associations: { state: "complete", records: [{ errorAlias: alias, outcome: "linked", issueAlias: "one" }] } }).success).toBe(false);
      expect(ReplayIssueAssociationInput.safeParse({ ...input, issues: { state: "complete", records: [{ issueAlias: alias, presence: "present", status: "other" }] } }).success).toBe(false);
    }
    for (const invalid of [
      { ...input, basis: "live_replay_correlation" },
      { ...input, references: { state: "failed", errorAliases: [] } },
      { ...input, associations: { state: "complete", records: [{ errorAlias: "one", outcome: "unknown" }] } },
      { ...input, issues: { state: "complete", records: [{ issueAlias: "one", presence: "present" }] } },
      { ...input, issues: { state: "complete", records: [{ issueAlias: "one", presence: true, status: "resolved" }] } },
    ]) expect(ReplayIssueAssociationInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects dedicated raw identifiers, personal data, URLs, content and credentials at every object boundary", () => {
    const input = known();
    for (const field of ["eventID", "issue_id", "replay_id", "user", "email", "ip", "url", "title", "payload", "token", "severity"]) {
      expect(ReplayIssueAssociationInput.safeParse({ ...input, [field]: "unsupported" }).success).toBe(false);
      expect(ReplayIssueAssociationInput.safeParse({ ...input, references: { ...input.references, [field]: "unsupported" } }).success).toBe(false);
      expect(ReplayIssueAssociationInput.safeParse({ ...input, associations: { ...input.associations, records: [{ ...input.associations.records[0], [field]: "unsupported" }] } }).success).toBe(false);
      expect(ReplayIssueAssociationInput.safeParse({ ...input, issues: { ...input.issues, records: [{ ...input.issues.records[0], [field]: "unsupported" }] } }).success).toBe(false);
    }
  });

  it("rejects invented classifications, indexes, usage counts, shares and source states in findings", () => {
    const f = expected();
    for (const key of Object.keys(f.counts) as (keyof typeof f.counts)[]) {
      expect(ReplayIssueAssociationFindings.safeParse({ ...f, counts: { ...f.counts, [key]: f.counts[key] + 1 } }).success).toBe(false);
    }
    for (const invalid of [
      { ...f, evidenceGapSharePercent: 50 }, { ...f, evidenceGapSharePercent: null },
      { ...f, coverage: { state: "complete", determinateReferenceFraction: 0.75 } },
      { ...f, coverage: { state: "partial", determinateReferenceFraction: 1 } },
      { ...f, references: { ...f.references, records: f.references.records.map((r, i) => i === 0 ? { ...r, issueIndex: 0 } : r) } },
      { ...f, references: { ...f.references, records: f.references.records.map((r, i) => i === 3 ? { ...r, classification: "confirmed_unlinked" } : r) } },
      { ...f, references: { ...f.references, records: [...f.references.records].reverse() } },
      { ...f, associations: { ...f.associations, records: f.associations.records.map((r, i) => i === 3 ? { ...r, referenceIndex: 3 } : r) } },
      { ...f, associations: { ...f.associations, records: [...f.associations.records].reverse() } },
      { ...f, issues: { ...f.issues, records: f.issues.records.map((r, i) => i === 2 ? { ...r, referenceIndexes: [3] } : r) } },
      { ...f, issues: { ...f.issues, records: [...f.issues.records].reverse() } },
      { ...f, associations: { ...f.associations, state: "unavailable" } },
      { ...f, issues: { ...f.issues, state: "unavailable" } },
      { ...f, hidden: true }, { ...f, counts: { ...f.counts, hidden: 1 } },
    ]) expect(ReplayIssueAssociationFindings.safeParse(invalid).success).toBe(false);
  });

  it("sorts every source deterministically without mutating inputs or tying findings to report time", () => {
    const input = base();
    const original = JSON.stringify(input);
    const e = scored(input);
    expect(scored({ ...input,
      references: { ...input.references, errorAliases: [...input.references.errorAliases].reverse() },
      associations: { ...input.associations, records: [...input.associations.records].reverse() },
      issues: { ...input.issues, records: [...input.issues.records].reverse() },
    })).toEqual(e);
    expect(JSON.stringify(input)).toBe(original);
    const later = assessReplayIssueAssociation(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored findings");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum-cardinality evidence and 48-character aliases under the complete canonical byte cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const input = {
      ...base(), scopeAlias: "s".repeat(48), replayAlias: "r".repeat(48), capturedAt: 4_102_444_800,
      references: { state: "partial", errorAliases: Array.from({ length: 16 }, (_, i) => alias("e", i)) },
      associations: { state: "partial", records: Array.from({ length: 16 }, (_, i) => ({ errorAlias: alias("e", i), outcome: "linked", issueAlias: alias("i", i) })) },
      issues: { state: "partial", records: Array.from({ length: 16 }, (_, i) => ({ issueAlias: alias("i", i), presence: "confirmed_absent", status: "unknown" })) },
    };
    const envelope = scored(input);
    const checked = prepareQualifiedEnvelope(TOOL, envelope, ReplayIssueAssociationFindings);
    if (!checked.ok) throw Error(checked.reason);
    const unscored = assessReplayIssueAssociation({ ...input, issues: { ...input.issues, records: input.issues.records.map(r => ({ ...r, presence: "unknown" })) } }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected full unscored evidence");
    const unscoredRecord = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const unscoredBytes = Buffer.byteLength(JSON.stringify(unscoredRecord), "utf8");
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    expect(unscoredBytes).toBeLessThan(20_000);
    for (const f of [envelope.findings, unscored.findings]) {
      expect(f.references.records).toHaveLength(16);
      expect(f.associations.records).toHaveLength(16);
      expect(f.issues.records).toHaveLength(16);
      expect(f.references.records.every(r => r.errorAlias.length === 48)).toBe(true);
      expect(f.associations.records.every(r => r.issueAlias?.length === 48)).toBe(true);
      expect(f.issues.records.every(r => r.issueAlias.length === 48)).toBe(true);
      expect(f.counts).toMatchObject({ selectedReferences: 16, suppliedAssociations: 16, suppliedIssueObservations: 16, usedAssociations: 16, usedIssueObservations: 16 });
    }
    expect(envelope.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(unscored.findings.counts.unresolvedReferences).toBe(16);
    expect(unscored.findings.issues.records.every(r => r.presence === "unknown" && r.status === "unknown")).toBe(true);
    console.info("HUGR_REPLAY_ISSUE_ASSOCIATION_BOUND " + JSON.stringify({
      tool: TOOL, references: 16, associations: 16, issueObservations: 16,
      inputBytes: Buffer.byteLength(JSON.stringify(input), "utf8"), envelopeBytes: checked.utf8Bytes, unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
