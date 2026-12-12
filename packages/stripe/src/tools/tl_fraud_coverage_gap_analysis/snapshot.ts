// Pure charge-reference associations between supplied warnings and disputes.
// No provider client, financial threshold, fraud inference or rule execution.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "stripe_warning_dispute_association_snapshot";
const chargeRef = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const dispute = z.strictObject({
  alias: observationId, chargeRef, createdAt: epochSeconds.nullable(),
  reasonAlias: observationId.nullable(), statusAlias: observationId.nullable(),
});
const warning = z.strictObject({
  alias: observationId, chargeRef, createdAt: epochSeconds.nullable(),
  fraudTypeAlias: observationId.nullable(), actionable: z.boolean().nullable(),
});
const context = {
  scopeAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_warning_dispute_charge_references"),
};
const count = z.number().int().min(0).max(64);
const index = z.number().int().min(0).max(7);
const indexes = z.array(index).max(8);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const association = z.enum(["observed_match", "no_match_in_complete_selection", "unknown", "not_applicable"]);
const associationReason = z.enum([
  "no_charge_reference", "unknown_charge_reference", "matched_charge_reference", "complete_no_match",
  "warnings_unavailable", "warnings_incomplete", "unresolved_warning_references",
]);
const chronology = z.enum(["before_dispute", "same_time", "after_dispute", "unknown"]);
const dataQuality = z.enum(["complete", "partial", "unavailable"]);

export const WarningDisputeAssociationInput = z.strictObject({
  ...context,
  disputes: z.strictObject({ state: sourceState, records: z.array(dispute).max(8) }),
  warnings: z.strictObject({ state: sourceState, records: z.array(warning).max(8) }),
}).superRefine((s, ctx) => {
  for (const key of ["disputes", "warnings"] as const) {
    const source = s[key];
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Duplicate observation alias" });
    }
    if (source.state === "unavailable" && source.records.length !== 0) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Unavailable source cannot contain observations" });
    }
  }
});
type Input = z.infer<typeof WarningDisputeAssociationInput>;
type Ref = z.infer<typeof chargeRef>;
type Association = z.infer<typeof association>;
type AssociationReason = z.infer<typeof associationReason>;
type Chronology = z.infer<typeof chronology>;

function compareReferences(a: Ref, b: Ref): "matching" | "nonmatching" | "unknown" {
  if (a.state === "none" || b.state === "none") return "nonmatching";
  if (a.state === "known" && b.state === "known") return a.alias === b.alias ? "matching" : "nonmatching";
  return "unknown";
}

function classifyDispute(ref: Ref, matches: number[], unknowns: number[], state: Input["warnings"]["state"]): {
  association: Association; associationReason: AssociationReason;
} {
  if (ref.state === "none") return { association: "not_applicable", associationReason: "no_charge_reference" };
  if (ref.state === "unknown") return { association: "unknown", associationReason: "unknown_charge_reference" };
  if (matches.length > 0) return { association: "observed_match", associationReason: "matched_charge_reference" };
  if (state === "unavailable") return { association: "unknown", associationReason: "warnings_unavailable" };
  if (state === "partial") return { association: "unknown", associationReason: "warnings_incomplete" };
  if (unknowns.length > 0) return { association: "unknown", associationReason: "unresolved_warning_references" };
  return { association: "no_match_in_complete_selection", associationReason: "complete_no_match" };
}

