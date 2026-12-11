// Pure analysis of supplied payment action field-presence observations.
// No provider requests, raw action payloads, payment data or execution guidance.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "stripe_payment_action_evidence_snapshot";
const presence = z.enum(["present", "absent", "unknown"]);
const nextAction = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("redirect_to_url"), redirectUrl: presence, returnUrl: presence }),
  z.strictObject({ kind: z.literal("use_stripe_sdk"), sdkPayload: presence }),
  z.strictObject({ kind: z.literal("other") }),
  z.strictObject({ kind: z.literal("none") }),
  z.strictObject({ kind: z.literal("unknown") }),
]);
const paymentMethod = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("card"), threeDsSupported: z.boolean().nullable() }),
  z.strictObject({ kind: z.literal("non_card") }),
  z.strictObject({ kind: z.literal("none") }),
  z.strictObject({ kind: z.literal("unknown") }),
]);
const observation = z.strictObject({
  alias: observationId,
  status: z.enum(["requires_action", "other", "unknown"]),
  nextAction,
  paymentMethod,
});
const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  selectionState: sourceState,
  basis: z.literal("supplied_payment_action_observations"),
};
const count = z.number().int().min(0).max(16);
const actionEvidence = z.enum(["present", "absent", "unknown", "not_applicable"]);
const reason = z.enum([
  "redirect_url_presence", "sdk_payload_presence", "no_next_action",
  "unmodeled_action_type", "unknown_action_type", "status_not_requires_action", "unknown_status",
]);

export const PaymentActionEvidenceInput = z.strictObject({
  ...context,
  rows: z.array(observation).max(16),
}).superRefine((s, ctx) => {
  if (new Set(s.rows.map(r => r.alias)).size !== s.rows.length) {
    ctx.addIssue({ code: "custom", path: ["rows"], message: "Duplicate intent alias" });
  }
  if (s.selectionState === "unavailable" && s.rows.length > 0) {
    ctx.addIssue({ code: "custom", path: ["rows"], message: "Unavailable selection cannot carry observations" });
  }
});
type Input = z.infer<typeof PaymentActionEvidenceInput>;
type Observation = z.infer<typeof observation>;
type Classification = { actionEvidence: z.infer<typeof actionEvidence>; reason: z.infer<typeof reason> };

function classify(row: Observation): Classification {
  if (row.status === "other") return { actionEvidence: "not_applicable", reason: "status_not_requires_action" };
  if (row.status === "unknown") return { actionEvidence: "unknown", reason: "unknown_status" };
  switch (row.nextAction.kind) {
    case "redirect_to_url": return { actionEvidence: row.nextAction.redirectUrl, reason: "redirect_url_presence" };
    case "use_stripe_sdk": return { actionEvidence: row.nextAction.sdkPayload, reason: "sdk_payload_presence" };
    case "none": return { actionEvidence: "absent", reason: "no_next_action" };
    case "other": return { actionEvidence: "unknown", reason: "unmodeled_action_type" };
    case "unknown": return { actionEvidence: "unknown", reason: "unknown_action_type" };
  }
}

function unknownMetadata(row: Observation): boolean {
  return row.status === "unknown" || row.nextAction.kind === "unknown"
    || (row.nextAction.kind === "redirect_to_url"
      && (row.nextAction.redirectUrl === "unknown" || row.nextAction.returnUrl === "unknown"))
    || (row.nextAction.kind === "use_stripe_sdk" && row.nextAction.sdkPayload === "unknown")
    || row.paymentMethod.kind === "unknown"
    || (row.paymentMethod.kind === "card" && row.paymentMethod.threeDsSupported === null);
}

function derive(s: Input) {
  const rows = s.rows.map(r => ({ ...r, ...classify(r) })).sort((a, b) => compare(a.alias, b.alias));
  const presentActionMaterial = rows.filter(r => r.actionEvidence === "present").length;
  const absentActionMaterial = rows.filter(r => r.actionEvidence === "absent").length;
  const notApplicable = rows.filter(r => r.actionEvidence === "not_applicable").length;
  const comparableActionMaterial = presentActionMaterial + absentActionMaterial;
  const eligibleOrUnknown = rows.length - notApplicable;
  const counts = {
    selectedIntents: rows.length,
    requiresAction: rows.filter(r => r.status === "requires_action").length,
    otherStatus: rows.filter(r => r.status === "other").length,
    unknownStatus: rows.filter(r => r.status === "unknown").length,
    presentActionMaterial,
    absentActionMaterial,
    unknownActionMaterial: rows.filter(r => r.actionEvidence === "unknown").length,
    notApplicable,
    comparableActionMaterial,
    eligibleOrUnknown,
    cardSupported: rows.filter(r => r.paymentMethod.kind === "card" && r.paymentMethod.threeDsSupported === true).length,
    cardUnsupported: rows.filter(r => r.paymentMethod.kind === "card" && r.paymentMethod.threeDsSupported === false).length,
    cardSupportUnknown: rows.filter(r => r.paymentMethod.kind === "card" && r.paymentMethod.threeDsSupported === null).length,
    nonCardMethods: rows.filter(r => r.paymentMethod.kind === "non_card").length,
    noPaymentMethod: rows.filter(r => r.paymentMethod.kind === "none").length,
    unknownPaymentMethod: rows.filter(r => r.paymentMethod.kind === "unknown").length,
  };
  const partial = s.selectionState !== "complete" || counts.unknownActionMaterial > 0 || s.rows.some(unknownMetadata);
  return {
    ...s, rows, counts,
    coverage: {
      state: partial ? "partial" as const : "complete" as const,
      actionResolutionFraction: eligibleOrUnknown > 0 ? comparableActionMaterial / eligibleOrUnknown : null,
    },
    missingActionMaterialSharePercent: comparableActionMaterial > 0 ? pct(absentActionMaterial, comparableActionMaterial) : null,
  };
}

