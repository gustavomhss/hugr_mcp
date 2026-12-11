// Bounded offline comparison of supplied investigation-related references.
// Finding and finding-group aliases are separate namespaces, never membership edges.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "aws_detective_related_reference_overlap_snapshot";
const investigationCount = z.number().int().min(0).max(6);
const referenceCount = z.number().int().min(0).max(24);
const pairCount = z.number().int().min(0).max(15);
const investigation = z.strictObject({
  alias: observationId,
  state: sourceState,
  findingAliases: z.array(observationId).max(24),
  findingGroupAliases: z.array(observationId).max(6),
});

export const RelatedReferenceOverlapInput = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: z.enum(["complete", "partial"]),
  basis: z.literal("supplied_selected_investigation_related_references"),
  investigations: z.array(investigation).min(1).max(6),
}).superRefine((s, ctx) => {
  if (new Set(s.investigations.map(r => r.alias)).size !== s.investigations.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate investigation alias" });
  }
  const findings = new Set<string>();
  const groups = new Set<string>();
  let occurrences = 0;
  for (const r of s.investigations) {
    if (new Set(r.findingAliases).size !== r.findingAliases.length
      || new Set(r.findingGroupAliases).size !== r.findingGroupAliases.length) {
      ctx.addIssue({ code: "custom", message: "Duplicate reference within a typed investigation list" });
    }
    if (r.state === "unavailable" && (r.findingAliases.length > 0 || r.findingGroupAliases.length > 0)) {
      ctx.addIssue({ code: "custom", message: "Unavailable investigation lists must be empty" });
    }
    for (const alias of r.findingAliases) findings.add(alias);
    for (const alias of r.findingGroupAliases) groups.add(alias);
    occurrences += r.findingAliases.length + r.findingGroupAliases.length;
  }
  if (findings.size + groups.size > 24) {
    ctx.addIssue({ code: "custom", message: "At most 24 distinct typed references" });
  }
  if (groups.size > 6) {
    ctx.addIssue({ code: "custom", message: "At most six distinct finding-group references" });
  }
  if (occurrences > 64) {
    ctx.addIssue({ code: "custom", message: "At most 64 total reference occurrences" });
  }
});

const reference = z.strictObject({
  kind: z.enum(["finding", "finding_group"]),
  alias: observationId,
  investigationAliases: z.array(observationId).min(1).max(6),
  observedInvestigationCount: z.number().int().min(1).max(6),
});
const pair = z.strictObject({
  leftAlias: observationId,
  rightAlias: observationId,
  state: sourceState,
  observedFindingOverlapCount: referenceCount.nullable(),
  observedFindingGroupOverlapCount: investigationCount.nullable(),
  observedReferenceOverlapCount: referenceCount.nullable(),
}).superRefine((r, ctx) => {
  const counts = [r.observedFindingOverlapCount, r.observedFindingGroupOverlapCount, r.observedReferenceOverlapCount];
  if (r.state === "unavailable" ? counts.some(n => n !== null) : counts.some(n => n === null)) {
    ctx.addIssue({ code: "custom", message: "Pair counts must agree with observation availability" });
  }
  if (r.observedReferenceOverlapCount !== null
    && r.observedReferenceOverlapCount !== r.observedFindingOverlapCount! + r.observedFindingGroupOverlapCount!) {
    ctx.addIssue({ code: "custom", message: "Typed overlap counts must sum to total overlap" });
  }
});

export const RelatedReferenceOverlapFindings = z.strictObject({
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: RelatedReferenceOverlapInput.shape.basis,
  selectionState: RelatedReferenceOverlapInput.shape.selectionState,
  investigations: RelatedReferenceOverlapInput.shape.investigations,
  // The reverse index is the deduplicated typed union and the pairwise witness source.
  references: z.array(reference).max(24),
  pairs: z.array(pair).max(15),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    completeObservationListFraction: z.number().min(0).max(1),
  }),
  counts: z.strictObject({
    selectedInvestigations: investigationCount,
    completeObservationLists: investigationCount,
    partialObservationLists: investigationCount,
    unavailableObservationLists: investigationCount,
    observedReferenceOccurrences: z.number().int().min(0).max(64),
    distinctFindingReferences: referenceCount,
    distinctFindingGroupReferences: investigationCount,
    distinctReferences: referenceCount,
    repeatedReferences: referenceCount,
    pairs: pairCount,
    completePairs: pairCount,
    partialPairs: pairCount,
    unavailablePairs: pairCount,
  }),
  observedRepeatedReferenceSharePercent: z.number().min(0).max(100).nullable(),
});

type Findings = z.infer<typeof RelatedReferenceOverlapFindings>;
const intersectionCount = (left: string[], right: string[]): number => {
  const rightSet = new Set(right);
  return left.filter(alias => rightSet.has(alias)).length;
};