function derive(s: Input) {
  const disputes = [...s.disputes.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({
    ...r, createdOffsetSeconds: r.createdAt === null ? null : r.createdAt - s.capturedAt,
    matchingWarningIndexes: [] as number[], nonmatchingWarningIndexes: [] as number[], unknownWarningIndexes: [] as number[],
    association: "unknown" as Association, associationReason: "unknown_charge_reference" as AssociationReason,
  }));
  const warnings = [...s.warnings.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({
    ...r, createdOffsetSeconds: r.createdAt === null ? null : r.createdAt - s.capturedAt,
    matchingDisputeIndexes: [] as number[], nonmatchingDisputeIndexes: [] as number[], unknownDisputeIndexes: [] as number[],
  }));
  const associations: Array<{
    disputeIndex: number; warningIndex: number; chronology: Chronology; warningMinusDisputeSeconds: number | null;
  }> = [];
  let matchedPairs = 0, nonmatchingPairs = 0, unknownPairs = 0;
  disputes.forEach((d, disputeIndex) => {
    warnings.forEach((w, warningIndex) => {
      const comparison = compareReferences(d.chargeRef, w.chargeRef);
      if (comparison === "matching") {
        matchedPairs += 1;
        d.matchingWarningIndexes.push(warningIndex);
        w.matchingDisputeIndexes.push(disputeIndex);
        const delta = d.createdAt === null || w.createdAt === null ? null : w.createdAt - d.createdAt;
        associations.push({
          disputeIndex, warningIndex,
          chronology: delta === null ? "unknown" : delta < 0 ? "before_dispute" : delta > 0 ? "after_dispute" : "same_time",
          warningMinusDisputeSeconds: delta,
        });
      } else if (comparison === "nonmatching") {
        nonmatchingPairs += 1;
        d.nonmatchingWarningIndexes.push(warningIndex);
        w.nonmatchingDisputeIndexes.push(disputeIndex);
      } else {
        unknownPairs += 1;
        d.unknownWarningIndexes.push(warningIndex);
        w.unknownDisputeIndexes.push(disputeIndex);
      }
    });
    Object.assign(d, classifyDispute(d.chargeRef, d.matchingWarningIndexes, d.unknownWarningIndexes, s.warnings.state));
  });
  const linkedDisputes = disputes.filter(d => d.association === "observed_match").length;
  const unlinkedDisputes = disputes.filter(d => d.association === "no_match_in_complete_selection").length;
  const unknownDisputes = disputes.filter(d => d.association === "unknown").length;
  const notApplicableDisputes = disputes.filter(d => d.association === "not_applicable").length;
  const eligibleDisputes = disputes.length - notApplicableDisputes;
  const comparableDisputes = linkedDisputes + unlinkedDisputes;
  const knownTiming = (r: { createdAt: number | null }) => r.createdAt !== null && r.createdAt <= s.capturedAt;
  const quality: z.infer<typeof dataQuality> = s.disputes.state === "unavailable" && s.warnings.state === "unavailable"
    ? "unavailable"
    : s.disputes.state === "complete" && s.warnings.state === "complete"
      && s.disputes.records.every(d => d.chargeRef.state !== "unknown" && knownTiming(d) && d.reasonAlias !== null && d.statusAlias !== null)
      && s.warnings.records.every(w => w.chargeRef.state !== "unknown" && knownTiming(w) && w.fraudTypeAlias !== null && w.actionable !== null)
      ? "complete" : "partial";
  return {
    ...s, disputes: { state: s.disputes.state, records: disputes }, warnings: { state: s.warnings.state, records: warnings },
    associations,
    summary: {
      disputes: disputes.length, warnings: warnings.length, linkedDisputes, unlinkedDisputes,
      unknownDisputes, notApplicableDisputes, eligibleDisputes, comparableDisputes,
      matchedPairs, nonmatchingPairs, unknownPairs,
      beforeDisputePairs: associations.filter(a => a.chronology === "before_dispute").length,
      sameTimePairs: associations.filter(a => a.chronology === "same_time").length,
      afterDisputePairs: associations.filter(a => a.chronology === "after_dispute").length,
      unknownChronologyPairs: associations.filter(a => a.chronology === "unknown").length,
    },
    noWarningAssociationSharePercent: comparableDisputes > 0 ? pct(unlinkedDisputes, comparableDisputes) : null,
    comparisonCoverage: eligibleDisputes > 0 ? comparableDisputes / eligibleDisputes : null,
    dataQuality: quality,
  };
}

