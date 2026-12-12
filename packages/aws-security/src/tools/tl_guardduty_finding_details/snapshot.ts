// Bounded supplied GuardDuty detail observations. No provider client or I/O.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_guardduty_finding_detail_snapshot";
const severity = z.number().min(0).max(10);
const count = z.number().int().min(0).max(24);
const thresholdCheck = z.enum(["at_or_above", "below", "unknown"]);
const observation = z.strictObject({
  alias: observationId,
  severity: severity.nullable(),
  typeAlias: observationId.nullable(),
  resourceTypeAlias: observationId.nullable(),
  updatedAt: epochSeconds.nullable(),
});
const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  sourceState,
  basis: z.literal("supplied_guardduty_finding_details"),
  minimumSeverity: severity,
};
type Observation = z.infer<typeof observation>;
type ThresholdCheck = z.infer<typeof thresholdCheck>;

function validateObservations(
  s: {sourceState: z.infer<typeof sourceState>; capturedAt: number; rows: Observation[]},
  ctx: z.RefinementCtx,
): void {
  if (new Set(s.rows.map(r => r.alias)).size !== s.rows.length) {
    ctx.addIssue({code: "custom", path: ["rows"], message: "Duplicate finding alias"});
  }
  if (s.sourceState === "unavailable" && s.rows.length) {
    ctx.addIssue({code: "custom", path: ["rows"], message: "Unavailable source cannot supply finding rows"});
  }
  for (const [i, row] of s.rows.entries()) {
    if (row.updatedAt !== null && row.updatedAt > s.capturedAt) {
      ctx.addIssue({code: "custom", path: ["rows", i, "updatedAt"], message: "Finding update cannot be later than capture"});
    }
  }
}

export const GuardDutyFindingDetailInput = z.strictObject({
  ...context,
  rows: z.array(observation).max(24),
}).superRefine(validateObservations);

const detail = observation.extend({
  thresholdCheck,
  updateAgeSeconds: z.number().int().min(0).max(4_102_444_799).nullable(),
});
type Detail = z.infer<typeof detail>;
const group = z.strictObject({
  alias: observationId,
  selected: count,
  atOrAboveThreshold: count,
  belowThreshold: count,
  severityUnknown: count,
});
const countsSchema = z.strictObject({
  selected: count,
  severityKnown: count,
  atOrAboveThreshold: count,
  belowThreshold: count,
  severityUnknown: count,
  typeKnown: count,
  typeUnknown: count,
  resourceTypeKnown: count,
  resourceTypeUnknown: count,
  updatedAtKnown: count,
  updatedAtUnknown: count,
  fullyObserved: count,
});

function classify(value: number | null, minimum: number): ThresholdCheck {
  return value === null ? "unknown" : value >= minimum ? "at_or_above" : "below";
}

function orderDetails(a: Observation, b: Observation): number {
  if (a.severity === null && b.severity !== null) return 1;
  if (a.severity !== null && b.severity === null) return -1;
  return (b.severity ?? 0) - (a.severity ?? 0) || compare(a.alias, b.alias);
}

function groupDetails(rows: Detail[], key: "typeAlias" | "resourceTypeAlias") {
  const aliases = [...new Set(rows.flatMap(r => r[key] === null ? [] : [r[key]!]))].sort(compare);
  return aliases.map(alias => {
    const members = rows.filter(r => r[key] === alias);
    return {
      alias, selected: members.length,
      atOrAboveThreshold: members.filter(r => r.thresholdCheck === "at_or_above").length,
      belowThreshold: members.filter(r => r.thresholdCheck === "below").length,
      severityUnknown: members.filter(r => r.thresholdCheck === "unknown").length,
    };
  });
}

