import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, GuardDutyFindingDetailInput, GuardDutyFindingDetailFindings, assessGuardDutyFindingDetail,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 1000, sourceState: "partial",
  basis: "supplied_guardduty_finding_details", minimumSeverity: 7,
  rows: [
    {alias: "high", severity: 8, typeAlias: "activity", resourceTypeAlias: "compute", updatedAt: 900},
    {alias: "low", severity: 3, typeAlias: "low_type", resourceTypeAlias: "compute", updatedAt: 1000},
    {alias: "unknown", severity: null, typeAlias: "activity", resourceTypeAlias: null, updatedAt: null},
  ],
});
const expectedCounts = {
  selected: 3, severityKnown: 2, atOrAboveThreshold: 1, belowThreshold: 1, severityUnknown: 1,
  typeKnown: 3, typeUnknown: 0, resourceTypeKnown: 2, resourceTypeUnknown: 1,
  updatedAtKnown: 2, updatedAtUnknown: 1, fullyObserved: 2,
};
const expectedFindings = {
  scopeAlias: "sample", capturedAt: 1000, sourceState: "partial",
  basis: "supplied_guardduty_finding_details", minimumSeverity: 7,
  rows: [
    {alias: "high", severity: 8, typeAlias: "activity", resourceTypeAlias: "compute", updatedAt: 900, thresholdCheck: "at_or_above", updateAgeSeconds: 100},
    {alias: "low", severity: 3, typeAlias: "low_type", resourceTypeAlias: "compute", updatedAt: 1000, thresholdCheck: "below", updateAgeSeconds: 0},
    {alias: "unknown", severity: null, typeAlias: "activity", resourceTypeAlias: null, updatedAt: null, thresholdCheck: "unknown", updateAgeSeconds: null},
  ],
  counts: expectedCounts,
  typeGroups: [
    {alias: "activity", selected: 2, atOrAboveThreshold: 1, belowThreshold: 0, severityUnknown: 1},
    {alias: "low_type", selected: 1, atOrAboveThreshold: 0, belowThreshold: 1, severityUnknown: 0},
  ],
  resourceTypeGroups: [{alias: "compute", selected: 2, atOrAboveThreshold: 1, belowThreshold: 1, severityUnknown: 0}],
  severityCoverageFraction: 2 / 3,
  thresholdSharePercent: 50,
};
const expectedDecision = {
  verdict: "partial_finding_details",
  headline: "1 / 2 supplied findings with known severity meet the minimum.",
  score: 50,
  score_semantics: "At-or-above minimum / supplied findings with known severity (%); threshold share only, not risk, compromise probability or remediation priority.",
  confidence: 2 / 3,
  counts: expectedCounts,
  rationale: [
    "Known severities are compared with the supplied inclusive minimum; null severity stays unknown and outside the share denominator.",
    "Confidence is known-severity coverage among supplied rows. Type and resource groups retain below-threshold and unknown-severity observations.",
  ],
};
const known = () => ({alias: "one", severity: 7, typeAlias: "activity", resourceTypeAlias: "compute", updatedAt: 900});
function assess(input: unknown = base()) {
  const result = assessGuardDutyFindingDetail(input, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored finding details");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, GuardDutyFindingDetailFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}

describe(TOOL, () => {
  it("returns independently calculated threshold details and grouping evidence", () => {
    const e = assess();
    expect(e.findings).toEqual(expectedFindings);
    expect(e.decision).toEqual(expectedDecision);
    expect(e.impact.affected_resources).toEqual(["high"]);
    expect(e.impact.affected_count).toBe(1);
    expect(e.join.sources).toEqual([{source: "supplied_guardduty_finding_details", status: "degraded", records: 3}]);
    expect(e.degraded[0]?.confidence_penalty).toBe(1 - 2 / 3);
    expect(e.next_actions).toEqual([]);
    expect(e.onset.detected).toBe(false);
    expect(e.memory.persisted).toBe(false);
  });

  it.each([
    {value: 0, minimum: 0, result: "at_or_above", score: 100},
    {value: 0, minimum: 7, result: "below", score: 0},
    {value: 6.999, minimum: 7, result: "below", score: 0},
    {value: 7, minimum: 7, result: "at_or_above", score: 100},
    {value: 10, minimum: 10, result: "at_or_above", score: 100},
  ])("handles inclusive numeric boundary $value against $minimum", ({value, minimum, result, score}) => {
    const e = assess({...base(), sourceState: "complete", minimumSeverity: minimum, rows: [{...known(), severity: value}]});
    expect(e.findings.rows[0]).toMatchObject({severity: value, thresholdCheck: result});
    expect(e.decision).toMatchObject({score, confidence: 1, verdict: "observed_finding_details"});
    expect(e.degraded).toEqual([]);
  });

  it("preserves all-unknown severity evidence with independently counted detail groups", () => {
    const input = {...base(), rows: [
      {alias: "u", severity: null, typeAlias: "activity", resourceTypeAlias: "compute", updatedAt: 900},
    ]};
    const expected = {
      ...input, rows: [{...input.rows[0], thresholdCheck: "unknown", updateAgeSeconds: 100}],
      counts: {selected: 1, severityKnown: 0, atOrAboveThreshold: 0, belowThreshold: 0, severityUnknown: 1,
        typeKnown: 1, typeUnknown: 0, resourceTypeKnown: 1, resourceTypeUnknown: 0,
        updatedAtKnown: 1, updatedAtUnknown: 0, fullyObserved: 0},
      typeGroups: [{alias: "activity", selected: 1, atOrAboveThreshold: 0, belowThreshold: 0, severityUnknown: 1}],
      resourceTypeGroups: [{alias: "compute", selected: 1, atOrAboveThreshold: 0, belowThreshold: 0, severityUnknown: 1}],
      severityCoverageFraction: 0, thresholdSharePercent: null,
    };
    const result = assessGuardDutyFindingDetail(input, now);
    expect(result).toEqual({kind: "not_scored", reason: "insufficient_evidence", findings: expected});
    expect(GuardDutyFindingDetailFindings.parse(expected)).toEqual(expected);
    expect(result).not.toHaveProperty("envelope");
    expect(result).not.toHaveProperty("decision");
  });

  it.each(["complete", "partial", "unavailable"] as const)("keeps empty %s collection unscored without implying zero risk", sourceState => {
    const result = assessGuardDutyFindingDetail({...base(), sourceState, rows: []}, now);
    expect(result).toMatchObject({kind: "not_scored", reason: "insufficient_evidence", findings: {
      sourceState, rows: [], typeGroups: [], resourceTypeGroups: [],
      counts: {selected: 0, severityKnown: 0, atOrAboveThreshold: 0, belowThreshold: 0, severityUnknown: 0,
        typeKnown: 0, typeUnknown: 0, resourceTypeKnown: 0, resourceTypeUnknown: 0,
        updatedAtKnown: 0, updatedAtUnknown: 0, fullyObserved: 0},
      severityCoverageFraction: null, thresholdSharePercent: null,
    }});
  });

  it("does not treat missing details as zero, synthetic groups, or a freshness verdict", () => {
    const e = assess({...base(), sourceState: "complete", rows: [
      {...known(), typeAlias: null, resourceTypeAlias: null, updatedAt: null},
    ]});
    expect(e.findings.rows[0]).toMatchObject({typeAlias: null, resourceTypeAlias: null, updatedAt: null, updateAgeSeconds: null});
    expect(e.findings.typeGroups).toEqual([]);
    expect(e.findings.resourceTypeGroups).toEqual([]);
    expect(e.findings.counts).toMatchObject({fullyObserved: 0, typeUnknown: 1, resourceTypeUnknown: 1, updatedAtUnknown: 1});
    expect(e.decision).toMatchObject({verdict: "partial_finding_details", score: 100, confidence: 1});
    expect(e.degraded).toHaveLength(1);
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("distinguishes caller partial collection even when every supplied detail is present", () => {
    const input = {...base(), rows: [known()]};
    const partial = assess(input);
    const complete = assess({...input, sourceState: "complete"});
    expect(partial.decision).toMatchObject({verdict: "partial_finding_details", score: 100, confidence: 1});
    expect(partial.join.sources[0]?.status).toBe("degraded");
    expect(complete.decision).toMatchObject({verdict: "observed_finding_details", score: 100, confidence: 1});
    expect(complete.join.sources[0]?.status).toBe("ok");
  });

  it("uses exact capture/update chronology without inferring event onset", () => {
    const e = assess({...base(), capturedAt: 4_102_444_800, rows: [{...known(), updatedAt: 1}]});
    expect(e.findings.rows[0]?.updateAgeSeconds).toBe(4_102_444_799);
    expect(e.onset).toMatchObject({detected: false, first_breach_at: null, signal: null});
    expect(GuardDutyFindingDetailInput.safeParse({...base(), rows: [{...known(), updatedAt: 1001}]}).success).toBe(false);
    expect(GuardDutyFindingDetailInput.safeParse({...base(), capturedAt: 1, rows: [{...known(), updatedAt: 1}]}).success).toBe(true);
    for (const value of [0, -1, 1.5, 4_102_444_801, "1000", Number.NaN, Infinity]) {
      expect(GuardDutyFindingDetailInput.safeParse({...base(), capturedAt: value}).success).toBe(false);
      expect(GuardDutyFindingDetailInput.safeParse({...base(), rows: [{...known(), updatedAt: value}]}).success).toBe(false);
    }
  });

  it("rejects invalid numeric observations, duplicate aliases, unavailable-with-data and excess rows", () => {
    for (const value of [-0.001, 10.001, "7", undefined, Number.NaN, Infinity]) {
      expect(GuardDutyFindingDetailInput.safeParse({...base(), minimumSeverity: value}).success).toBe(false);
      expect(GuardDutyFindingDetailInput.safeParse({...base(), rows: [{...known(), severity: value}]}).success).toBe(false);
    }
    expect(GuardDutyFindingDetailInput.safeParse({...base(), minimumSeverity: null}).success).toBe(false);
    for (const input of [
      {...base(), sourceState: "unavailable"}, {...base(), rows: [known(), known()]},
      {...base(), rows: Array.from({length: 25}, (_, i) => ({...known(), alias: "r" + i}))},
      {...base(), rows: undefined}, {...base(), sourceState: "failed"},
      {...base(), basis: "live_guardduty"},
    ]) expect(GuardDutyFindingDetailInput.safeParse(input).success).toBe(false);
  });

  it("enforces explicit aliased detail fields and rejects raw provider payloads", () => {
    for (const field of ["alias", "typeAlias", "resourceTypeAlias"]) {
      for (const value of ["", "x".repeat(49), "a.b", "a/b", "a b", "arn:example", "é", undefined]) {
        expect(GuardDutyFindingDetailInput.safeParse({...base(), rows: [{...known(), [field]: value}]}).success).toBe(false);
      }
    }
    for (const field of ["accountId", "detectorId", "credential", "rawFinding", "title"]) {
      expect(GuardDutyFindingDetailInput.safeParse({...base(), [field]: "unsupported"}).success).toBe(false);
      expect(GuardDutyFindingDetailInput.safeParse({...base(), rows: [{...known(), [field]: "unsupported"}]}).success).toBe(false);
    }
  });

  it("rejects fabricated row checks, ages, groups, counts, coverage, shares and chronology", () => {
    const altered = [
      {...expectedFindings, rows: [{...expectedFindings.rows[0], thresholdCheck: "below"}, ...expectedFindings.rows.slice(1)]},
      {...expectedFindings, rows: [{...expectedFindings.rows[0], updateAgeSeconds: 101}, ...expectedFindings.rows.slice(1)]},
      {...expectedFindings, rows: [...expectedFindings.rows].reverse()},
      {...expectedFindings, counts: {...expectedCounts, atOrAboveThreshold: 2}},
      {...expectedFindings, counts: {...expectedCounts, fullyObserved: 3}},
      {...expectedFindings, typeGroups: [{...expectedFindings.typeGroups[0], alias: "invented"}, expectedFindings.typeGroups[1]]},
      {...expectedFindings, resourceTypeGroups: []},
      {...expectedFindings, severityCoverageFraction: 1},
      {...expectedFindings, thresholdSharePercent: 100},
      {...expectedFindings, capturedAt: 899},
      {...expectedFindings, sourceState: "unavailable"},
      {...expectedFindings, hidden: true},
      {...expectedFindings, counts: {...expectedCounts, hidden: 1}},
      {...expectedFindings, rows: [{...expectedFindings.rows[0], hidden: 1}, ...expectedFindings.rows.slice(1)]},
    ];
    for (const findings of altered) expect(GuardDutyFindingDetailFindings.safeParse(findings).success).toBe(false);
  });

  it("sorts deterministically by known severity then alias and never mutates observations", () => {
    const input = {...base(), rows: [
      {...known(), alias: "z"}, {...known(), alias: "a"},
      {...known(), alias: "zero", severity: 0},
      {...known(), alias: "unknown_z", severity: null}, {...known(), alias: "unknown_a", severity: null},
    ]};
    const before = JSON.stringify(input);
    const e = assess(input);
    expect(e.findings.rows.map(r => r.alias)).toEqual(["a", "z", "zero", "unknown_a", "unknown_z"]);
    expect(assess({...input, rows: [...input.rows].reverse()})).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessGuardDutyFindingDetail(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored details");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it.each([false, true])("retains maximum cardinality and alias details under the canonical cap (unscored=%s)", unscored => {
    const rows = Array.from({length: 24}, (_, i) => ({
      alias: "f" + String(i).padStart(2, "0") + "x".repeat(45),
      severity: unscored ? null : 10,
      typeAlias: "t" + String(i).padStart(2, "0") + "x".repeat(45),
      resourceTypeAlias: "r" + String(i).padStart(2, "0") + "x".repeat(45),
      updatedAt: 1,
    }));
    const input = {...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, rows};
    const result = assessGuardDutyFindingDetail(input, now);
    expect(result.kind).toBe(unscored ? "not_scored" : "validated_candidate");
    const findings = result.kind === "not_scored" ? result.findings : result.envelope.findings;
    const record = result.kind === "not_scored"
      ? {protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings}
      : result.envelope;
    const recordBytes = Buffer.byteLength(JSON.stringify(record));
    console.info("HUGR_GUARDDUTY_DETAIL " + JSON.stringify({
      kind: unscored ? "unscored" : "scored", rows: 24,
      inputBytes: Buffer.byteLength(JSON.stringify(input)), recordBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
    expect(recordBytes).toBeLessThan(20_000);
    expect(findings.rows).toHaveLength(24);
    expect(findings.typeGroups).toHaveLength(24);
    expect(findings.resourceTypeGroups).toHaveLength(24);
    if (result.kind === "validated_candidate") {
      const checked = prepareQualifiedEnvelope(TOOL, result.envelope, GuardDutyFindingDetailFindings);
      expect(checked.ok).toBe(true);
      expect(result.envelope.impact.affected_resources).toHaveLength(24);
    }
    expect(assessGuardDutyFindingDetail({...input, rows: [...rows].reverse()}, now)).toEqual(result);
  });
});
