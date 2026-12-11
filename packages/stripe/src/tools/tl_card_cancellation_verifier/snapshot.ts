// Supplied current card metadata and explicitly referenced authorization evidence.
// No provider collection, cancellation, historical blocking or financial clearance.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "stripe_card_authorization_evidence_snapshot";
const cardStatus = z.enum(["active", "inactive", "canceled", "other", "unknown"]);
const card = z.discriminatedUnion("result", [
  z.strictObject({ result: z.literal("found"), returnedAlias: observationId, status: cardStatus, createdAt: epochSeconds.nullable() }),
  z.strictObject({ result: z.literal("confirmed_absent") }),
  z.strictObject({ result: z.literal("unknown") }),
]);
const cardRef = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const authorization = z.strictObject({
  alias: observationId,
  cardRef,
  status: z.enum(["pending", "closed", "reversed", "other", "unknown"]),
  createdAt: epochSeconds.nullable(),
  approved: z.boolean().nullable(),
});
const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_card_authorization_evidence"),
  focalCardAlias: observationId,
  cardState: sourceState,
  card,
  authorizationsState: sourceState,
};

export const CardAuthorizationEvidenceInput = z.strictObject({
  ...context,
  authorizations: z.array(authorization).max(16),
}).superRefine((s, ctx) => {
  if (s.cardState === "unavailable" && s.card.result !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["card"], message: "Unavailable card source requires an unknown result without metadata" });
  }
  if (s.authorizationsState === "unavailable" && s.authorizations.length > 0) {
    ctx.addIssue({ code: "custom", path: ["authorizations"], message: "Unavailable authorization selection must be empty" });
  }
  if (new Set(s.authorizations.map(r => r.alias)).size !== s.authorizations.length) {
    ctx.addIssue({ code: "custom", path: ["authorizations"], message: "Authorization aliases must be unique within the supplied selection" });
  }
});
type Input = z.infer<typeof CardAuthorizationEvidenceInput>;
type Authorization = z.infer<typeof authorization>;
const count = z.number().int().min(0).max(16);
const indexes = z.array(z.number().int().min(0).max(15)).max(16);
const delta = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const membership = z.enum(["focal_card", "other_card", "reference_none", "unknown"]);
const statusClass = z.enum(["pending", "not_pending", "unknown"]);
const comparison = z.enum(["pending", "not_pending", "unknown", "not_applicable"]);
const reason = z.enum([
  "focal_pending", "focal_nonpending", "focal_unknown_status", "unknown_card_reference",
  "other_card_reference", "no_card_reference",
]);
type RowEvidence = {
  membership: z.infer<typeof membership>;
  statusClass: z.infer<typeof statusClass>;
  comparison: z.infer<typeof comparison>;
  reason: z.infer<typeof reason>;
  createdOffsetSeconds: number | null;
  couldBeFocalPending: boolean;
};
const cardEvidence = z.strictObject({
  identity: z.enum(["matched", "identity_mismatch", "confirmed_absent", "unknown"]),
  focalStatus: cardStatus,
  createdOffsetSeconds: delta,
  authorizationIndexes: indexes,
});
const pendingPresence = z.strictObject({
  state: z.enum(["observed_pending", "no_pending_in_supplied_set", "unknown"]),
  reason: z.enum([
    "matching_pending_authorizations", "complete_selection_without_possible_pending", "incomplete_selection",
    "unresolved_pending_candidates", "incomplete_selection_and_unresolved_candidates",
  ]),
  observedIndexes: indexes,
  unresolvedIndexes: indexes,
});

function classify(row: Authorization, focalCardAlias: string, capturedAt: number): RowEvidence {
  const member: RowEvidence["membership"] = row.cardRef.state === "known"
    ? row.cardRef.alias === focalCardAlias ? "focal_card" : "other_card"
    : row.cardRef.state === "none" ? "reference_none" : "unknown";
  const status: RowEvidence["statusClass"] = row.status === "unknown" ? "unknown" : row.status === "pending" ? "pending" : "not_pending";
  const compared: RowEvidence["comparison"] = member === "focal_card" ? status : member === "unknown" ? "unknown" : "not_applicable";
  const why: RowEvidence["reason"] = member === "other_card" ? "other_card_reference"
    : member === "reference_none" ? "no_card_reference"
    : member === "unknown" ? "unknown_card_reference"
    : status === "pending" ? "focal_pending" : status === "not_pending" ? "focal_nonpending" : "focal_unknown_status";
  return {
    membership: member, statusClass: status, comparison: compared, reason: why,
    createdOffsetSeconds: row.createdAt === null ? null : row.createdAt - capturedAt,
    // A possible pending focal observation must satisfy BOTH independent dimensions.
    couldBeFocalPending: (member === "focal_card" || member === "unknown") && status !== "not_pending",
  };
}