function summarize(rows: Observation[], capturedAt: number, minimumSeverity: number) {
  const details = rows.map<Detail>(r => ({
    ...r,
    thresholdCheck: classify(r.severity, minimumSeverity),
    updateAgeSeconds: r.updatedAt === null ? null : capturedAt - r.updatedAt,
  })).sort(orderDetails);
  const selected = details.length;
  const severityKnown = details.filter(r => r.severity !== null).length;
  const atOrAboveThreshold = details.filter(r => r.thresholdCheck === "at_or_above").length;
  const typeKnown = details.filter(r => r.typeAlias !== null).length;
  const resourceTypeKnown = details.filter(r => r.resourceTypeAlias !== null).length;
  const updatedAtKnown = details.filter(r => r.updatedAt !== null).length;
  return {
    rows: details,
    counts: {
      selected, severityKnown, atOrAboveThreshold,
      belowThreshold: severityKnown - atOrAboveThreshold,
      severityUnknown: selected - severityKnown,
      typeKnown, typeUnknown: selected - typeKnown,
      resourceTypeKnown, resourceTypeUnknown: selected - resourceTypeKnown,
      updatedAtKnown, updatedAtUnknown: selected - updatedAtKnown,
      fullyObserved: details.filter(r => r.severity !== null && r.typeAlias !== null
        && r.resourceTypeAlias !== null && r.updatedAt !== null).length,
    },
    typeGroups: groupDetails(details, "typeAlias"),
    resourceTypeGroups: groupDetails(details, "resourceTypeAlias"),
    severityCoverageFraction: selected ? severityKnown / selected : null,
    thresholdSharePercent: severityKnown ? pct(atOrAboveThreshold, severityKnown) : null,
  };
}

export const GuardDutyFindingDetailFindings = z.strictObject({
  ...context,
  rows: z.array(detail).max(24),
  counts: countsSchema,
  typeGroups: z.array(group).max(24),
  resourceTypeGroups: z.array(group).max(24),
  severityCoverageFraction: z.number().min(0).max(1).nullable(),
  thresholdSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((s, ctx) => {
  validateObservations(s, ctx);
  const expected = summarize(s.rows.map(({thresholdCheck: _check, updateAgeSeconds: _age, ...row}) => row),
    s.capturedAt, s.minimumSeverity);
  for (const field of ["rows", "counts", "typeGroups", "resourceTypeGroups", "severityCoverageFraction", "thresholdSharePercent"] as const) {
    if (JSON.stringify(s[field]) !== JSON.stringify(expected[field])) {
      ctx.addIssue({code: "custom", path: [field], message: "Derived finding detail evidence does not match supplied observations"});
    }
  }
});
type Findings = z.infer<typeof GuardDutyFindingDetailFindings>;

export function assessGuardDutyFindingDetail(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = GuardDutyFindingDetailInput.parse(raw);
  const findings = GuardDutyFindingDetailFindings.parse({
    ...s, ...summarize(s.rows, s.capturedAt, s.minimumSeverity),
  });
  if (findings.thresholdSharePercent === null) {
    return {kind: "not_scored", reason: "insufficient_evidence", findings};
  }
  const counts = findings.counts;
  const coverage = findings.severityCoverageFraction!;
  const partial = s.sourceState !== "complete" || counts.fullyObserved < counts.selected;
  return snapshotReport({
    tool: TOOL,
    scope: {scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied aliased GuardDuty finding details"},
    decision: {
      verdict: partial ? "partial_finding_details" : "observed_finding_details",
      headline: counts.atOrAboveThreshold + " / " + counts.severityKnown + " supplied findings with known severity meet the minimum.",
      score: findings.thresholdSharePercent,
      score_semantics: "At-or-above minimum / supplied findings with known severity (%); threshold share only, not risk, compromise probability or remediation priority.",
      confidence: coverage,
      counts,
      rationale: [
        "Known severities are compared with the supplied inclusive minimum; null severity stays unknown and outside the share denominator.",
        "Confidence is known-severity coverage among supplied rows. Type and resource groups retain below-threshold and unknown-severity observations.",
      ],
    },
    sources: [{source: s.basis, status: partial ? "degraded" : "ok", records: counts.selected}],
    degraded: partial ? [{
      source: s.basis, code: "partial_data", reason: "Partial collection or missing finding detail observations.",
      impact: "The threshold share covers only supplied known severities; omitted findings and missing type, resource or update details are not inferred.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: findings.rows.filter(r => r.thresholdCheck === "at_or_above").map(r => r.alias),
    impact: "Affected aliases meet the supplied severity threshold only. Compromise, operational impact and resource identity are not established.",
    skillPath: "packages/aws-security/src/tools/tl_guardduty_finding_details/MIGRATION.md",
    rules: [
      "The numeric 0..10 input domain is explicit; no official severity band, threat taxonomy or cross-provider normalization is inferred.",
      "Update age is capture minus supplied update time, not event onset, investigation recency or a freshness verdict.",
      "Complete describes caller-supplied collection state only. Read-only offline observations; no provider access or automatic remediation.",
    ],
    findings,
  }, now);
}