export const WarningDisputeAssociationFindings = z.strictObject({
  ...context,
  disputes: z.strictObject({ state: sourceState, records: z.array(dispute.extend({
    createdOffsetSeconds: offset, matchingWarningIndexes: indexes, nonmatchingWarningIndexes: indexes,
    unknownWarningIndexes: indexes, association, associationReason,
  })).max(8) }),
  warnings: z.strictObject({ state: sourceState, records: z.array(warning.extend({
    createdOffsetSeconds: offset, matchingDisputeIndexes: indexes, nonmatchingDisputeIndexes: indexes,
    unknownDisputeIndexes: indexes,
  })).max(8) }),
  associations: z.array(z.strictObject({
    disputeIndex: index, warningIndex: index, chronology, warningMinusDisputeSeconds: offset,
  })).max(64),
  summary: z.strictObject({
    disputes: count, warnings: count, linkedDisputes: count, unlinkedDisputes: count, unknownDisputes: count,
    notApplicableDisputes: count, eligibleDisputes: count, comparableDisputes: count,
    matchedPairs: count, nonmatchingPairs: count, unknownPairs: count,
    beforeDisputePairs: count, sameTimePairs: count, afterDisputePairs: count, unknownChronologyPairs: count,
  }),
  noWarningAssociationSharePercent: z.number().min(0).max(100).nullable(),
  comparisonCoverage: z.number().min(0).max(1).nullable(),
  dataQuality,
}).superRefine((f, ctx) => {
  const parsed = WarningDisputeAssociationInput.safeParse({
    scopeAlias: f.scopeAlias, capturedAt: f.capturedAt, basis: f.basis,
    disputes: { state: f.disputes.state, records: f.disputes.records.map(d => ({
      alias: d.alias, chargeRef: d.chargeRef, createdAt: d.createdAt, reasonAlias: d.reasonAlias, statusAlias: d.statusAlias,
    })) },
    warnings: { state: f.warnings.state, records: f.warnings.records.map(w => ({
      alias: w.alias, chargeRef: w.chargeRef, createdAt: w.createdAt, fraudTypeAlias: w.fraudTypeAlias, actionable: w.actionable,
    })) },
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent supplied observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["disputes", "warnings", "associations", "summary", "noWarningAssociationSharePercent", "comparisonCoverage", "dataQuality"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence must match all retained observations" });
    }
  }
});
type Findings = z.infer<typeof WarningDisputeAssociationFindings>;

export function assessWarningDisputeAssociation(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const input = WarningDisputeAssociationInput.parse(raw);
  const findings = WarningDisputeAssociationFindings.parse(derive(input));
  if (findings.noWarningAssociationSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const partial = findings.dataQuality !== "complete";
  const confidence = findings.comparisonCoverage!;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: input.scopeAlias, captured_at: input.capturedAt, source: "supplied warning and dispute charge references" },
    decision: {
      verdict: partial ? "partial_warning_dispute_associations" : "observed_warning_dispute_associations",
      headline: findings.summary.unlinkedDisputes + " / " + findings.summary.comparableDisputes
        + " comparable supplied dispute rows have a confirmed no-match within the supplied warning selection.",
      score: findings.noWarningAssociationSharePercent,
      score_semantics: "No-match dispute rows / comparable supplied dispute rows (%). Exact charge-reference association only; not fraud-prevention coverage, loss, risk or a dispute rate.",
      confidence, counts: findings.summary,
      rationale: [
        "A positive equal-reference witness establishes association even in a partial selection. Negative aggregate association requires a complete warning selection and no unresolved warning reference.",
        "Confidence is comparable dispute rows / (supplied dispute rows minus explicit no-charge-reference rows). Repeated charge references remain distinct dispute observations; warning multiplicity never increases this denominator.",
        "Signed timestamp comparisons are independent evidence for each equal-reference pair. Late, simultaneous or unknown-time warnings still associate by reference and never establish prior detection or prevention.",
      ],
    },
    sources: [{ source: input.basis, status: partial ? "degraded" : "ok", records: findings.summary.disputes + findings.summary.warnings }],
    degraded: partial ? [{
      source: input.basis, code: "partial_data",
      reason: "A supplied source is incomplete, a reference or metadata value is unknown, or a row timestamp is later than capture.",
      impact: "All supplied rows and pair witnesses remain visible. The descriptive share cannot certify omitted records, global fraud protection or provider configuration.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Supplied reference and timestamp observations only; no financial exposure, fraud prevention, monitoring-program status, cause or rule-change recommendation is established.",
    skillPath: "packages/stripe/src/tools/tl_fraud_coverage_gap_analysis/MIGRATION.md",
    rules: [
      "Supply at most eight disputes and eight warnings with explicit known, none or unknown charge references. Complete is a caller assertion about this selection, not verified provider paging or account coverage.",
      "A missing or null legacy charge field, including a record with payment_intent, does not itself prove an explicit none observation. Preserve unknown unless normalization establishes the supported reference state.",
      "Join only known charge aliases, never record aliases, reason labels, fraud-type labels or actionable flags. No payment-intent join, amount aggregation, currency conversion or network threshold is inferred.",
      "Retain all metadata, every pair classification in both directions and all equal-reference chronology witnesses, including complete unscored findings. Explicit no-reference rows are inapplicable; unknown references are unresolved.",
      "No provider request, credential loading, account discovery, file access, persistence, payment, rule change or remediation is performed. Alias syntax does not establish anonymization or provenance.",
    ], findings,
  }, now);
}