function cardQuality(s: Input): boolean {
  return s.cardState === "complete" && (s.card.result === "confirmed_absent"
    || (s.card.result === "found" && s.card.returnedAlias === s.focalCardAlias
      && s.card.status !== "unknown" && s.card.createdAt !== null));
}
const unknownAuthorizationMetadata = (r: Authorization) => r.cardRef.state === "unknown" || r.status === "unknown"
  || r.createdAt === null || r.approved === null;

function derive(s: Input) {
  const authorizations = s.authorizations.map(r => ({ ...r, ...classify(r, s.focalCardAlias, s.capturedAt) }))
    .sort((a, b) => compare(a.alias, b.alias));
  const matchingIndexes = (predicate: (row: typeof authorizations[number]) => boolean) => authorizations.flatMap((r, i) => predicate(r) ? [i] : []);
  const observedIndexes = matchingIndexes(r => r.comparison === "pending");
  const unresolvedIndexes = matchingIndexes(r => r.couldBeFocalPending && r.comparison !== "pending");
  const completeSelection = s.authorizationsState === "complete";
  const presence: z.infer<typeof pendingPresence> = {
    state: observedIndexes.length > 0 ? "observed_pending"
      : completeSelection && unresolvedIndexes.length === 0 ? "no_pending_in_supplied_set" : "unknown",
    reason: observedIndexes.length > 0 ? "matching_pending_authorizations"
      : completeSelection && unresolvedIndexes.length === 0 ? "complete_selection_without_possible_pending"
      : !completeSelection && unresolvedIndexes.length > 0 ? "incomplete_selection_and_unresolved_candidates"
      : !completeSelection ? "incomplete_selection" : "unresolved_pending_candidates",
    observedIndexes, unresolvedIndexes,
  };
  const identity: z.infer<typeof cardEvidence>["identity"] = s.card.result === "found"
    ? s.card.returnedAlias === s.focalCardAlias ? "matched" : "identity_mismatch"
    : s.card.result;
  const matchedCard = identity === "matched" && s.card.result === "found" ? s.card : null;
  const evidence: z.infer<typeof cardEvidence> = {
    identity,
    focalStatus: matchedCard?.status ?? "unknown",
    createdOffsetSeconds: matchedCard?.createdAt == null ? null : matchedCard.createdAt - s.capturedAt,
    authorizationIndexes: matchingIndexes(r => r.membership === "focal_card"),
  };
  const pendingFocalAuthorizations = observedIndexes.length;
  const nonpendingFocalAuthorizations = authorizations.filter(r => r.comparison === "not_pending").length;
  const notApplicable = authorizations.filter(r => r.comparison === "not_applicable").length;
  const comparableAuthorizations = pendingFocalAuthorizations + nonpendingFocalAuthorizations;
  const eligibleOrUnknownAuthorizations = authorizations.length - notApplicable;
  const counts = {
    selectedAuthorizations: authorizations.length,
    focalAuthorizations: evidence.authorizationIndexes.length,
    otherCardAuthorizations: authorizations.filter(r => r.membership === "other_card").length,
    noCardReferenceAuthorizations: authorizations.filter(r => r.membership === "reference_none").length,
    unknownCardReferences: authorizations.filter(r => r.membership === "unknown").length,
    pendingStatusObservations: authorizations.filter(r => r.statusClass === "pending").length,
    nonpendingStatusObservations: authorizations.filter(r => r.statusClass === "not_pending").length,
    unknownStatusObservations: authorizations.filter(r => r.statusClass === "unknown").length,
    pendingFocalAuthorizations, nonpendingFocalAuthorizations,
    unknownFocalStatuses: authorizations.filter(r => r.membership === "focal_card" && r.statusClass === "unknown").length,
    unknownComparisons: authorizations.filter(r => r.comparison === "unknown").length,
    notApplicable, comparableAuthorizations, eligibleOrUnknownAuthorizations,
    unresolvedPendingCandidates: unresolvedIndexes.length,
  };
  const partial = !cardQuality(s) || s.authorizationsState !== "complete" || s.authorizations.some(unknownAuthorizationMetadata);
  return {
    ...s, authorizations, cardEvidence: evidence, pendingPresence: presence, counts,
    coverage: {
      state: partial ? "partial" as const : "complete" as const,
      authorizationResolutionFraction: eligibleOrUnknownAuthorizations > 0 ? comparableAuthorizations / eligibleOrUnknownAuthorizations : null,
    },
    pendingSharePercent: comparableAuthorizations > 0 ? pct(pendingFocalAuthorizations, comparableAuthorizations) : null,
  };
}

