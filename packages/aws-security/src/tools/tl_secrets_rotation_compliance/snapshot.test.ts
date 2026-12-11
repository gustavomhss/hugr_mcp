import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  assessRotationTiming, RotationTimingInput, RotationTimingFindings, TOOL,
} from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const recorded = (
  alias: string, lastCompletedAt: number, nextDeadlineAt: number,
  configuration: "enabled" | "disabled" | "unknown" = "enabled",
) => ({
  alias, configuration, completionState: "recorded" as const, lastCompletedAt,
  deadlineState: "recorded" as const, nextDeadlineAt,
});
const base = () => ({
  scopeAlias: "sample", asOf: 1000, selectionState: "complete",
  basis: "supplied_rotation_timing_observations", maxCompletionAgeSeconds: 100,
  reviewHorizonSeconds: 20,
  rows: [
    {alias: "f_unknown", configuration: "unknown", completionState: "unknown", lastCompletedAt: null, deadlineState: "unknown", nextDeadlineAt: null},
    recorded("c_future", 1001, 1021),
    recorded("a_fresh", 900, 1020),
    {alias: "e_no_completion", configuration: "disabled", completionState: "none_recorded", lastCompletedAt: null, deadlineState: "recorded", nextDeadlineAt: 999},
    {alias: "d_no_deadline", configuration: "disabled", completionState: "recorded", lastCompletedAt: 800, deadlineState: "none_recorded", nextDeadlineAt: null},
    recorded("b_at_assessment", 1000, 1000, "unknown"),
  ],
});
const assess = (raw: unknown = base()) => {
  const result = assessRotationTiming(raw, now);
  if (result.kind !== "validated_candidate") throw Error("expected scored report");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, RotationTimingFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
};