export function assessRelatedReferenceOverlap(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = RelatedReferenceOverlapInput.parse(raw);
  const investigations = s.investigations.map(r => ({
    ...r,
    findingAliases: [...r.findingAliases].sort(compare),
    findingGroupAliases: [...r.findingGroupAliases].sort(compare),
  })).sort((a, b) => compare(a.alias, b.alias));
  const references = (["finding", "finding_group"] as const).flatMap(kind => {
    const byAlias = new Map<string, string[]>();
    for (const r of investigations) {
      for (const alias of kind === "finding" ? r.findingAliases : r.findingGroupAliases) {
        const members = byAlias.get(alias) ?? [];
        members.push(r.alias);
        byAlias.set(alias, members);
      }
    }
    return [...byAlias].map(([alias, investigationAliases]) => ({
      kind, alias, investigationAliases, observedInvestigationCount: investigationAliases.length,
    })).sort((a, b) => compare(a.alias, b.alias));
  });
  const pairs: z.infer<typeof pair>[] = [];
  for (let left = 0; left < investigations.length; left++) {
    for (let right = left + 1; right < investigations.length; right++) {
      const a = investigations[left]!;
      const b = investigations[right]!;
      if (a.state === "unavailable" || b.state === "unavailable") {
        pairs.push({
          leftAlias: a.alias, rightAlias: b.alias, state: "unavailable",
          observedFindingOverlapCount: null, observedFindingGroupOverlapCount: null,
          observedReferenceOverlapCount: null,
        });
      } else {
        const observedFindingOverlapCount = intersectionCount(a.findingAliases, b.findingAliases);
        const observedFindingGroupOverlapCount = intersectionCount(a.findingGroupAliases, b.findingGroupAliases);
        pairs.push({
          leftAlias: a.alias, rightAlias: b.alias,
          state: a.state === "complete" && b.state === "complete" ? "complete" : "partial",
          observedFindingOverlapCount, observedFindingGroupOverlapCount,
          observedReferenceOverlapCount: observedFindingOverlapCount + observedFindingGroupOverlapCount,
        });
      }
    }
  }
  const completeObservationLists = investigations.filter(r => r.state === "complete").length;
  const partialObservationLists = investigations.filter(r => r.state === "partial").length;
  const unavailableObservationLists = investigations.filter(r => r.state === "unavailable").length;
  const completeObservationListFraction = completeObservationLists / investigations.length;
  const partial = s.selectionState === "partial" || completeObservationLists < investigations.length;
  const counts = {
    selectedInvestigations: investigations.length,
    completeObservationLists, partialObservationLists, unavailableObservationLists,
    observedReferenceOccurrences: investigations.reduce((n, r) => n + r.findingAliases.length + r.findingGroupAliases.length, 0),
    distinctFindingReferences: references.filter(r => r.kind === "finding").length,
    distinctFindingGroupReferences: references.filter(r => r.kind === "finding_group").length,
    distinctReferences: references.length,
    repeatedReferences: references.filter(r => r.observedInvestigationCount >= 2).length,
    pairs: pairs.length,
    completePairs: pairs.filter(r => r.state === "complete").length,
    partialPairs: pairs.filter(r => r.state === "partial").length,
    unavailablePairs: pairs.filter(r => r.state === "unavailable").length,
  };
  const findings = RelatedReferenceOverlapFindings.parse({
    scopeAlias: s.scopeAlias, capturedAt: s.capturedAt, basis: s.basis,
    selectionState: s.selectionState, investigations, references, pairs,
    coverage: { state: partial ? "partial" : "complete", completeObservationListFraction },
    counts,
    observedRepeatedReferenceSharePercent: references.length > 0
      ? pct(counts.repeatedReferences, references.length) : null,
  });
  if (findings.observedRepeatedReferenceSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied selected investigation-related references" },
    decision: {
      verdict: partial ? "partial_reference_overlap" : "observed_reference_overlap",
      headline: counts.repeatedReferences + " / " + counts.distinctReferences
        + " distinct supplied typed references occur in at least two investigation observations.",
      score: findings.observedRepeatedReferenceSharePercent,
      score_semantics: "Distinct typed references observed in at least two investigation lists / distinct typed references in the supplied union (%); descriptive repetition, not threat linkage or group membership.",
      confidence: completeObservationListFraction,
      counts,
      rationale: [
        "Finding and finding-group aliases are separate namespaces. The reverse reference index preserves every observed investigation association and is the deduplicated union.",
        "Pair counts compare only same-kind supplied aliases. Unavailable pairs retain null counts; zero overlap in an available pair does not establish independence or security assurance.",
        "The score describes the observed subset, including partial lists. Missing references can change both numerator and denominator, so this is not a bound or estimate for complete provider data.",
        "Confidence is the complete observation-list fraction, not a calibrated probability. Selection completeness and provenance are caller assertions.",
      ],
    },
    sources: [{ source: "supplied_investigation_related_references", status: partial ? "degraded" : "ok", records: investigations.length }],
    degraded: partial ? [{
      source: "supplied_investigation_related_references", code: "partial_data",
      reason: "Incomplete selection or at least one partial or unavailable investigation reference list.",
      impact: "Observed repetition and overlap describe supplied lists only; missing evidence can change the union and overlaps.",
      confidence_penalty: 1 - completeObservationListFraction,
    }] : [],
    affected: [],
    impact: "Descriptive reference comparison only; no finding-to-group membership, threat relationship, severity, detection coverage or response assurance is established.",
    skillPath: "packages/aws-security-ext/src/tools/tl_detective_finding_groups/MIGRATION.md",
    rules: [
      "Use one to six anonymous investigation observations, at most 24 distinct typed references including at most six group references, and at most 64 reference occurrences.",
      "Preserve complete, partial, unavailable and known-empty evidence. Related finding and related finding-group indicators do not supply membership edges between findings and groups.",
      "No live provider access, raw identifiers, credentials, persistence, threat inference or operational action; the original live handler remains unqualified.",
    ],
    findings,
  }, now);
}
