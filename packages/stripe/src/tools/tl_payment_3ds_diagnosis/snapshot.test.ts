import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, PaymentActionEvidenceInput, PaymentActionEvidenceFindings, assessPaymentActionEvidence } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const base = () => ({
  scopeAlias: "sample", capturedAt: 1000, selectionState: "partial",
  basis: "supplied_payment_action_observations",
  rows: [
    { alias: "a", status: "requires_action", nextAction: { kind: "redirect_to_url", redirectUrl: "present", returnUrl: "absent" }, paymentMethod: { kind: "card", threeDsSupported: true } },
    { alias: "b", status: "requires_action", nextAction: { kind: "use_stripe_sdk", sdkPayload: "absent" }, paymentMethod: { kind: "card", threeDsSupported: false } },
    { alias: "c", status: "requires_action", nextAction: { kind: "unknown" }, paymentMethod: { kind: "unknown" } },
  ],
});
const expectedCounts = {
  selectedIntents: 3, requiresAction: 3, otherStatus: 0, unknownStatus: 0,
  presentActionMaterial: 1, absentActionMaterial: 1, unknownActionMaterial: 1,
  notApplicable: 0, comparableActionMaterial: 2, eligibleOrUnknown: 3,
  cardSupported: 1, cardUnsupported: 1, cardSupportUnknown: 0,
  nonCardMethods: 0, noPaymentMethod: 0, unknownPaymentMethod: 1,
};
const expectedFindings = () => ({
  scopeAlias: "sample", capturedAt: 1000, selectionState: "partial",
  basis: "supplied_payment_action_observations",
  rows: [
    { alias: "a", status: "requires_action", nextAction: { kind: "redirect_to_url", redirectUrl: "present", returnUrl: "absent" }, paymentMethod: { kind: "card", threeDsSupported: true }, actionEvidence: "present", reason: "redirect_url_presence" },
    { alias: "b", status: "requires_action", nextAction: { kind: "use_stripe_sdk", sdkPayload: "absent" }, paymentMethod: { kind: "card", threeDsSupported: false }, actionEvidence: "absent", reason: "sdk_payload_presence" },
    { alias: "c", status: "requires_action", nextAction: { kind: "unknown" }, paymentMethod: { kind: "unknown" }, actionEvidence: "unknown", reason: "unknown_action_type" },
  ],
  counts: { ...expectedCounts },
  coverage: { state: "partial", actionResolutionFraction: 2 / 3 },
  missingActionMaterialSharePercent: 50,
});
const known = () => ({
  alias: "one", status: "requires_action",
  nextAction: { kind: "redirect_to_url", redirectUrl: "present", returnUrl: "present" },
  paymentMethod: { kind: "card", threeDsSupported: true },
});
function assess(raw: unknown = base()) {
  const r = assessPaymentActionEvidence(raw, now);
  if (r.kind !== "validated_candidate") throw Error("Expected scored action evidence");
  const prepared = prepareQualifiedEnvelope(TOOL, r.envelope, PaymentActionEvidenceFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  return r.envelope;
}

describe(TOOL, () => {
  it("retains independently calculated mixed action observations and metadata", () => {
    const e = assess();
    expect(e.findings).toEqual(expectedFindings());
    expect(e.decision).toMatchObject({ verdict: "partial_payment_action_evidence", score: 50, confidence: 2 / 3, counts: expectedCounts });
    expect(e.degraded).toHaveLength(1);
    expect(e.join.sources).toEqual([{ source: "supplied_payment_action_observations", status: "degraded", records: 3 }]);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it.each([
    { nextAction: { kind: "redirect_to_url", redirectUrl: "present", returnUrl: "absent" }, evidence: "present", reason: "redirect_url_presence", score: 0 },
    { nextAction: { kind: "redirect_to_url", redirectUrl: "absent", returnUrl: "present" }, evidence: "absent", reason: "redirect_url_presence", score: 100 },
    { nextAction: { kind: "use_stripe_sdk", sdkPayload: "present" }, evidence: "present", reason: "sdk_payload_presence", score: 0 },
    { nextAction: { kind: "use_stripe_sdk", sdkPayload: "absent" }, evidence: "absent", reason: "sdk_payload_presence", score: 100 },
    { nextAction: { kind: "none" }, evidence: "absent", reason: "no_next_action", score: 100 },
  ])("classifies explicit primary field presence: $reason / $evidence", ({ nextAction, evidence, reason, score }) => {
    const e = assess({ ...base(), selectionState: "complete", rows: [{ ...known(), nextAction }] });
    expect(e.findings.rows[0]).toMatchObject({ actionEvidence: evidence, reason });
    expect(e.decision).toMatchObject({ score, confidence: 1, verdict: score ? "observed_action_evidence_gaps" : "observed_action_evidence_present" });
    expect(e.degraded).toEqual([]);
  });

  it("preserves complete typed evidence when all primary action observations are unknown", () => {
    const input = { ...base(), rows: [{ ...known(), nextAction: { kind: "redirect_to_url", redirectUrl: "unknown", returnUrl: "absent" }, paymentMethod: { kind: "card", threeDsSupported: false } }] };
    const expected = {
      ...input,
      rows: [{ ...input.rows[0], actionEvidence: "unknown", reason: "redirect_url_presence" }],
      counts: {
        selectedIntents: 1, requiresAction: 1, otherStatus: 0, unknownStatus: 0,
        presentActionMaterial: 0, absentActionMaterial: 0, unknownActionMaterial: 1,
        notApplicable: 0, comparableActionMaterial: 0, eligibleOrUnknown: 1,
        cardSupported: 0, cardUnsupported: 1, cardSupportUnknown: 0,
        nonCardMethods: 0, noPaymentMethod: 0, unknownPaymentMethod: 0,
      },
      coverage: { state: "partial", actionResolutionFraction: 0 },
      missingActionMaterialSharePercent: null,
    };
    expect(assessPaymentActionEvidence(input, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: expected });
    expect(PaymentActionEvidenceFindings.parse(expected)).toEqual(expected);
  });

  it("distinguishes known other, unknown type and unknown status without inventing absence", () => {
    const inputs = [
      { row: { ...known(), nextAction: { kind: "other" } }, reason: "unmodeled_action_type" },
      { row: { ...known(), nextAction: { kind: "unknown" } }, reason: "unknown_action_type" },
      { row: { ...known(), nextAction: { kind: "use_stripe_sdk", sdkPayload: "unknown" } }, reason: "sdk_payload_presence" },
      { row: { ...known(), status: "unknown" }, reason: "unknown_status" },
    ];
    for (const { row, reason } of inputs) {
      expect(assessPaymentActionEvidence({ ...base(), rows: [row] }, now)).toMatchObject({
        kind: "not_scored", findings: {
          rows: [{ actionEvidence: "unknown", reason }],
          counts: { comparableActionMaterial: 0, absentActionMaterial: 0, unknownActionMaterial: 1, eligibleOrUnknown: 1 },
          coverage: { state: "partial", actionResolutionFraction: 0 }, missingActionMaterialSharePercent: null,
        },
      });
    }
  });

  it("excludes known other statuses from both the score and action coverage denominators", () => {
    const unrelated = Array.from({ length: 10 }, (_, i) => ({ ...known(), alias: "other_" + i, status: "other" }));
    const e = assess({ ...base(), rows: [...base().rows, ...unrelated] });
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3 });
    expect(e.findings.counts).toMatchObject({ selectedIntents: 13, otherStatus: 10, notApplicable: 10, comparableActionMaterial: 2, eligibleOrUnknown: 3 });
    expect(e.findings.rows.filter(r => r.status === "other").every(r => r.actionEvidence === "not_applicable" && r.reason === "status_not_requires_action")).toBe(true);
    const onlyOther = assessPaymentActionEvidence({ ...base(), selectionState: "complete", rows: unrelated }, now);
    expect(onlyOther).toMatchObject({ kind: "not_scored", findings: {
      counts: { notApplicable: 10, comparableActionMaterial: 0, eligibleOrUnknown: 0 },
      coverage: { state: "complete", actionResolutionFraction: null }, missingActionMaterialSharePercent: null,
    } });
  });

  it("keeps unknown eligibility in the action coverage denominator", () => {
    const e = assess({ ...base(), rows: [known(), { ...known(), alias: "unknown", status: "unknown" }] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 0.5 });
    expect(e.findings.counts).toMatchObject({ requiresAction: 1, unknownStatus: 1, unknownActionMaterial: 1, eligibleOrUnknown: 2, comparableActionMaterial: 1 });
  });

  it("retains return URL and card capability independently of primary action field evidence", () => {
    for (const supported of [true, false, null]) {
      for (const returnUrl of ["present", "absent", "unknown"]) {
        const e = assess({ ...base(), selectionState: "complete", rows: [{ ...known(), nextAction: { kind: "redirect_to_url", redirectUrl: "present", returnUrl }, paymentMethod: { kind: "card", threeDsSupported: supported } }] });
        expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
        expect(e.findings.rows[0]).toMatchObject({ nextAction: { returnUrl }, paymentMethod: { threeDsSupported: supported }, actionEvidence: "present" });
        expect(e.findings.coverage.state).toBe(supported === null || returnUrl === "unknown" ? "partial" : "complete");
        if (supported === null || returnUrl === "unknown") expect(e.degraded[0]?.confidence_penalty).toBe(0);
      }
    }
  });

  it("keeps non-card, absent and unknown payment methods distinct without changing action classification", () => {
    const rows = ["non_card", "none", "unknown"].map((kind, i) => ({ ...known(), alias: "method_" + i, paymentMethod: { kind } }));
    const e = assess({ ...base(), rows });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.counts).toMatchObject({ cardSupported: 0, cardUnsupported: 0, cardSupportUnknown: 0, nonCardMethods: 1, noPaymentMethod: 1, unknownPaymentMethod: 1, presentActionMaterial: 3 });
  });

  it.each(["complete", "partial", "unavailable"])("preserves empty %s selections with no invented zero score", selectionState => {
    const r = assessPaymentActionEvidence({ ...base(), selectionState, rows: [] }, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: {
      selectionState, rows: [], counts: { selectedIntents: 0, comparableActionMaterial: 0, eligibleOrUnknown: 0 },
      coverage: { state: selectionState === "complete" ? "complete" : "partial", actionResolutionFraction: null },
      missingActionMaterialSharePercent: null,
    } });
    expect(r).not.toHaveProperty("decision");
    expect(r).not.toHaveProperty("envelope");
  });

  it("keeps declared partial collection visible even when supplied primary evidence is fully resolved", () => {
    const e = assess({ ...base(), rows: [known()] });
    expect(e.decision).toMatchObject({ verdict: "partial_payment_action_evidence", score: 0, confidence: 1 });
    expect(e.degraded).toHaveLength(1);
    expect(e.join.sources[0]?.status).toBe("degraded");
  });

  it("rejects unavailable-with-data, duplicate identities, invalid bounds and unknown scalar categories", () => {
    const invalid = [
      { ...base(), selectionState: "unavailable" }, { ...base(), selectionState: "failed" },
      { ...base(), rows: [known(), known()] },
      { ...base(), rows: Array.from({ length: 17 }, (_, i) => ({ ...known(), alias: "i_" + i })) },
      { ...base(), rows: undefined }, { ...base(), basis: "live_stripe" },
      { ...base(), rows: [{ ...known(), status: "succeeded" }] },
      { ...base(), rows: [{ ...known(), nextAction: { kind: "redirect_to_url", redirectUrl: true, returnUrl: "present" } }] },
      { ...base(), rows: [{ ...known(), nextAction: { kind: "use_stripe_sdk" } }] },
      { ...base(), rows: [{ ...known(), paymentMethod: { kind: "card", threeDsSupported: "true" } }] },
      { ...base(), rows: [{ ...known(), paymentMethod: { kind: "card" } }] },
      { ...base(), rows: [{ ...known(), paymentMethod: null }] },
    ];
    for (const input of invalid) expect(PaymentActionEvidenceInput.safeParse(input).success).toBe(false);
    for (const capturedAt of [0, -1, 1.5, 4_102_444_801, "1000", Number.NaN, Infinity]) {
      expect(PaymentActionEvidenceInput.safeParse({ ...base(), capturedAt }).success).toBe(false);
    }
    for (const alias of ["", "x".repeat(49), "a.b", "a b", "a/b", "é", undefined]) {
      expect(PaymentActionEvidenceInput.safeParse({ ...base(), rows: [{ ...known(), alias }] }).success).toBe(false);
    }
  });

  it("rejects raw URLs, secrets, card details and cross-variant fields at every observation boundary", () => {
    for (const field of ["url", "client_secret", "card_number", "customer_id", "rawPayload"]) {
      expect(PaymentActionEvidenceInput.safeParse({ ...base(), [field]: "unsupported" }).success).toBe(false);
      expect(PaymentActionEvidenceInput.safeParse({ ...base(), rows: [{ ...known(), [field]: "unsupported" }] }).success).toBe(false);
      expect(PaymentActionEvidenceInput.safeParse({ ...base(), rows: [{ ...known(), nextAction: { ...known().nextAction, [field]: "unsupported" } }] }).success).toBe(false);
      expect(PaymentActionEvidenceInput.safeParse({ ...base(), rows: [{ ...known(), paymentMethod: { ...known().paymentMethod, [field]: "unsupported" } }] }).success).toBe(false);
    }
    for (const nextAction of [
      { kind: "none", redirectUrl: "present" },
      { kind: "unknown", sdkPayload: "present" },
      { kind: "other", rawType: "unsupported" },
      { kind: "use_stripe_sdk", sdkPayload: "present", returnUrl: "present" },
    ]) expect(PaymentActionEvidenceInput.safeParse({ ...base(), rows: [{ ...known(), nextAction }] }).success).toBe(false);
    expect(PaymentActionEvidenceInput.safeParse({ ...base(), rows: [{ ...known(), paymentMethod: { kind: "non_card", threeDsSupported: false } }] }).success).toBe(false);
  });

  it("rejects fabricated classifications, counts, denominators, ratios, ordering and source claims", () => {
    const f = expectedFindings();
    const invalid = [
      { ...f, rows: [{ ...f.rows[0], actionEvidence: "absent" }, ...f.rows.slice(1)] },
      { ...f, rows: [{ ...f.rows[0], reason: "sdk_payload_presence" }, ...f.rows.slice(1)] },
      { ...f, rows: [...f.rows].reverse() },
      { ...f, counts: { ...f.counts, cardSupported: 2 } },
      { ...f, counts: { ...f.counts, absentActionMaterial: 0 } },
      { ...f, counts: { ...f.counts, eligibleOrUnknown: 2 } },
      { ...f, coverage: { state: "complete", actionResolutionFraction: 2 / 3 } },
      { ...f, coverage: { ...f.coverage, actionResolutionFraction: 1 } },
      { ...f, missingActionMaterialSharePercent: 100 },
      { ...f, selectionState: "unavailable" },
      { ...f, hidden: true }, { ...f, counts: { ...f.counts, hidden: 1 } },
      { ...f, rows: [{ ...f.rows[0], hidden: true }, ...f.rows.slice(1)] },
    ];
    for (const findings of invalid) expect(PaymentActionEvidenceFindings.safeParse(findings).success).toBe(false);
  });

  it("sorts without mutating input and keeps clock changes outside observation semantics", () => {
    const input = base();
    input.rows.reverse();
    const before = JSON.stringify(input);
    const e = assess(input);
    expect(e.findings).toEqual(expectedFindings());
    expect(assess({ ...input, rows: [...input.rows].reverse() })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessPaymentActionEvidence(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored observations");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum-cardinality scored and unscored records inside the canonical cap", () => {
    const input = {
      ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800,
      rows: Array.from({ length: 16 }, (_, i) => ({
        alias: "i" + String(i).padStart(2, "0") + "x".repeat(45), status: "requires_action",
        nextAction: { kind: "redirect_to_url", redirectUrl: "absent", returnUrl: "unknown" },
        paymentMethod: { kind: "card", threeDsSupported: false },
      })),
    };
    const scored = assess(input);
    const unscored = assessPaymentActionEvidence({ ...input, rows: input.rows.map(r => ({ ...r, nextAction: { ...r.nextAction, redirectUrl: "unknown" } })) }, now);
    if (unscored.kind !== "not_scored") throw Error("Expected unscored full evidence");
    const unscoredRecord = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const qualifiedBytes = Buffer.byteLength(JSON.stringify(scored));
    const unscoredBytes = Buffer.byteLength(JSON.stringify(unscoredRecord));
    console.info("HUGR_PAYMENT_ACTION_EVIDENCE_BOUND " + JSON.stringify({ tool: TOOL, rows: 16, qualifiedBytes, unscoredBytes, providerCalls: 0, providerCallsBasis: "source review; not an instrumented network trace" }));
    expect(qualifiedBytes).toBeLessThanOrEqual(20_000);
    expect(unscoredBytes).toBeLessThanOrEqual(20_000);
    expect(scored.findings.rows).toHaveLength(16);
    expect(unscored.findings.rows).toHaveLength(16);
    expect(scored.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(unscored.findings.coverage.actionResolutionFraction).toBe(0);
    expect(PaymentActionEvidenceFindings.safeParse(unscored.findings).success).toBe(true);
  });
});
