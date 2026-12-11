// Pure analysis of caller-normalized Issuing references. No provider client,
// financial values, raw dispute evidence, card data or execution guidance.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, pct, compare, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "stripe_issuing_evidence_chain_snapshot";
const reference = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("none") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const dispute = z.strictObject({
  alias: observationId, transaction: reference, createdAt: epochSeconds.nullable(),
});
const transactionFound = z.strictObject({
  requestedAlias: observationId, result: z.literal("found"), returnedAlias: observationId,
  authorization: reference, createdAt: epochSeconds.nullable(),
});
const authorizationFound = z.strictObject({
  requestedAlias: observationId, result: z.literal("found"), returnedAlias: observationId,
  createdAt: epochSeconds.nullable(), approved: z.boolean().nullable(),
});
const confirmedAbsent = z.strictObject({ requestedAlias: observationId, result: z.literal("confirmed_absent") });
const unknownLookup = z.strictObject({ requestedAlias: observationId, result: z.literal("unknown") });
const transaction = z.discriminatedUnion("result", [transactionFound, confirmedAbsent, unknownLookup]);
const authorization = z.discriminatedUnion("result", [authorizationFound, confirmedAbsent, unknownLookup]);
const context = {
  scopeAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_issuing_evidence_chain"),
  disputesState: sourceState,
  transactionsState: sourceState,
  authorizationsState: sourceState,
};

export const IssuingEvidenceChainInput = z.strictObject({
  ...context,
  disputes: z.array(dispute).max(8),
  transactions: z.array(transaction).max(8),
  authorizations: z.array(authorization).max(8),
}).superRefine((s, ctx) => {
  const collections = [
    { key: "disputes", state: s.disputesState, identities: s.disputes.map(r => r.alias) },
    { key: "transactions", state: s.transactionsState, identities: s.transactions.map(r => r.requestedAlias) },
    { key: "authorizations", state: s.authorizationsState, identities: s.authorizations.map(r => r.requestedAlias) },
  ];
  for (const collection of collections) {
    if (new Set(collection.identities).size !== collection.identities.length) {
      ctx.addIssue({ code: "custom", path: [collection.key], message: "Duplicate identity within this namespace" });
    }
    if (collection.state === "unavailable" && collection.identities.length > 0) {
      ctx.addIssue({ code: "custom", path: [collection.key], message: "Unavailable collection cannot carry observations" });
    }
  }
});
type Input = z.infer<typeof IssuingEvidenceChainInput>;
type Reference = z.infer<typeof reference>;
type Transaction = z.infer<typeof transaction>;
type Authorization = z.infer<typeof authorization>;
const classification = z.enum(["supported", "gap_or_mismatch", "unknown"]);
const link = z.strictObject({
  state: classification,
  reason: z.enum([
    "matched", "reference_none", "reference_unknown", "lookup_missing", "lookup_unknown",
    "confirmed_absent", "identity_mismatch", "transaction_not_matched",
  ]),
  requestedAlias: observationId.nullable(),
});
type Link = z.infer<typeof link>;
const count = z.number().int().min(0).max(8);
const delta = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const aliases = z.array(observationId).max(8);
const transactionDerived = { createdOffsetSeconds: delta, requestedByDisputes: aliases };
const authorizationDerived = {
  createdOffsetSeconds: delta, referencedByTransactions: aliases, requestedByDisputes: aliases,
};

function linkFor(ref: Reference, lookup: Transaction | Authorization | undefined): Link {
  if (ref.state === "none") return { state: "gap_or_mismatch", reason: "reference_none", requestedAlias: null };
  if (ref.state === "unknown") return { state: "unknown", reason: "reference_unknown", requestedAlias: null };
  const requestedAlias = ref.alias;
  if (!lookup) return { state: "unknown", reason: "lookup_missing", requestedAlias };
  if (lookup.result === "unknown") return { state: "unknown", reason: "lookup_unknown", requestedAlias };
  if (lookup.result === "confirmed_absent") return { state: "gap_or_mismatch", reason: "confirmed_absent", requestedAlias };
  return lookup.returnedAlias === requestedAlias
    ? { state: "supported", reason: "matched", requestedAlias }
    : { state: "gap_or_mismatch", reason: "identity_mismatch", requestedAlias };
}

const difference = (left: number | null | undefined, right: number | null | undefined) =>
  left == null || right == null ? null : left - right;
const transactionUnknown = (r: Transaction) => r.result === "unknown"
  || (r.result === "found" && (r.createdAt === null || r.authorization.state === "unknown"));
const authorizationUnknown = (r: Authorization) => r.result === "unknown"
  || (r.result === "found" && (r.createdAt === null || r.approved === null));

