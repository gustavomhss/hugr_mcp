// Bounded offline threshold checks over supplied normalized finding observations.
// Thresholds are caller policy; this does not infer Macie coverage or security risk.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_macie_bucket_finding_threshold_snapshot";
const severity = z.enum(["low", "medium", "high"]);
const findingCount = z.number().int().min(0).max(24);
const bucketCount = z.number().int().min(0).max(12);
const threshold = z.number().int().min(1).max(1_000_000);
const bucket = z.strictObject({ alias: observationId, threshold });
const finding = z.strictObject({
  alias: observationId,
  bucketAlias: observationId.nullable(),
  severity: severity.nullable(),
});

export const MacieBucketFindingThresholdInput = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_selected_bucket_finding_observations"),
  findingsState: sourceState,
  minSeverity: severity,
  buckets: z.array(bucket).min(1).max(12),
  findings: z.array(finding).max(24),
}).superRefine((s, ctx) => {
  if (new Set(s.buckets.map(r => r.alias)).size !== s.buckets.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate selected bucket alias" });
  }
  if (new Set(s.findings.map(r => r.alias)).size !== s.findings.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate finding alias" });
  }
  if (s.findingsState === "unavailable" && s.findings.length > 0) {
    ctx.addIssue({ code: "custom", message: "Unavailable findings must contain no observed rows" });
  }
});

const findingObservation = z.strictObject({
  ...finding.shape,
  attribution: z.enum(["selected_bucket", "outside_selection", "unknown"]),
  severityCheck: z.enum(["meets", "below", "unknown"]),
});
const bucketAssessment = z.strictObject({
  ...bucket.shape,
  knownMatchingFindings: findingCount,
  possibleAdditionalSuppliedFindings: findingCount,
  maximumMatchingFindings: findingCount.nullable(),
  thresholdState: z.enum(["reached", "below", "indeterminate"]),
}).superRefine((r, ctx) => {
  if (r.maximumMatchingFindings !== null
    && r.maximumMatchingFindings !== r.knownMatchingFindings + r.possibleAdditionalSuppliedFindings) {
    ctx.addIssue({ code: "custom", message: "Maximum must equal known plus possible supplied matches" });
  }
  const expected = r.knownMatchingFindings >= r.threshold ? "reached"
    : r.maximumMatchingFindings !== null && r.maximumMatchingFindings < r.threshold ? "below" : "indeterminate";
  if (r.thresholdState !== expected) {
    ctx.addIssue({ code: "custom", message: "Threshold state disagrees with retained bounds" });
  }
});

export const MacieBucketFindingThresholdFindings = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: MacieBucketFindingThresholdInput.shape.selectionState,
  basis: MacieBucketFindingThresholdInput.shape.basis,
  findingsState: sourceState,
  minSeverity: severity,
  findings: z.array(findingObservation).max(24),
  buckets: z.array(bucketAssessment).min(1).max(12),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    determinateBucketFraction: z.number().min(0).max(1),
  }),
  counts: z.strictObject({
    selectedBuckets: z.number().int().min(1).max(12),
    suppliedFindings: findingCount,
    selectedBucketAttributedFindings: findingCount,
    outsideSelectionFindings: findingCount,
    unknownBucketFindings: findingCount,
    knownSeverityFindings: findingCount,
    unknownSeverityFindings: findingCount,
    observedQualifyingFindings: findingCount,
    determinateBuckets: bucketCount,
    reachedThresholdBuckets: bucketCount,
    belowThresholdBuckets: bucketCount,
    indeterminateBuckets: bucketCount,
  }),
  reachedThresholdSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((s, ctx) => {
  if (s.buckets.some(r => (r.maximumMatchingFindings === null) !== (s.findingsState !== "complete"))) {
    ctx.addIssue({ code: "custom", message: "Finite upper bounds require complete supplied findings" });
  }
});

export type MacieBucketFindingThresholdObservation = z.infer<typeof MacieBucketFindingThresholdInput>;
export type MacieBucketFindingThresholdResult = z.infer<typeof MacieBucketFindingThresholdFindings>;
const severityRank = { low: 0, medium: 1, high: 2 } as const;