describe(TOOL, () => {
  it("retains independent completion, deadline and configuration evidence with an age-only denominator", () => {
    const e = assess();
    expect(e.findings.rows).toEqual([
      {...recorded("a_fresh", 900, 1020), secondsSinceCompletion: 100, secondsUntilDeadline: 20, completionCheck: "within_age_limit", deadlineCheck: "within_review_horizon"},
      {...recorded("b_at_assessment", 1000, 1000, "unknown"), secondsSinceCompletion: 0, secondsUntilDeadline: 0, completionCheck: "within_age_limit", deadlineCheck: "at_deadline"},
      {...recorded("c_future", 1001, 1021), secondsSinceCompletion: -1, secondsUntilDeadline: 21, completionCheck: "after_assessment", deadlineCheck: "beyond_review_horizon"},
      {alias: "d_no_deadline", configuration: "disabled", completionState: "recorded", lastCompletedAt: 800, deadlineState: "none_recorded", nextDeadlineAt: null, secondsSinceCompletion: 200, secondsUntilDeadline: null, completionCheck: "over_age_limit", deadlineCheck: "none_recorded"},
      {alias: "e_no_completion", configuration: "disabled", completionState: "none_recorded", lastCompletedAt: null, deadlineState: "recorded", nextDeadlineAt: 999, secondsSinceCompletion: null, secondsUntilDeadline: -1, completionCheck: "none_recorded", deadlineCheck: "past_deadline"},
      {alias: "f_unknown", configuration: "unknown", completionState: "unknown", lastCompletedAt: null, deadlineState: "unknown", nextDeadlineAt: null, secondsSinceCompletion: null, secondsUntilDeadline: null, completionCheck: "unknown", deadlineCheck: "unknown"},
    ]);
    expect(e.findings.counts).toEqual({
      selected: 6, configurationEnabled: 2, configurationDisabled: 2, configurationUnknown: 2,
      ageComparable: 3, ageWithinLimit: 2, ageOverLimit: 1,
      completionAfterAssessment: 1, completionNoneRecorded: 1, completionUnknown: 1,
      deadlineRecorded: 4, deadlinePast: 1, deadlineAtAssessment: 1,
      deadlineWithinReviewHorizon: 1, deadlineBeyondReviewHorizon: 1,
      deadlineNoneRecorded: 1, deadlineUnknown: 1,
    });
    expect(e.findings.overAgeSharePercent).toBe(33.33);
    expect(e.decision).toMatchObject({score: 33.33, confidence: 0.5, verdict: "partial_rotation_timing_observations"});
    expect(e.decision.counts).toEqual(e.findings.counts);
    expect(e.impact.affected_resources).toEqual(["a_fresh", "b_at_assessment", "c_future", "d_no_deadline", "e_no_completion"]);
    expect(e.decision.score_semantics).toContain("not compliance, security or rotation-success assurance");
    expect(e.impact.summary).toContain("no actual operational impact");
    expect(e.next_actions).toEqual([]);
  });

  it.each([
    {lastCompletedAt: 899, age: 101, check: "over_age_limit", score: 100},
    {lastCompletedAt: 900, age: 100, check: "within_age_limit", score: 0},
    {lastCompletedAt: 901, age: 99, check: "within_age_limit", score: 0},
    {lastCompletedAt: 1000, age: 0, check: "within_age_limit", score: 0},
  ])("uses the inclusive completion age limit for timestamp $lastCompletedAt", ({lastCompletedAt, age, check, score}) => {
    const e = assess({...base(), rows: [recorded("a", lastCompletedAt, 1100)]});
    expect(e.findings.rows[0]).toMatchObject({secondsSinceCompletion: age, completionCheck: check});
    expect(e.decision).toMatchObject({score, confidence: 1, verdict: "observed_rotation_timing"});
  });

  it.each([
    {nextDeadlineAt: 999, delta: -1, check: "past_deadline"},
    {nextDeadlineAt: 1000, delta: 0, check: "at_deadline"},
    {nextDeadlineAt: 1001, delta: 1, check: "within_review_horizon"},
    {nextDeadlineAt: 1020, delta: 20, check: "within_review_horizon"},
    {nextDeadlineAt: 1021, delta: 21, check: "beyond_review_horizon"},
  ])("keeps the deadline boundary and inclusive horizon at $nextDeadlineAt", ({nextDeadlineAt, delta, check}) => {
    const e = assess({...base(), rows: [recorded("a", 900, nextDeadlineAt)]});
    expect(e.findings.rows[0]).toMatchObject({secondsUntilDeadline: delta, deadlineCheck: check});
    expect(e.decision.score).toBe(0);
  });

  it("supports zero limits without treating future completion or a past deadline as equality", () => {
    const e = assess({...base(), maxCompletionAgeSeconds: 0, reviewHorizonSeconds: 0, rows: [
      recorded("a", 999, 999), recorded("b", 1000, 1000), recorded("c", 1001, 1001),
    ]});
    expect(e.findings.rows.map(r => [r.completionCheck, r.deadlineCheck])).toEqual([
      ["over_age_limit", "past_deadline"], ["within_age_limit", "at_deadline"],
      ["after_assessment", "beyond_review_horizon"],
    ]);
    expect(e.findings.counts).toMatchObject({ageComparable: 2, ageOverLimit: 1, completionAfterAssessment: 1});
    expect(e.decision).toMatchObject({score: 50, confidence: 2 / 3});
  });

  it("accepts maximum limits and separates their exact endpoints from the following second", () => {
    const asOf = 40_000_000;
    const e = assess({...base(), asOf, maxCompletionAgeSeconds: 31_622_400, reviewHorizonSeconds: 2_678_400, rows: [
      recorded("a", 8_377_600, 42_678_400), recorded("b", 8_377_599, 42_678_401),
    ]});
    expect(e.findings.rows.map(r => [r.secondsSinceCompletion, r.secondsUntilDeadline, r.completionCheck, r.deadlineCheck])).toEqual([
      [31_622_400, 2_678_400, "within_age_limit", "within_review_horizon"],
      [31_622_401, 2_678_401, "over_age_limit", "beyond_review_horizon"],
    ]);
    expect(e.decision.score).toBe(50);
    for (const [field, maximum] of [["maxCompletionAgeSeconds", 31_622_400], ["reviewHorizonSeconds", 2_678_400]] as const) {
      for (const value of [-1, 0.5, maximum + 1, null, "100", Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(RotationTimingInput.safeParse({...base(), [field]: value}).success).toBe(false);
      }
    }
  });

  it("does not make configuration or deadline status part of the completion-age score", () => {
    const enabled = assess({...base(), rows: [recorded("a", 900, 1100)]});
    const disabled = assess({...base(), rows: [recorded("a", 900, 800, "disabled")]});
    expect(enabled.decision).toMatchObject({score: 0, confidence: 1, verdict: "observed_rotation_timing"});
    expect(disabled.decision).toMatchObject({score: 0, confidence: 1, verdict: "observed_rotation_timing"});
    expect(disabled.findings.rows[0]).toMatchObject({configuration: "disabled", completionCheck: "within_age_limit", deadlineCheck: "past_deadline"});
    expect(disabled.findings.counts).toMatchObject({configurationDisabled: 1, ageComparable: 1, deadlinePast: 1});
    const unknown = assess({...base(), rows: [recorded("a", 800, 1100, "unknown")]});
    expect(unknown.decision).toMatchObject({score: 100, confidence: 1, verdict: "partial_rotation_timing_observations"});
    expect(unknown.findings.rows[0]).toMatchObject({configuration: "unknown", secondsSinceCompletion: 200, secondsUntilDeadline: 100});
    expect(unknown.degraded).toHaveLength(1);
  });

  it("distinguishes a known absent deadline from an unknown deadline without inventing a schedule", () => {
    const noDeadline = {...recorded("a", 900, 1100), deadlineState: "none_recorded", nextDeadlineAt: null};
    const absent = assess({...base(), rows: [noDeadline]});
    expect(absent.decision).toMatchObject({score: 0, confidence: 1, verdict: "observed_rotation_timing"});
    expect(absent.findings.rows[0]).toMatchObject({deadlineCheck: "none_recorded", secondsUntilDeadline: null});
    expect(absent.findings.counts).toMatchObject({deadlineRecorded: 0, deadlineNoneRecorded: 1, deadlineUnknown: 0});
    const unknown = assess({...base(), rows: [{...noDeadline, deadlineState: "unknown"}]});
    expect(unknown.decision).toMatchObject({score: 0, confidence: 1, verdict: "partial_rotation_timing_observations"});
    expect(unknown.findings.rows[0]).toMatchObject({deadlineCheck: "unknown", secondsUntilDeadline: null});
    expect(unknown.findings.counts).toMatchObject({deadlineRecorded: 0, deadlineNoneRecorded: 0, deadlineUnknown: 1});
  });

  it("marks a partial selection explicitly while retaining full selected-row age coverage", () => {
    const e = assess({...base(), selectionState: "partial", rows: [recorded("a", 900, 1100)]});
    expect(e.decision).toMatchObject({score: 0, confidence: 1, verdict: "partial_rotation_timing_observations"});
    expect(e.join.sources[0]?.status).toBe("degraded");
    expect(e.degraded).toHaveLength(1);
    expect(e.findings.selectionState).toBe("partial");
  });

  it("retains future completion, known deadline and absent-versus-unknown evidence without an age denominator", () => {
    const input = {...base(), rows: [
      {alias: "z_unknown", configuration: "unknown", completionState: "unknown", lastCompletedAt: null, deadlineState: "unknown", nextDeadlineAt: null},
      {alias: "b_none", configuration: "disabled", completionState: "none_recorded", lastCompletedAt: null, deadlineState: "none_recorded", nextDeadlineAt: null},
      recorded("a_future", 1001, 999),
    ]};
    const result = assessRotationTiming(input, now);
    if (result.kind !== "not_scored") throw Error("expected unscored findings");
    expect(result).toEqual({
      kind: "not_scored", reason: "insufficient_evidence",
      findings: {
        scopeAlias: "sample", asOf: 1000, selectionState: "complete",
        basis: "supplied_rotation_timing_observations", maxCompletionAgeSeconds: 100, reviewHorizonSeconds: 20,
        rows: [
          {...recorded("a_future", 1001, 999), secondsSinceCompletion: -1, secondsUntilDeadline: -1, completionCheck: "after_assessment", deadlineCheck: "past_deadline"},
          {alias: "b_none", configuration: "disabled", completionState: "none_recorded", lastCompletedAt: null, deadlineState: "none_recorded", nextDeadlineAt: null, secondsSinceCompletion: null, secondsUntilDeadline: null, completionCheck: "none_recorded", deadlineCheck: "none_recorded"},
          {alias: "z_unknown", configuration: "unknown", completionState: "unknown", lastCompletedAt: null, deadlineState: "unknown", nextDeadlineAt: null, secondsSinceCompletion: null, secondsUntilDeadline: null, completionCheck: "unknown", deadlineCheck: "unknown"},
        ],
        counts: {
          selected: 3, configurationEnabled: 1, configurationDisabled: 1, configurationUnknown: 1,
          ageComparable: 0, ageWithinLimit: 0, ageOverLimit: 0,
          completionAfterAssessment: 1, completionNoneRecorded: 1, completionUnknown: 1,
          deadlineRecorded: 1, deadlinePast: 1, deadlineAtAssessment: 0,
          deadlineWithinReviewHorizon: 0, deadlineBeyondReviewHorizon: 0,
          deadlineNoneRecorded: 1, deadlineUnknown: 1,
        },
        overAgeSharePercent: null,
      },
    });
    expect(assessRotationTiming({...input, rows: [...input.rows].reverse()}, now)).toEqual(result);
    expect(result).not.toHaveProperty("envelope");
    expect(result.findings).not.toHaveProperty("decision");
  });

  it.each(["none_recorded", "unknown"] as const)("retains known deadlines and configuration when every completion is %s", completionState => {
    const result = assessRotationTiming({...base(), rows: [{
      alias: "a", configuration: "enabled", completionState, lastCompletedAt: null,
      deadlineState: "recorded", nextDeadlineAt: 1000,
    }]}, now);
    expect(result).toMatchObject({kind: "not_scored", reason: "insufficient_evidence", findings: {
      overAgeSharePercent: null,
      counts: {selected: 1, configurationEnabled: 1, ageComparable: 0, deadlineRecorded: 1, deadlineAtAssessment: 1},
      rows: [{completionState, completionCheck: completionState, secondsSinceCompletion: null, secondsUntilDeadline: 0, deadlineCheck: "at_deadline"}],
    }});
  });

  it("rejects every recorded/null and unrecorded/timestamp contradiction", () => {
    const invalidRows = [
      {...recorded("a", 900, 1100), lastCompletedAt: null},
      {...recorded("a", 900, 1100), nextDeadlineAt: null},
      {...recorded("a", 900, 1100), completionState: "none_recorded"},
      {...recorded("a", 900, 1100), completionState: "unknown"},
      {...recorded("a", 900, 1100), deadlineState: "none_recorded"},
      {...recorded("a", 900, 1100), deadlineState: "unknown"},
      {...recorded("a", 900, 1100), completionState: "none_recorded", lastCompletedAt: undefined},
      {...recorded("a", 900, 1100), deadlineState: "none_recorded", nextDeadlineAt: undefined},
      {...recorded("a", 900, 1100), completionState: "missing"},
      {...recorded("a", 900, 1100), deadlineState: "missing"},
      {...recorded("a", 900, 1100), configuration: "not_configured"},
    ];
    for (const r of invalidRows) {
      expect(RotationTimingInput.safeParse({...base(), rows: [r]}).success).toBe(false);
    }
  });

  it("enforces integer epoch bounds without accepting timestamps in another unit or format", () => {
    for (const value of [0, -1, 1.5, 4_102_444_801, "1000", null, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(RotationTimingInput.safeParse({...base(), asOf: value}).success).toBe(false);
      expect(RotationTimingInput.safeParse({...base(), rows: [{...recorded("a", 900, 1100), lastCompletedAt: value}]}).success).toBe(false);
      expect(RotationTimingInput.safeParse({...base(), rows: [{...recorded("a", 900, 1100), nextDeadlineAt: value}]}).success).toBe(false);
    }
  });

  it("rejects unsupported provider, secret and creation fields", () => {
    for (const raw of [
      {...base(), basis: "live_secrets"}, {...base(), selectionState: "unavailable"},
      {...base(), accountId: "unsupported"}, {...base(), secretValue: "unsupported"},
      ...["SecretString", "SecretBinary", "Name", "ARN", "CreatedDate", "createdAt", "RotationRules", "credential", "description"].map(field =>
        ({...base(), rows: [{...recorded("a", 900, 1100), [field]: "unsupported"}]})),
    ]) {
      expect(RotationTimingInput.safeParse(raw).success).toBe(false);
      expect(() => assessRotationTiming(raw, now)).toThrow();
    }
    for (const alias of ["", "x".repeat(49), "secret.example", "a/b", "a b", "arn:example"]) {
      expect(RotationTimingInput.safeParse({...base(), scopeAlias: alias}).success).toBe(false);
      expect(RotationTimingInput.safeParse({...base(), rows: [recorded(alias, 900, 1100)]}).success).toBe(false);
    }
  });

  it("rejects duplicate aliases and selections outside one through twenty-four rows", () => {
    for (const rows of [[], [recorded("a", 900, 1100), recorded("a", 800, 999, "disabled")],
      Array.from({length: 25}, (_, i) => recorded("a" + i, 900, 1100)),
    ]) expect(RotationTimingInput.safeParse({...base(), rows}).success).toBe(false);
  });

  it("sorts deterministically and separates the supplied assessment time from the reporting clock", () => {
    const input = base();
    const e = assess(input);
    expect(assess({...input, rows: [...input.rows].reverse()})).toEqual(e);
    expect(assess({...input, rows: [...input.rows.slice(2), ...input.rows.slice(0, 2)]})).toEqual(e);
    const later = assessRotationTiming(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("expected scored report");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains a maximum selection and signed timestamp bounds below 20,000 scored envelope bytes", () => {
    const rows = Array.from({length: 24}, (_, i) =>
      recorded("a" + String(i).padStart(2, "0") + "x".repeat(45), 1, 1, "unknown"));
    const input = {...base(), scopeAlias: "s".repeat(48), asOf: 4_102_444_800,
      maxCompletionAgeSeconds: 31_622_400, reviewHorizonSeconds: 2_678_400, rows};
    const e = assess(input);
    expect(e.findings.rows).toHaveLength(24);
    expect(e.impact.affected_resources).toHaveLength(24);
    expect(e.findings.rows.every(r => r.secondsSinceCompletion === 4_102_444_799
      && r.secondsUntilDeadline === -4_102_444_799)).toBe(true);
    expect(e.decision).toMatchObject({score: 100, confidence: 1});
    expect(assess({...input, rows: [...rows].reverse()})).toEqual(e);
    const checked = prepareQualifiedEnvelope(TOOL, e, RotationTimingFindings);
    if (!checked.ok) throw Error(checked.reason);
    expect(checked.utf8Bytes).toBeLessThan(20_000);
    console.info("HUGR_ACTION_ROTATION_REFERENCE " + JSON.stringify({
      tool: TOOL, kind: "scored", rows: 24, inputBytes: Buffer.byteLength(JSON.stringify(input)),
      envelopeBytes: checked.utf8Bytes, providerCalls: 0,
    }));
  });

  it("retains maximum unscored records below 20,000 canonical record bytes", () => {
    const rows = Array.from({length: 24}, (_, i) =>
      recorded("a" + String(i).padStart(2, "0") + "x".repeat(45), 4_102_444_800, 4_102_444_800, "unknown"));
    const input = {...base(), scopeAlias: "s".repeat(48), asOf: 1,
      maxCompletionAgeSeconds: 31_622_400, reviewHorizonSeconds: 2_678_400, rows};
    const result = assessRotationTiming(input, now);
    if (result.kind !== "not_scored") throw Error("expected unscored findings");
    expect(result.findings.rows).toHaveLength(24);
    expect(result.findings.rows.every(r => r.secondsSinceCompletion === -4_102_444_799
      && r.secondsUntilDeadline === 4_102_444_799 && r.completionCheck === "after_assessment"
      && r.deadlineCheck === "beyond_review_horizon")).toBe(true);
    expect(result.findings.counts).toMatchObject({ageComparable: 0, completionAfterAssessment: 24, deadlineRecorded: 24});
    expect(result.findings.overAgeSharePercent).toBeNull();
    expect(RotationTimingFindings.parse(result.findings)).toEqual(result.findings);
    expect(assessRotationTiming({...input, rows: [...rows].reverse()}, now)).toEqual(result);
    const unscored = {protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: result.findings};
    const unscoredRecordBytes = Buffer.byteLength(JSON.stringify(unscored));
    expect(unscoredRecordBytes).toBeLessThan(20_000);
    console.info("HUGR_ACTION_ROTATION_REFERENCE " + JSON.stringify({
      tool: TOOL, kind: "unscored", rows: 24, inputBytes: Buffer.byteLength(JSON.stringify(input)),
      unscoredRecordBytes, providerCalls: 0,
    }));
  });
});