function derive(s: Input) {
  const transactionMap = new Map(s.transactions.map(r => [r.requestedAlias, r]));
  const authorizationMap = new Map(s.authorizations.map(r => [r.requestedAlias, r]));
  const disputes = s.disputes.map(row => {
    const tx = row.transaction.state === "known" ? transactionMap.get(row.transaction.alias) : undefined;
    const transactionLink = linkFor(row.transaction, tx);
    // Only an identity-matched transaction may supply the second reference.
    const matchedTransaction = transactionLink.state === "supported" && tx?.result === "found" ? tx : undefined;
    const auth = matchedTransaction?.authorization.state === "known"
      ? authorizationMap.get(matchedTransaction.authorization.alias) : undefined;
    const authorizationLink: Link = matchedTransaction
      ? linkFor(matchedTransaction.authorization, auth)
      : { state: "unknown", reason: "transaction_not_matched", requestedAlias: null };
    const matchedAuthorization = authorizationLink.state === "supported" && auth?.result === "found" ? auth : undefined;
    const chain: z.infer<typeof classification> = transactionLink.state === "gap_or_mismatch" || authorizationLink.state === "gap_or_mismatch"
      ? "gap_or_mismatch"
      : transactionLink.state === "supported" && authorizationLink.state === "supported" ? "supported" : "unknown";
    return {
      ...row,
      createdOffsetSeconds: difference(row.createdAt, s.capturedAt),
      transactionLink, authorizationLink, classification: chain,
      disputeMinusTransactionSeconds: difference(row.createdAt, matchedTransaction?.createdAt),
      transactionMinusAuthorizationSeconds: difference(matchedTransaction?.createdAt, matchedAuthorization?.createdAt),
    };
  }).sort((a, b) => compare(a.alias, b.alias));
  const transactions = s.transactions.map(row => ({
    ...row,
    createdOffsetSeconds: row.result === "found" ? difference(row.createdAt, s.capturedAt) : null,
    requestedByDisputes: disputes.filter(d => d.transactionLink.requestedAlias === row.requestedAlias).map(d => d.alias),
  })).sort((a, b) => compare(a.requestedAlias, b.requestedAlias));
  const authorizations = s.authorizations.map(row => ({
    ...row,
    createdOffsetSeconds: row.result === "found" ? difference(row.createdAt, s.capturedAt) : null,
    // Raw transaction references remain visible even when their record was not traversed.
    referencedByTransactions: s.transactions.filter(t => t.result === "found"
      && t.authorization.state === "known" && t.authorization.alias === row.requestedAlias)
      .map(t => t.requestedAlias).sort(compare),
    requestedByDisputes: disputes.filter(d => d.authorizationLink.requestedAlias === row.requestedAlias).map(d => d.alias),
  })).sort((a, b) => compare(a.requestedAlias, b.requestedAlias));
  const supportedChains = disputes.filter(d => d.classification === "supported").length;
  const gapOrMismatchChains = disputes.filter(d => d.classification === "gap_or_mismatch").length;
  const determinableChains = supportedChains + gapOrMismatchChains;
  const counts = {
    selectedDisputes: disputes.length,
    transactionLookups: transactions.length,
    authorizationLookups: authorizations.length,
    supportedChains,
    gapOrMismatchChains,
    unknownChains: disputes.length - determinableChains,
    determinableChains,
    supportedTransactionLinks: disputes.filter(d => d.transactionLink.state === "supported").length,
    gapOrMismatchTransactionLinks: disputes.filter(d => d.transactionLink.state === "gap_or_mismatch").length,
    unknownTransactionLinks: disputes.filter(d => d.transactionLink.state === "unknown").length,
    supportedAuthorizationLinks: disputes.filter(d => d.authorizationLink.state === "supported").length,
    gapOrMismatchAuthorizationLinks: disputes.filter(d => d.authorizationLink.state === "gap_or_mismatch").length,
    unknownAuthorizationLinks: disputes.filter(d => d.authorizationLink.state === "unknown").length,
    unusedTransactionLookups: transactions.filter(t => t.requestedByDisputes.length === 0).length,
    unusedAuthorizationLookups: authorizations.filter(a => a.requestedByDisputes.length === 0).length,
  };
  const partial = s.disputesState !== "complete" || s.transactionsState !== "complete" || s.authorizationsState !== "complete"
    || counts.unknownTransactionLinks > 0 || counts.unknownAuthorizationLinks > 0
    || s.disputes.some(d => d.createdAt === null || d.transaction.state === "unknown")
    || s.transactions.some(transactionUnknown) || s.authorizations.some(authorizationUnknown);
  return {
    ...s, disputes, transactions, authorizations, counts,
    coverage: {
      state: partial ? "partial" as const : "complete" as const,
      chainResolutionFraction: disputes.length > 0 ? determinableChains / disputes.length : null,
    },
    gapOrMismatchSharePercent: determinableChains > 0 ? pct(gapOrMismatchChains, determinableChains) : null,
  };
}