export function assessMacieBucketFindingThreshold(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<MacieBucketFindingThresholdResult> {
  const s = MacieBucketFindingThresholdInput.parse(raw);
  const selected = new Set(s.buckets.map(r => r.alias));
  const findings: z.infer<typeof findingObservation>[] = s.findings.map((r): z.infer<typeof findingObservation> => ({
    ...r,
    attribution: r.bucketAlias === null ? "unknown"
      : selected.has(r.bucketAlias) ? "selected_bucket" : "outside_selection",
    severityCheck: r.severity === null ? "unknown"
      : severityRank[r.severity] >= severityRank[s.minSeverity] ? "meets" : "below",
  })).sort((a, b) => compare(a.alias, b.alias));
  const buckets: z.infer<typeof bucketAssessment>[] = s.buckets.map((r): z.infer<typeof bucketAssessment> => {
    const knownMatchingFindings = findings.filter(f => f.bucketAlias === r.alias && f.severityCheck === "meets").length;
    const possibleAdditionalSuppliedFindings = findings.filter(f =>
      (f.bucketAlias === null && f.severityCheck !== "below")
      || (f.bucketAlias === r.alias && f.severityCheck === "unknown")).length;
    const maximumMatchingFindings = s.findingsState === "complete"
      ? knownMatchingFindings + possibleAdditionalSuppliedFindings : null;
    const thresholdState = knownMatchingFindings >= r.threshold ? "reached"
      : maximumMatchingFindings !== null && maximumMatchingFindings < r.threshold ? "below" : "indeterminate";
    return { ...r, knownMatchingFindings, possibleAdditionalSuppliedFindings, maximumMatchingFindings, thresholdState };
  }).sort((a, b) => compare(a.alias, b.alias));
  const reachedThresholdBuckets = buckets.filter(r => r.thresholdState === "reached").length;
  const belowThresholdBuckets = buckets.filter(r => r.thresholdState === "below").length;
  const determinateBuckets = reachedThresholdBuckets + belowThresholdBuckets;
  const determinateBucketFraction = determinateBuckets / buckets.length;
  const unknownBucketFindings = findings.filter(r => r.bucketAlias === null).length;
  const unknownSeverityFindings = findings.filter(r => r.severity === null).length;
  const partial = s.selectionState === "partial" || s.findingsState !== "complete"
    || unknownBucketFindings > 0 || unknownSeverityFindings > 0;
  const counts = {
    selectedBuckets: buckets.length,
    suppliedFindings: findings.length,
    selectedBucketAttributedFindings: findings.filter(r => r.attribution === "selected_bucket").length,
    outsideSelectionFindings: findings.filter(r => r.attribution === "outside_selection").length,
    unknownBucketFindings,
    knownSeverityFindings: findings.length - unknownSeverityFindings,
    unknownSeverityFindings,
    observedQualifyingFindings: findings.filter(r => r.severityCheck === "meets").length,
    determinateBuckets, reachedThresholdBuckets, belowThresholdBuckets,
    indeterminateBuckets: buckets.length - determinateBuckets,
  };
  const result = MacieBucketFindingThresholdFindings.parse({
    scopeAlias: s.scopeAlias, capturedAt: s.capturedAt, selectionState: s.selectionState,
    basis: s.basis, findingsState: s.findingsState, minSeverity: s.minSeverity,
    findings, buckets, counts,
    coverage: { state: partial ? "partial" : "complete", determinateBucketFraction },
    reachedThresholdSharePercent: determinateBuckets > 0 ? pct(reachedThresholdBuckets, determinateBuckets) : null,
  });
  if (result.reachedThresholdSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings: result };
  }
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied selected bucket finding observations" },
    decision: {
      verdict: partial ? "partial_bucket_threshold_evidence" : "observed_bucket_threshold_evidence",
      headline: reachedThresholdBuckets + " / " + determinateBuckets
        + " determinate selected buckets reach the supplied qualifying-finding threshold.",
      score: result.reachedThresholdSharePercent,
      score_semantics: "Selected buckets definitely reaching their caller-supplied finding threshold / selected buckets with a determinate threshold result (%); descriptive selection, not calibrated security risk or Macie coverage.",
      confidence: determinateBucketFraction,
      counts,
      rationale: [
        "A threshold is reached when known attributed findings meeting the minimum severity are at least the supplied threshold, including equality.",
        "Below requires a complete supplied finding list and a per-bucket upper bound below threshold. Partial or unavailable lists have no finite upper bound; unknown attribution and severity preserve possible supplied matches.",
        "The same unknown-attribution finding can contribute to several alternative per-bucket upper bounds, never to known counts. These alternative bounds must not be summed.",
        "The score denominator excludes indeterminate buckets. Confidence is the determinate selected-bucket fraction, not a probability. Source and selection completeness remain caller assertions.",
      ],
    },
    sources: [{ source: "supplied_bucket_findings", status: partial ? "degraded" : "ok", records: findings.length }],
    degraded: partial ? [{
      source: "supplied_bucket_findings", code: "partial_data",
      reason: "Incomplete selection/list or at least one finding with unknown bucket attribution or severity.",
      impact: "Unknown or omitted findings can change bucket conclusions; the descriptive score covers determinate selected buckets only.",
      confidence_penalty: 1 - determinateBucketFraction,
    }] : [],
    affected: [],
    impact: "Caller-threshold comparison only; no sensitive-data inventory, exposure, remediation, live Macie completeness or security assurance is established.",
    skillPath: "packages/aws-security-ext/src/tools/tl_macie_finding_summary/MIGRATION.md",
    rules: [
      "Supply one to 12 anonymous selected bucket aliases with positive integer thresholds and at most 24 unique normalized finding observations. No raw finding payloads or provider identifiers.",
      "Preserve known empty, partial empty and unavailable findings. Unknown bucket and severity remain null; known findings outside the selected buckets remain visible and do not count toward their thresholds.",
      "This is offline-only analysis with no provider calls, credentials, persistence or operational action; the original live handler remains unqualified.",
    ],
    findings: result,
  }, now);
}