export const PaymentActionEvidenceFindings = z.strictObject({
  ...context,
  rows: z.array(observation.extend({ actionEvidence, reason })).max(16),
  counts: z.strictObject({
    selectedIntents: count, requiresAction: count, otherStatus: count, unknownStatus: count,
    presentActionMaterial: count, absentActionMaterial: count, unknownActionMaterial: count,
    notApplicable: count, comparableActionMaterial: count, eligibleOrUnknown: count,
    cardSupported: count, cardUnsupported: count, cardSupportUnknown: count,
    nonCardMethods: count, noPaymentMethod: count, unknownPaymentMethod: count,
  }),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    actionResolutionFraction: z.number().min(0).max(1).nullable(),
  }),
  missingActionMaterialSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { counts: _counts, coverage: _coverage, missingActionMaterialSharePercent: _share, rows, ...base } = f;
  const parsed = PaymentActionEvidenceInput.safeParse({
    ...base,
    rows: rows.map(({ actionEvidence: _evidence, reason: _reason, ...row }) => row),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["rows", "counts", "coverage", "missingActionMaterialSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence does not match retained observations" });
    }
  }
});
type Findings = z.infer<typeof PaymentActionEvidenceFindings>;

export function assessPaymentActionEvidence(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = PaymentActionEvidenceInput.parse(raw);
  const findings = PaymentActionEvidenceFindings.parse(derive(s));
  if (findings.missingActionMaterialSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = findings.coverage.actionResolutionFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied normalized payment action observations" },
    decision: {
      verdict: partial ? "partial_payment_action_evidence"
        : findings.counts.absentActionMaterial > 0 ? "observed_action_evidence_gaps" : "observed_action_evidence_present",
      headline: findings.counts.absentActionMaterial + " / " + findings.counts.comparableActionMaterial
        + " comparable required-action observations record absent primary action material.",
      score: findings.missingActionMaterialSharePercent,
      score_semantics: "Absent / (present + absent) primary action material among comparable supplied requires_action rows (%). Field-presence observations only, not authentication failure, payment outcome, integration correctness or risk.",
      confidence: coverage,
      counts: findings.counts,
      rationale: [
        "Only redirect URL presence, SDK payload presence or explicitly absent next_action determines the primary-material comparison. Unmodeled action types and unknown eligibility remain unresolved.",
        "Confidence is comparable rows / (selected rows minus known other-status rows). Unrelated status rows do not increase resolution coverage.",
        "Return URL presence and card 3DS capability remain independent metadata. Neither their presence nor a supported flag establishes a usable action, a 3DS challenge, authentication success or authorization to execute anything.",
      ],
    },
    sources: [{ source: s.basis, status: partial ? "degraded" : "ok", records: s.rows.length }],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete selection, unresolved action evidence or unknown metadata remains visible.",
      impact: "The share describes only comparable supplied observations. No conclusion is made about omitted intents, unknown fields or execution outcomes.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Observed action-field absence only; no affected customers, financial loss, fraud, payment failure, authentication result or causal diagnosis is established.",
    skillPath: "packages/stripe/src/tools/tl_payment_3ds_diagnosis/MIGRATION.md",
    rules: [
      "Supply up to 16 unique normalized intent observations. Complete is caller-declared for this selection, not verified account or customer coverage; unavailable selections must contain no rows.",
      "The local presence contract records only whether a field was observed. It does not validate URLs, SDK payload contents or provider requirements. Return URL absence is retained independently and does not determine this score.",
      "No real intent/customer/payment-method IDs, URLs, raw payloads, card data, client secrets, provider calls, test card guidance or execution instructions. Alias syntax alone cannot establish anonymization or provenance.",
    ],
    findings,
  }, now);
}