export const IssuingEvidenceChainFindings = z.strictObject({
  ...context,
  disputes: z.array(dispute.extend({
    createdOffsetSeconds: delta, transactionLink: link, authorizationLink: link, classification,
    disputeMinusTransactionSeconds: delta, transactionMinusAuthorizationSeconds: delta,
  })).max(8),
  transactions: z.array(z.discriminatedUnion("result", [
    transactionFound.extend(transactionDerived), confirmedAbsent.extend(transactionDerived), unknownLookup.extend(transactionDerived),
  ])).max(8),
  authorizations: z.array(z.discriminatedUnion("result", [
    authorizationFound.extend(authorizationDerived), confirmedAbsent.extend(authorizationDerived), unknownLookup.extend(authorizationDerived),
  ])).max(8),
  counts: z.strictObject({
    selectedDisputes: count, transactionLookups: count, authorizationLookups: count,
    supportedChains: count, gapOrMismatchChains: count, unknownChains: count, determinableChains: count,
    supportedTransactionLinks: count, gapOrMismatchTransactionLinks: count, unknownTransactionLinks: count,
    supportedAuthorizationLinks: count, gapOrMismatchAuthorizationLinks: count, unknownAuthorizationLinks: count,
    unusedTransactionLookups: count, unusedAuthorizationLookups: count,
  }),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]), chainResolutionFraction: z.number().min(0).max(1).nullable(),
  }),
  gapOrMismatchSharePercent: z.number().min(0).max(100).nullable(),
}).superRefine((f, ctx) => {
  const { disputes, transactions, authorizations, counts: _counts, coverage: _coverage, gapOrMismatchSharePercent: _share, ...base } = f;
  const parsed = IssuingEvidenceChainInput.safeParse({
    ...base,
    disputes: disputes.map(({ createdOffsetSeconds: _offset, transactionLink: _tx, authorizationLink: _auth,
      classification: _classification, disputeMinusTransactionSeconds: _dt, transactionMinusAuthorizationSeconds: _ta, ...row }) => row),
    transactions: transactions.map(({ createdOffsetSeconds: _offset, requestedByDisputes: _requests, ...row }) => row),
    authorizations: authorizations.map(({ createdOffsetSeconds: _offset, referencedByTransactions: _refs,
      requestedByDisputes: _requests, ...row }) => row),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["disputes", "transactions", "authorizations", "counts", "coverage", "gapOrMismatchSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) {
      ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence does not match retained observations" });
    }
  }
});
type Findings = z.infer<typeof IssuingEvidenceChainFindings>;

export function assessIssuingEvidenceChain(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = IssuingEvidenceChainInput.parse(raw);
  const findings = IssuingEvidenceChainFindings.parse(derive(s));
  if (findings.gapOrMismatchSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const confidence = findings.coverage.chainResolutionFraction!;
  const partial = findings.coverage.state === "partial";
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, captured_at: s.capturedAt, source: "supplied normalized Issuing references" },
    decision: {
      verdict: partial ? "partial_issuing_chain_evidence"
        : findings.counts.gapOrMismatchChains > 0 ? "observed_chain_gaps" : "observed_chain_links_supported",
      headline: findings.counts.gapOrMismatchChains + " / " + findings.counts.determinableChains
        + " determinable selected dispute chains contain an explicit reference gap or identity mismatch.",
      score: findings.gapOrMismatchSharePercent,
      score_semantics: "Gap-or-mismatch chains / (supported + gap-or-mismatch chains) (%). Supplied reference evidence only; not financial loss, fraud, authorization outcome, settlement or legal success.",
      confidence,
      counts: findings.counts,
      rationale: [
        "Each selected dispute contributes once. An explicit gap determines its chain even if the other link is unknown; confidence is determinable chains / selected disputes.",
        "Only requested/returned identity equality permits traversal. A mismatched transaction's authorization reference is retained but cannot supply the selected dispute's second link. Missing lookups remain unknown even in complete collections.",
        "Created timestamps, signed offsets and approved observations are independent metadata. Unknown metadata, including unused rows, degrades evidence quality without changing the chain denominator.",
      ],
    },
    sources: [
      { source: "supplied_disputes", status: s.disputesState !== "complete" || s.disputes.some(d => d.createdAt === null || d.transaction.state === "unknown") ? "degraded" : "ok", records: s.disputes.length },
      { source: "supplied_transaction_lookups", status: s.transactionsState !== "complete" || s.transactions.some(transactionUnknown) ? "degraded" : "ok", records: s.transactions.length },
      { source: "supplied_authorization_lookups", status: s.authorizationsState !== "complete" || s.authorizations.some(authorizationUnknown) ? "degraded" : "ok", records: s.authorizations.length },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data",
      reason: "Incomplete collections, unknown links or unknown metadata remain visible, including unused observations.",
      impact: "The ratio covers only determinable selected chains; no claim is made about omitted objects, unknown links or operational outcomes.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Reference evidence only; no affected cardholders, financial impact, transaction settlement, fraud, dispute quality or legal outcome is established.",
    skillPath: "packages/stripe/src/tools/tl_transaction_dispute_evidence_chain/MIGRATION.md",
    rules: [
      "Supply at most 8 selected disputes, 8 transaction lookups and 8 authorization lookups. Complete is caller-declared collection state, not proof that every referenced object was queried; unavailable collections are empty.",
      "Aliases have independent namespaces. Reverse references include untraversed transaction records; unused lookup means no selected dispute requested that lookup. All supplied rows are retained.",
      "The local normalized contract does not assert live Stripe API nullability or verify provenance. No raw IDs, card/customer/merchant data, amounts, credentials, dispute text, provider calls or execution instructions are accepted as dedicated fields.",
    ],
    findings,
  }, now);
}
