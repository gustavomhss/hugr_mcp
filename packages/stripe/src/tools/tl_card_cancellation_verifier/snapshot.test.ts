import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, CardAuthorizationEvidenceInput, CardAuthorizationEvidenceFindings, assessCardAuthorizationEvidence } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const ref = (alias: string) => ({ state: "known", alias });
const context = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_card_authorization_evidence", focalCardAlias: "focal",
  cardState: "complete", card: { result: "found", returnedAlias: "focal", status: "canceled", createdAt: 100 },
  authorizationsState: "complete",
});
const row = () => ({ alias: "a", cardRef: ref("focal"), status: "pending", createdAt: 900, approved: false });
const single = () => ({ ...context(), authorizations: [row()] });
const mixed = () => ({ ...context(), authorizations: [
  { alias: "g", cardRef: { state: "unknown" }, status: "pending", createdAt: 800, approved: null },
  { alias: "f", cardRef: { state: "none" }, status: "pending", createdAt: 1000, approved: true },
  { alias: "e", cardRef: ref("other"), status: "unknown", createdAt: 850, approved: false },
  { alias: "d", cardRef: { state: "unknown" }, status: "closed", createdAt: 1100, approved: true },
  { alias: "c", cardRef: ref("focal"), status: "unknown", createdAt: null, approved: null },
  { alias: "b", cardRef: ref("focal"), status: "closed", createdAt: 950, approved: true },
  row(),
] });
// Literal manual oracle, including every source row, dimension and witness.
const expectedMixed = () => ({ ...context(), authorizations: [
  { ...row(), membership: "focal_card", statusClass: "pending", comparison: "pending", reason: "focal_pending", createdOffsetSeconds: -100, couldBeFocalPending: true },
  { alias: "b", cardRef: ref("focal"), status: "closed", createdAt: 950, approved: true, membership: "focal_card", statusClass: "not_pending", comparison: "not_pending", reason: "focal_nonpending", createdOffsetSeconds: -50, couldBeFocalPending: false },
  { alias: "c", cardRef: ref("focal"), status: "unknown", createdAt: null, approved: null, membership: "focal_card", statusClass: "unknown", comparison: "unknown", reason: "focal_unknown_status", createdOffsetSeconds: null, couldBeFocalPending: true },
  { alias: "d", cardRef: { state: "unknown" }, status: "closed", createdAt: 1100, approved: true, membership: "unknown", statusClass: "not_pending", comparison: "unknown", reason: "unknown_card_reference", createdOffsetSeconds: 100, couldBeFocalPending: false },
  { alias: "e", cardRef: ref("other"), status: "unknown", createdAt: 850, approved: false, membership: "other_card", statusClass: "unknown", comparison: "not_applicable", reason: "other_card_reference", createdOffsetSeconds: -150, couldBeFocalPending: false },
  { alias: "f", cardRef: { state: "none" }, status: "pending", createdAt: 1000, approved: true, membership: "reference_none", statusClass: "pending", comparison: "not_applicable", reason: "no_card_reference", createdOffsetSeconds: 0, couldBeFocalPending: false },
  { alias: "g", cardRef: { state: "unknown" }, status: "pending", createdAt: 800, approved: null, membership: "unknown", statusClass: "pending", comparison: "unknown", reason: "unknown_card_reference", createdOffsetSeconds: -200, couldBeFocalPending: true },
],
  cardEvidence: { identity: "matched", focalStatus: "canceled", createdOffsetSeconds: -900, authorizationIndexes: [0, 1, 2] },
  pendingPresence: { state: "observed_pending", reason: "matching_pending_authorizations", observedIndexes: [0], unresolvedIndexes: [2, 6] },
  counts: {
    selectedAuthorizations: 7, focalAuthorizations: 3, otherCardAuthorizations: 1, noCardReferenceAuthorizations: 1, unknownCardReferences: 2,
    pendingStatusObservations: 3, nonpendingStatusObservations: 2, unknownStatusObservations: 2,
    pendingFocalAuthorizations: 1, nonpendingFocalAuthorizations: 1, unknownFocalStatuses: 1,
    unknownComparisons: 3, notApplicable: 2, comparableAuthorizations: 2, eligibleOrUnknownAuthorizations: 5, unresolvedPendingCandidates: 2,
  },
  coverage: { state: "partial", authorizationResolutionFraction: 2 / 5 }, pendingSharePercent: 50,
});
function scored(raw: unknown = single()) {
  const result = assessCardAuthorizationEvidence(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected comparable focal authorization evidence");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, CardAuthorizationEvidenceFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  expect(prepared.envelope).toEqual(result.envelope);
  return result.envelope;
}
function findings(raw: unknown) {
  const result = assessCardAuthorizationEvidence(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("matches a manually calculated complete mixed oracle without merging membership and status", () => {
    const e = scored(mixed());
    expect(e.findings).toEqual(expectedMixed());
    expect(e.decision).toMatchObject({ score: 50, confidence: 0.4, counts: expectedMixed().counts, verdict: "partial_card_authorization_evidence" });
    expect(e.join.sources).toEqual([
      { source: "supplied_card_observation", status: "ok", records: 1 },
      { source: "supplied_authorization_selection", status: "degraded", records: 7 },
    ]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("does not treat an unknown card reference with known nonpending status as a possible focal pending row", () => {
    for (const status of ["closed", "reversed", "other"]) {
      const r = assessCardAuthorizationEvidence({ ...single(), authorizations: [{ ...row(), cardRef: { state: "unknown" }, status }] }, now);
      expect(r).toMatchObject({ kind: "not_scored", findings: {
        authorizations: [{ membership: "unknown", statusClass: "not_pending", comparison: "unknown", couldBeFocalPending: false }],
        pendingPresence: { state: "no_pending_in_supplied_set", reason: "complete_selection_without_possible_pending", observedIndexes: [], unresolvedIndexes: [] },
        counts: { unknownCardReferences: 1, nonpendingStatusObservations: 1, unknownComparisons: 1, comparableAuthorizations: 0, eligibleOrUnknownAuthorizations: 1 },
        coverage: { state: "partial", authorizationResolutionFraction: 0 }, pendingSharePercent: null,
      } });
    }
  });

  it("does not let a known other-card reference with unknown status block a bounded negative or enter coverage", () => {
    const r = assessCardAuthorizationEvidence({ ...single(), authorizations: [{ ...row(), cardRef: ref("other"), status: "unknown" }] }, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: {
      authorizations: [{ membership: "other_card", statusClass: "unknown", comparison: "not_applicable", couldBeFocalPending: false }],
      pendingPresence: { state: "no_pending_in_supplied_set", observedIndexes: [], unresolvedIndexes: [] },
      counts: { otherCardAuthorizations: 1, unknownStatusObservations: 1, notApplicable: 1, eligibleOrUnknownAuthorizations: 0 },
      coverage: { state: "partial", authorizationResolutionFraction: null }, pendingSharePercent: null,
    } });
  });

  it.each([
    { cardRef: ref("focal"), status: "unknown" },
    { cardRef: { state: "unknown" }, status: "pending" },
    { cardRef: { state: "unknown" }, status: "unknown" },
  ])("preserves an unresolved compatible focal-pending candidate: $status", evidence => {
    const r = assessCardAuthorizationEvidence({ ...single(), authorizations: [{ ...row(), ...evidence }] }, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: {
      authorizations: [{ comparison: "unknown", couldBeFocalPending: true }],
      pendingPresence: { state: "unknown", reason: "unresolved_pending_candidates", observedIndexes: [], unresolvedIndexes: [0] },
      counts: { comparableAuthorizations: 0, eligibleOrUnknownAuthorizations: 1, unresolvedPendingCandidates: 1 },
    } });
  });

  it("does not inflate reference coverage with known unrelated or absent references", () => {
    const extra = Array.from({ length: 12 }, (_, i) => ({ ...row(), alias: "other_" + i, cardRef: i % 2 ? ref("other") : { state: "none" }, status: "unknown" }));
    const e = scored({ ...single(), authorizations: [row(), { ...row(), alias: "unresolved", cardRef: { state: "unknown" }, status: "closed" }, ...extra] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5 });
    expect(e.findings.counts).toMatchObject({ selectedAuthorizations: 14, otherCardAuthorizations: 6, noCardReferenceAuthorizations: 6, notApplicable: 12, comparableAuthorizations: 1, eligibleOrUnknownAuthorizations: 2 });
    expect(e.findings.pendingPresence.unresolvedIndexes).toEqual([]);
  });

  it("preserves confirmed absent card metadata independently of focal authorization observations", () => {
    const e = scored({ ...single(), card: { result: "confirmed_absent" } });
    expect(e.findings.card).toEqual({ result: "confirmed_absent" });
    expect(e.findings.cardEvidence).toEqual({ identity: "confirmed_absent", focalStatus: "unknown", createdOffsetSeconds: null, authorizationIndexes: [0] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_card_authorization_evidence" });
    expect(e.findings.coverage.state).toBe("complete");
  });

  it("does not reassign authorizations or attribute current status after a returned card identity mismatch", () => {
    const input = { ...single(), card: { ...context().card, returnedAlias: "other", status: "canceled", createdAt: 500 },
      authorizations: [row(), { ...row(), alias: "b", cardRef: ref("other"), status: "closed" }],
    };
    const e = scored(input);
    expect(e.findings.card).toEqual(input.card);
    expect(e.findings.cardEvidence).toEqual({ identity: "identity_mismatch", focalStatus: "unknown", createdOffsetSeconds: null, authorizationIndexes: [0] });
    expect(e.findings.authorizations.map(r => r.membership)).toEqual(["focal_card", "other_card"]);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_card_authorization_evidence" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it.each(["complete", "partial", "unavailable"])("keeps unknown card evidence under %s state without blocking known focal rows", cardState => {
    const e = scored({ ...single(), cardState, card: { result: "unknown" } });
    expect(e.findings.cardEvidence).toEqual({ identity: "unknown", focalStatus: "unknown", createdOffsetSeconds: null, authorizationIndexes: [0] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_card_authorization_evidence" });
    expect(e.join.sources[0]).toEqual({ source: "supplied_card_observation", status: "degraded", records: 0 });
  });

  it("keeps every normalized current card status independent of the authorization denominator", () => {
    for (const status of ["active", "inactive", "canceled", "other", "unknown"]) {
      const e = scored({ ...single(), card: { ...context().card, status } });
      expect(e.findings.cardEvidence.focalStatus).toBe(status);
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.coverage.state).toBe(status === "unknown" ? "partial" : "complete");
      expect(e.findings).not.toHaveProperty("cancellationConfirmed");
      expect(e.findings).not.toHaveProperty("canceledAt");
      expect(e.findings).not.toHaveProperty("complianceStatus");
    }
  });

  it("treats closed, reversed and other as known labels outside pending without financial conclusions", () => {
    for (const status of ["closed", "reversed", "other"]) {
      const e = scored({ ...single(), authorizations: [{ ...row(), status }] });
      expect(e.findings.authorizations[0]).toMatchObject({ status, statusClass: "not_pending", comparison: "not_pending", reason: "focal_nonpending", couldBeFocalPending: false });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_card_authorization_evidence" });
      expect(e.findings.pendingPresence.state).toBe("no_pending_in_supplied_set");
    }
  });

  it("retains approved flags and creation times without converting them into pending or historical-blocking evidence", () => {
    for (const approved of [true, false, null]) {
      for (const createdAt of [900, 1100, null]) {
        const e = scored({ ...single(), authorizations: [{ ...row(), approved, createdAt }] });
        expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
        expect(e.findings.authorizations[0]).toMatchObject({ approved, createdAt, comparison: "pending", createdOffsetSeconds: createdAt === null ? null : createdAt - 1000 });
        expect(e.findings.coverage.state).toBe(approved === null || createdAt === null ? "partial" : "complete");
      }
    }
    const e = scored({ ...single(), card: { ...context().card, createdAt: null } });
    expect(e.findings.cardEvidence).toMatchObject({ identity: "matched", focalStatus: "canceled", createdOffsetSeconds: null });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("degrades unknown metadata in excluded rows without changing score or eligible coverage", () => {
    for (const extra of [
      { ...row(), alias: "z", cardRef: ref("other"), status: "unknown" },
      { ...row(), alias: "z", cardRef: { state: "none" }, createdAt: null },
      { ...row(), alias: "z", cardRef: ref("other"), approved: null },
    ]) {
      const e = scored({ ...single(), authorizations: [row(), extra] });
      expect(e.findings.counts).toMatchObject({ selectedAuthorizations: 2, notApplicable: 1, comparableAuthorizations: 1, eligibleOrUnknownAuthorizations: 1 });
      expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_card_authorization_evidence" });
      expect(e.findings.authorizations[1]).toMatchObject(extra);
      expect(e.degraded[0]?.confidence_penalty).toBe(0);
    }
  });

  it("retains a complete literal unscored case with unknown membership and a bounded negative presence result", () => {
    const input = { ...context(), card: { result: "found", returnedAlias: "other", status: "canceled", createdAt: 500 },
      authorizations: [
        { alias: "c", cardRef: { state: "none" }, status: "pending", createdAt: 1000, approved: null },
        { alias: "b", cardRef: ref("other"), status: "unknown", createdAt: null, approved: true },
        { alias: "a", cardRef: { state: "unknown" }, status: "closed", createdAt: 900, approved: false },
      ],
    };
    const expected = { ...context(), card: input.card,
      authorizations: [
        { alias: "a", cardRef: { state: "unknown" }, status: "closed", createdAt: 900, approved: false, membership: "unknown", statusClass: "not_pending", comparison: "unknown", reason: "unknown_card_reference", createdOffsetSeconds: -100, couldBeFocalPending: false },
        { alias: "b", cardRef: ref("other"), status: "unknown", createdAt: null, approved: true, membership: "other_card", statusClass: "unknown", comparison: "not_applicable", reason: "other_card_reference", createdOffsetSeconds: null, couldBeFocalPending: false },
        { alias: "c", cardRef: { state: "none" }, status: "pending", createdAt: 1000, approved: null, membership: "reference_none", statusClass: "pending", comparison: "not_applicable", reason: "no_card_reference", createdOffsetSeconds: 0, couldBeFocalPending: false },
      ],
      cardEvidence: { identity: "identity_mismatch", focalStatus: "unknown", createdOffsetSeconds: null, authorizationIndexes: [] },
      pendingPresence: { state: "no_pending_in_supplied_set", reason: "complete_selection_without_possible_pending", observedIndexes: [], unresolvedIndexes: [] },
      counts: {
        selectedAuthorizations: 3, focalAuthorizations: 0, otherCardAuthorizations: 1, noCardReferenceAuthorizations: 1, unknownCardReferences: 1,
        pendingStatusObservations: 1, nonpendingStatusObservations: 1, unknownStatusObservations: 1,
        pendingFocalAuthorizations: 0, nonpendingFocalAuthorizations: 0, unknownFocalStatuses: 0,
        unknownComparisons: 1, notApplicable: 2, comparableAuthorizations: 0, eligibleOrUnknownAuthorizations: 1, unresolvedPendingCandidates: 0,
      },
      coverage: { state: "partial", authorizationResolutionFraction: 0 }, pendingSharePercent: null,
    };
    expect(assessCardAuthorizationEvidence(input, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: expected });
    expect(CardAuthorizationEvidenceFindings.parse(expected)).toEqual(expected);
  });

  it.each(["complete", "partial", "unavailable"])("retains empty %s authorization selections and current canceled metadata without a score", authorizationsState => {
    const r = assessCardAuthorizationEvidence({ ...context(), authorizationsState, authorizations: [] }, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: {
      card: context().card, authorizationsState, authorizations: [],
      cardEvidence: { identity: "matched", focalStatus: "canceled", createdOffsetSeconds: -900, authorizationIndexes: [] },
      pendingPresence: { state: authorizationsState === "complete" ? "no_pending_in_supplied_set" : "unknown", observedIndexes: [], unresolvedIndexes: [] },
      counts: { selectedAuthorizations: 0, comparableAuthorizations: 0, eligibleOrUnknownAuthorizations: 0 },
      coverage: { state: authorizationsState === "complete" ? "complete" : "partial", authorizationResolutionFraction: null }, pendingSharePercent: null,
    } });
    expect(r).not.toHaveProperty("envelope");
    expect(r).not.toHaveProperty("decision");
  });

  it("preserves positive observations under partial selection and gives incomplete negatives precise reasons", () => {
    const positive = scored({ ...single(), authorizationsState: "partial" });
    expect(positive.findings.pendingPresence).toEqual({ state: "observed_pending", reason: "matching_pending_authorizations", observedIndexes: [0], unresolvedIndexes: [] });
    expect(positive.decision).toMatchObject({ score: 100, confidence: 1 });
    const knownNonpending = scored({ ...single(), authorizationsState: "partial", authorizations: [{ ...row(), status: "closed" }] });
    expect(knownNonpending.findings.pendingPresence).toEqual({ state: "unknown", reason: "incomplete_selection", observedIndexes: [], unresolvedIndexes: [] });
    expect(knownNonpending.decision).toMatchObject({ score: 0, confidence: 1 });
    const unresolved = findings({ ...single(), authorizationsState: "partial", authorizations: [{ ...row(), status: "unknown" }] });
    expect(unresolved.pendingPresence).toEqual({ state: "unknown", reason: "incomplete_selection_and_unresolved_candidates", observedIndexes: [], unresolvedIndexes: [0] });
  });

  it("never uses an authorization identity as a card reference or merges the two namespaces", () => {
    const f = findings({ ...single(), authorizations: [{ ...row(), alias: "focal", cardRef: ref("other") }] });
    expect(f.authorizations[0]).toMatchObject({ membership: "other_card", comparison: "not_applicable" });
    expect(f.cardEvidence.authorizationIndexes).toEqual([]);
    const matched = scored({ ...single(), authorizations: [{ ...row(), alias: "focal" }] });
    expect(matched.findings.cardEvidence.authorizationIndexes).toEqual([0]);
  });

  it("keeps extreme signed creation offsets descriptive and separate from cancellation timing", () => {
    const positive = scored({ ...single(), capturedAt: 1, card: { ...context().card, createdAt: 4_102_444_800 }, authorizations: [{ ...row(), createdAt: 4_102_444_800 }] });
    expect(positive.findings.cardEvidence.createdOffsetSeconds).toBe(4_102_444_799);
    expect(positive.findings.authorizations[0]?.createdOffsetSeconds).toBe(4_102_444_799);
    const negative = scored({ ...single(), capturedAt: 4_102_444_800, card: { ...context().card, createdAt: 1 }, authorizations: [{ ...row(), createdAt: 1 }] });
    expect(negative.findings.cardEvidence.createdOffsetSeconds).toBe(-4_102_444_799);
    expect(negative.findings.authorizations[0]?.createdOffsetSeconds).toBe(-4_102_444_799);
    expect(negative.decision.score).toBe(positive.decision.score);
  });

  it("rejects contradictory source states, duplicate selection identities and excess cardinality", () => {
    for (const invalid of [
      { ...single(), cardState: "unavailable" }, { ...single(), cardState: "unavailable", card: { result: "confirmed_absent" } },
      { ...single(), authorizationsState: "unavailable" }, { ...single(), cardState: "failed" }, { ...single(), authorizationsState: "failed" },
      { ...single(), authorizations: [row(), row()] },
      { ...single(), authorizations: Array.from({ length: 17 }, (_, i) => ({ ...row(), alias: "r" + i })) },
      { ...single(), authorizations: undefined }, { ...single(), card: undefined }, { ...single(), basis: "live_stripe" },
    ]) expect(CardAuthorizationEvidenceInput.safeParse(invalid).success).toBe(false);
  });

  it("enforces card/result and reference unions without pretending unknown records carry observed identities", () => {
    for (const result of ["confirmed_absent", "unknown"]) {
      for (const [key, value] of [["returnedAlias", "observed"], ["status", "unknown"], ["createdAt", null]] as const) {
        expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), card: { result, [key]: value } }).success).toBe(false);
      }
    }
    for (const card of [
      { ...context().card, returnedAlias: null }, { ...context().card, status: undefined },
      { ...context().card, status: "blocked" }, { ...context().card, createdAt: undefined },
    ]) expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), card }).success).toBe(false);
    for (const cardRef of [{ state: "known" }, { state: "unknown", alias: "hidden" }, { state: "none", alias: "hidden" }, { state: "absent" }, null]) {
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), authorizations: [{ ...row(), cardRef }] }).success).toBe(false);
    }
    for (const auth of [{ ...row(), status: "settled" }, { ...row(), approved: undefined }, { ...row(), approved: "false" }]) {
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), authorizations: [auth] }).success).toBe(false);
    }
  });

  it("rejects raw financial, identity, cancellation and provider material at every boundary", () => {
    for (const field of ["amount", "currency", "merchant", "cardholder", "card_number", "last4", "card_id", "canceledAt", "cancellation_reason", "url", "api_key", "payload"]) {
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), [field]: "unsupported" }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), card: { ...context().card, [field]: "unsupported" } }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), authorizations: [{ ...row(), [field]: "unsupported" }] }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), authorizations: [{ ...row(), cardRef: { ...ref("focal"), [field]: "unsupported" } }] }).success).toBe(false);
    }
  });

  it("rejects invalid aliases and epochs without coercion", () => {
    for (const alias of ["", "x".repeat(49), "a.b", "a b", "a/b", "é", undefined]) {
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), scopeAlias: alias }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), focalCardAlias: alias }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), card: { ...context().card, returnedAlias: alias } }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), authorizations: [{ ...row(), alias }] }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), authorizations: [{ ...row(), cardRef: { state: "known", alias } }] }).success).toBe(false);
    }
    for (const timestamp of [0, -1, 1.5, 4_102_444_801, "1000", Infinity, Number.NaN]) {
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), capturedAt: timestamp }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), card: { ...context().card, createdAt: timestamp } }).success).toBe(false);
      expect(CardAuthorizationEvidenceInput.safeParse({ ...single(), authorizations: [{ ...row(), createdAt: timestamp }] }).success).toBe(false);
    }
  });

  it("reconstructs every derived dimension, witness, count, ratio and source consistency", () => {
    const f = expectedMixed();
    for (const key of Object.keys(f.counts) as (keyof typeof f.counts)[]) {
      expect(CardAuthorizationEvidenceFindings.safeParse({ ...f, counts: { ...f.counts, [key]: f.counts[key] + 1 } }).success).toBe(false);
    }
    const invalid = [
      { ...f, authorizations: f.authorizations.map((r, i) => i === 3 ? { ...r, couldBeFocalPending: true } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 4 ? { ...r, couldBeFocalPending: true } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 3 ? { ...r, comparison: "not_pending" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 4 ? { ...r, membership: "focal_card" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 0 ? { ...r, statusClass: "not_pending" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 0 ? { ...r, reason: "unknown_card_reference" } : r) },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 0 ? { ...r, createdOffsetSeconds: 100 } : r) },
      { ...f, authorizations: [...f.authorizations].reverse() },
      { ...f, cardEvidence: { ...f.cardEvidence, identity: "confirmed_absent" } },
      { ...f, cardEvidence: { ...f.cardEvidence, focalStatus: "active" } },
      { ...f, cardEvidence: { ...f.cardEvidence, authorizationIndexes: [0, 1, 2, 4] } },
      { ...f, pendingPresence: { ...f.pendingPresence, state: "no_pending_in_supplied_set" } },
      { ...f, pendingPresence: { ...f.pendingPresence, observedIndexes: [0, 0] } },
      { ...f, pendingPresence: { ...f.pendingPresence, unresolvedIndexes: [2, 3, 6] } },
      { ...f, pendingPresence: { ...f.pendingPresence, unresolvedIndexes: [6, 2] } },
      { ...f, coverage: { state: "complete", authorizationResolutionFraction: 0.4 } },
      { ...f, coverage: { state: "partial", authorizationResolutionFraction: 1 } },
      { ...f, pendingSharePercent: 0 }, { ...f, pendingSharePercent: null },
      { ...f, cardState: "unavailable" }, { ...f, authorizationsState: "unavailable" },
      { ...f, extra: true }, { ...f, counts: { ...f.counts, extra: 0 } },
      { ...f, authorizations: f.authorizations.map((r, i) => i === 0 ? { ...r, extra: true } : r) },
    ];
    for (const forged of invalid) expect(CardAuthorizationEvidenceFindings.safeParse(forged).success).toBe(false);
    const mismatch = findings({ ...single(), card: { ...context().card, returnedAlias: "wrong" } });
    expect(CardAuthorizationEvidenceFindings.safeParse({ ...mismatch, cardEvidence: { ...mismatch.cardEvidence, focalStatus: "canceled", createdOffsetSeconds: -900 } }).success).toBe(false);
  });

  it("sorts without mutating source evidence and separates report-generation time from observations", () => {
    const input = mixed(), before = JSON.stringify(input);
    const e = scored(input);
    expect(scored({ ...input, authorizations: [...input.authorizations].reverse() })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessCardAuthorizationEvidence(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored observations");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains sixteen 48-character rows in dense/mixed full scored and full unscored canonical records", () => {
    const alias = (prefix: string, i = 0) => (prefix + String(i).padStart(2, "0")).padEnd(48, "x");
    const input = { ...context(), scopeAlias: alias("scope"), focalCardAlias: alias("card"), capturedAt: 1,
      cardState: "partial", card: { result: "found", returnedAlias: alias("card"), status: "canceled", createdAt: 4_102_444_800 },
      authorizations: Array.from({ length: 16 }, (_, i) => ({ alias: alias("auth", i), cardRef: ref(alias("card")), status: "pending", createdAt: 4_102_444_800, approved: false })),
    };
    const dense = scored(input);
    const mixedInput = { ...input, authorizations: input.authorizations.map((r, i) => ({ ...r,
      cardRef: i % 8 < 3 ? ref(alias("card")) : i % 8 < 5 ? ref(alias("other", i)) : i % 8 === 5 ? { state: "none" } : { state: "unknown" },
      status: ["pending", "closed", "unknown", "pending", "unknown", "pending", "pending", "closed"][i % 8],
      approved: i % 2 ? null : false,
    })) };
    const mixedResult = scored(mixedInput);
    const unscoredInput = { ...input, authorizations: input.authorizations.map(r => ({ ...r, status: "unknown" })) };
    const unscored = assessCardAuthorizationEvidence(unscoredInput, now);
    if (unscored.kind !== "not_scored") throw Error("Expected full unscored evidence");
    const record = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const inputBytes = Buffer.byteLength(JSON.stringify(input));
    const denseBytes = Buffer.byteLength(JSON.stringify(dense));
    const mixedBytes = Buffer.byteLength(JSON.stringify(mixedResult));
    const unscoredBytes = Buffer.byteLength(JSON.stringify(record));
    process.stdout.write("HUGR_CARD_AUTHORIZATION_EVIDENCE_BOUND " + JSON.stringify({ tool: TOOL, rows: 16, aliasLength: 48,
      inputBytes, denseBytes, mixedBytes, unscoredBytes, providerCallBasis: "source_review_only" }) + "\n");
    for (const bytes of [denseBytes, mixedBytes, unscoredBytes]) expect(bytes).toBeLessThanOrEqual(20_000);
    for (const f of [dense.findings, mixedResult.findings, unscored.findings]) {
      expect(f.authorizations).toHaveLength(16);
      expect(f.authorizations.every(r => r.alias.length === 48)).toBe(true);
      expect(CardAuthorizationEvidenceFindings.safeParse(f).success).toBe(true);
    }
    expect(dense.findings.cardEvidence.authorizationIndexes).toHaveLength(16);
    expect(dense.findings.pendingPresence.observedIndexes).toHaveLength(16);
    expect(dense.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(mixedResult.decision).toMatchObject({ score: 50, confidence: 0.4 });
    expect(mixedResult.findings.counts).toMatchObject({ selectedAuthorizations: 16, comparableAuthorizations: 4, eligibleOrUnknownAuthorizations: 10, unresolvedPendingCandidates: 4 });
    expect(unscored.findings.cardEvidence.authorizationIndexes).toHaveLength(16);
    expect(unscored.findings.pendingPresence.unresolvedIndexes).toHaveLength(16);
    expect(unscored.findings.pendingPresence.state).toBe("unknown");
    expect(unscored.findings.coverage.authorizationResolutionFraction).toBe(0);
  });
});
