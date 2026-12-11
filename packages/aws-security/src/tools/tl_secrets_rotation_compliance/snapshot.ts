// Supplied rotation timing observations only; no provider client or secret access.
import { z } from "zod";
import {
  observationId, epochSeconds, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_secrets_rotation_timing_snapshot";
const maxCompletionAgeSeconds = z.number().int().min(0).max(31_622_400);
const reviewHorizonSeconds = z.number().int().min(0).max(2_678_400);
const signedSeconds = z.number().int().min(-4_102_444_799).max(4_102_444_799);
const count = z.number().int().min(0).max(24);
const recordState = z.enum(["recorded", "none_recorded", "unknown"]);
const row = z.strictObject({
  alias: observationId,
  configuration: z.enum(["enabled", "disabled", "unknown"]),
  completionState: recordState,
  lastCompletedAt: epochSeconds.nullable(),
  deadlineState: recordState,
  nextDeadlineAt: epochSeconds.nullable(),
});

export const RotationTimingInput = z.strictObject({
  scopeAlias: observationId,
  asOf: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_rotation_timing_observations"),
  maxCompletionAgeSeconds,
  reviewHorizonSeconds,
  rows: z.array(row).min(1).max(24),
}).superRefine((s, ctx) => {
  if (new Set(s.rows.map(r => r.alias)).size !== s.rows.length) {
    ctx.addIssue({code: "custom", message: "Duplicate observation alias"});
  }
  for (const r of s.rows) {
    if ((r.completionState === "recorded") !== (r.lastCompletedAt !== null)
      || (r.deadlineState === "recorded") !== (r.nextDeadlineAt !== null)) {
      ctx.addIssue({code: "custom", message: "Inconsistent rotation record state and timestamp"});
    }
  }
});

export const RotationTimingFindings = z.strictObject({
  scopeAlias: observationId,
  asOf: epochSeconds,
  selectionState: RotationTimingInput.shape.selectionState,
  basis: RotationTimingInput.shape.basis,
  maxCompletionAgeSeconds,
  reviewHorizonSeconds,
  rows: z.array(row.extend({
    secondsSinceCompletion: signedSeconds.nullable(),
    secondsUntilDeadline: signedSeconds.nullable(),
    completionCheck: z.enum([
      "within_age_limit", "over_age_limit", "after_assessment", "none_recorded", "unknown",
    ]),
    deadlineCheck: z.enum([
      "past_deadline", "at_deadline", "within_review_horizon", "beyond_review_horizon",
      "none_recorded", "unknown",
    ]),
  })).min(1).max(24),
  counts: z.strictObject({
    selected: count,
    configurationEnabled: count,
    configurationDisabled: count,
    configurationUnknown: count,
    ageComparable: count,
    ageWithinLimit: count,
    ageOverLimit: count,
    completionAfterAssessment: count,
    completionNoneRecorded: count,
    completionUnknown: count,
    deadlineRecorded: count,
    deadlinePast: count,
    deadlineAtAssessment: count,
    deadlineWithinReviewHorizon: count,
    deadlineBeyondReviewHorizon: count,
    deadlineNoneRecorded: count,
    deadlineUnknown: count,
  }),
  overAgeSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof RotationTimingFindings>;
type Row = Findings["rows"][number];

export function assessRotationTiming(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = RotationTimingInput.parse(raw);
  const rows = s.rows.map<Row>(r => {
    const secondsSinceCompletion = r.lastCompletedAt === null ? null : s.asOf - r.lastCompletedAt;
    const secondsUntilDeadline = r.nextDeadlineAt === null ? null : r.nextDeadlineAt - s.asOf;
    let completionCheck: Row["completionCheck"] = r.completionState === "none_recorded"
      ? "none_recorded" : "unknown";
    if (secondsSinceCompletion !== null) {
      completionCheck = secondsSinceCompletion < 0 ? "after_assessment"
        : secondsSinceCompletion <= s.maxCompletionAgeSeconds ? "within_age_limit" : "over_age_limit";
    }
    let deadlineCheck: Row["deadlineCheck"] = r.deadlineState === "none_recorded"
      ? "none_recorded" : "unknown";
    if (secondsUntilDeadline !== null) {
      deadlineCheck = secondsUntilDeadline < 0 ? "past_deadline"
        : secondsUntilDeadline === 0 ? "at_deadline"
        : secondsUntilDeadline <= s.reviewHorizonSeconds ? "within_review_horizon" : "beyond_review_horizon";
    }
    return {...r, secondsSinceCompletion, secondsUntilDeadline, completionCheck, deadlineCheck};
  }).sort((a, b) => compare(a.alias, b.alias));
  const completionCount = (check: Row["completionCheck"]) => rows.filter(r => r.completionCheck === check).length;
  const deadlineCount = (check: Row["deadlineCheck"]) => rows.filter(r => r.deadlineCheck === check).length;
  const ageWithinLimit = completionCount("within_age_limit");
  const ageOverLimit = completionCount("over_age_limit");
  const ageComparable = ageWithinLimit + ageOverLimit;
  const deadlinePast = deadlineCount("past_deadline");
  const deadlineAtAssessment = deadlineCount("at_deadline");
  const deadlineWithinReviewHorizon = deadlineCount("within_review_horizon");
  const deadlineBeyondReviewHorizon = deadlineCount("beyond_review_horizon");
  const counts = {
    selected: rows.length,
    configurationEnabled: rows.filter(r => r.configuration === "enabled").length,
    configurationDisabled: rows.filter(r => r.configuration === "disabled").length,
    configurationUnknown: rows.filter(r => r.configuration === "unknown").length,
    ageComparable, ageWithinLimit, ageOverLimit,
    completionAfterAssessment: completionCount("after_assessment"),
    completionNoneRecorded: completionCount("none_recorded"),
    completionUnknown: completionCount("unknown"),
    deadlineRecorded: deadlinePast + deadlineAtAssessment + deadlineWithinReviewHorizon + deadlineBeyondReviewHorizon,
    deadlinePast, deadlineAtAssessment, deadlineWithinReviewHorizon, deadlineBeyondReviewHorizon,
    deadlineNoneRecorded: deadlineCount("none_recorded"),
    deadlineUnknown: deadlineCount("unknown"),
  };
  const findings = RotationTimingFindings.parse({
    scopeAlias: s.scopeAlias, asOf: s.asOf, selectionState: s.selectionState, basis: s.basis,
    maxCompletionAgeSeconds: s.maxCompletionAgeSeconds, reviewHorizonSeconds: s.reviewHorizonSeconds,
    rows, counts, overAgeSharePercent: ageComparable ? pct(ageOverLimit, ageComparable) : null,
  });
  if (findings.overAgeSharePercent === null) {
    return {kind: "not_scored", reason: "insufficient_evidence", findings};
  }
  const coverage = ageComparable / counts.selected;
  const partial = s.selectionState === "partial" || ageComparable < counts.selected
    || counts.configurationUnknown > 0 || counts.deadlineUnknown > 0;
  const affected = rows.filter(r => r.completionCheck === "over_age_limit"
    || r.completionCheck === "after_assessment" || r.deadlineCheck === "past_deadline"
    || r.deadlineCheck === "at_deadline" || r.deadlineCheck === "within_review_horizon").map(r => r.alias);
  return snapshotReport({
    tool: TOOL,
    scope: {
      scope: s.scopeAlias, as_of: s.asOf, max_completion_age_seconds: s.maxCompletionAgeSeconds,
      review_horizon_seconds: s.reviewHorizonSeconds, source: "supplied anonymous rotation timing observations",
    },
    decision: {
      verdict: partial ? "partial_rotation_timing_observations" : "observed_rotation_timing",
      headline: ageOverLimit + " / " + ageComparable + " comparable supplied completion records exceed the age limit.",
      score: findings.overAgeSharePercent,
      score_semantics: "Over-age records / supplied completion records at or before asOf (%); completion-age review only, not compliance, security or rotation-success assurance.",
      confidence: coverage,
      counts,
      rationale: [
        "Exact age-limit equality is within the limit. Future completion records, absent records and unknown completion evidence are excluded from the age denominator and retained in findings.",
        "Configuration and recorded deadline comparisons are independent observations. Deadline equality is distinct from a past deadline; a positive review horizon includes its endpoint.",
      ],
    },
    sources: [{source: "supplied_rotation_timing_observations", status: partial ? "degraded" : "ok", records: rows.length}],
    degraded: partial ? [{
      source: "supplied_rotation_timing_observations", code: "partial_data",
      reason: "Partial selection, completion records without a usable age, or unknown configuration or deadline evidence.",
      impact: "Unscorable completion rows are excluded from the age percentage. Known configuration and deadlines remain independent; no fleet extrapolation.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected,
    impact: "Review aliases identify over-age or future completion records and recorded deadlines at, past or within the horizon only; no actual operational impact, compliance, security, credential usability or rotation-success guarantee.",
    skillPath: "packages/aws-security/src/tools/tl_secrets_rotation_compliance/MIGRATION.md",
    rules: [
      "Completion-age scoring uses recorded completion times at or before asOf. A zero age is observed timing; null preserves absent or unknown evidence. No creation-time fallback is used.",
      "Recorded deadlines retain signed deltas independently of configuration and completion evidence. A temporal flag does not prove that rotation failed or will occur, or that the two records refer to the same attempt.",
      "No provider access, secret values, configuration changes or automatic remediation. Configuration and timing do not certify policy compliance or security; supplied provenance is not independently verified.",
    ],
    findings,
  }, now);
}