export const CardAuthorizationEvidenceFindings = z.strictObject({
  ...context,
  authorizations: z.array(authorization.extend({ membership, statusClass, comparison, reason,
    createdOffsetSeconds: delta, couldBeFocalPending: z.boolean() })).max(16),
  cardEvidence, pendingPresence,
  counts: z.strictObject({
    selectedAuthorizations: count, focalAuthorizations: count, otherCardAuthorizations: count,
    noCardReferenceAuthorizations: count, unknownCardReferences: count,
    pendingStatusObservations: count, nonpendingStatusObservations: count, unknownStatusObservations: count,
    pendingFocalAuthorizations: count, nonpendingFocalAuthorizations: count, unknownFocalStatuses: count,
    unknownComparisons: count, notApplicable: count, comparableAuthorizations: count,
    eligibleOrUnknownAuthorizations: count, unresolvedPendingCandidates: count,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), authorizationResolutionFraction: z.number().min(0).max(1).nullable() }),
  pendingSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { authorizations, cardEvidence: _card, pendingPresence: _presence, counts: _counts, coverage: _coverage, pendingSharePercent: _share, ...base } = f;
  const parsed = CardAuthorizationEvidenceInput.safeParse({
    ...base,
    authorizations: authorizations.map(({ membership: _membership, statusClass: _status, comparison: _comparison,
      reason: _reason, createdOffsetSeconds: _offset, couldBeFocalPending: _possible, ...r }) => r),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent supplied observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["authorizations", "cardEvidence", "pendingPresence", "counts", "coverage", "pendingSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence must match retained observations" });
    }
  }
});
type Findings = z.infer<typeof CardAuthorizationEvidenceFindings>;

export function assessCardAuthorizationEvidence(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = CardAuthorizationEvidenceInput.parse(raw);
  const findings = CardAuthorizationEvidenceFindings.parse(derive(s));
  if (findings.pendingSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.coverage.authorizationResolutionFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, card: s.focalCardAlias, captured_at: s.capturedAt, source: "supplied current card and authorization observations" },
    decision: {
      verdict: partial ? "partial_card_authorization_evidence" : "observed_card_authorization_evidence",
      headline: findings.counts.pendingFocalAuthorizations + " / " + findings.counts.comparableAuthorizations
        + " comparable supplied authorizations for the focal card record pending status.",
      score: findings.pendingSharePercent,
      score_semantics: "Pending / (pending + known nonpending) among supplied authorizations explicitly referencing the focal card (%). Not risk, post-cancellation activity, approval success, capture, settlement or financial clearance.",
      confidence, counts: findings.counts,
      rationale: [
        "Confidence is comparable focal authorizations / (selected authorizations minus known other-card or explicitly absent card references). Unknown membership stays unresolved even with a known nonpending status.",
        "A possible focal pending observation must satisfy both membership and status. A known other-card reference with unknown status, or unknown membership with known nonpending status, cannot block a bounded negative in a complete supplied selection.",
        "Current card identity/status, approval flags and creation times remain independent. Mismatched card metadata is retained without being attributed to the focal card or reassigning authorization references.",
      ],
    },
    sources: [
      { source: "supplied_card_observation", status: cardQuality(s) ? "ok" : "degraded", records: s.card.result === "unknown" ? 0 : 1 },
      { source: "supplied_authorization_selection", status: s.authorizationsState === "complete" && !s.authorizations.some(unknownAuthorizationMetadata) ? "ok" : "degraded", records: s.authorizations.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete sources, unresolved focal card identity or unknown independent authorization/card metadata remain visible, including excluded rows.",
      impact: "The share concerns comparable supplied authorizations only. Pending-presence evidence is separately scoped to the supplied selection; no cancellation or financial outcome is established.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Current field and reference observations only; no historical blocking, post-cancellation approval, employee status, financial exposure, loss, compliance clearance or cancellation effectiveness is established.",
    skillPath: "packages/stripe/src/tools/tl_card_cancellation_verifier/MIGRATION.md",
    rules: [
      "Supply one focal card lookup observation and at most 16 distinct authorization aliases. Completeness is caller-declared for this selection, not complete card/account history. Unavailable sources cannot carry observations.",
      "Other is a supplied known status label different from the named statuses in this normalized contract. No current provider API semantics or financial meaning is inferred from closed, reversed, other or approved.",
      "Creation timestamps and signed capture offsets are descriptive only; card creation is not a cancellation timestamp. A current canceled label does not establish when or whether prior authorization attempts were blocked.",
      "Retain all rows, native normalized categories, unknowns, exclusions and witnesses, including full unscored findings. No implicit cardholder cohort or duplicate merging across pending/recent lists.",
      "No amounts, currencies, merchant/cardholder details, raw provider identifiers, card data, payloads, URLs or credentials as dedicated fields. Alias syntax cannot establish anonymization or provenance.",
      "No provider requests, file reads, account discovery, persistence, cancellation, retry, clearance instruction or remediation is performed.",
    ], findings,
  }, now);
}
