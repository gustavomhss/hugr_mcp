import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, IssuingEvidenceChainInput, IssuingEvidenceChainFindings, assessIssuingEvidenceChain } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const known = (alias: string) => ({ state: "known", alias });
const context = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_issuing_evidence_chain",
  disputesState: "complete", transactionsState: "complete", authorizationsState: "complete",
});
const single = () => ({
  ...context(),
  disputes: [{ alias: "dispute", transaction: known("transaction"), createdAt: 980 }],
  transactions: [{ requestedAlias: "transaction", result: "found", returnedAlias: "transaction", authorization: known("authorization"), createdAt: 950 }],
  authorizations: [{ requestedAlias: "authorization", result: "found", returnedAlias: "authorization", createdAt: 900, approved: false }],
});
const mixed = () => ({
  ...context(), disputesState: "partial",
  disputes: [
    { alias: "c", transaction: known("missing_tx"), createdAt: null },
    { alias: "b", transaction: known("tx_b"), createdAt: 1005 },
    { alias: "a", transaction: known("tx_a"), createdAt: 980 },
  ],
  transactions: [
    { requestedAlias: "tx_unused", result: "found", returnedAlias: "tx_unused", authorization: known("auth_unused"), createdAt: 1050 },
    { requestedAlias: "tx_b", result: "found", returnedAlias: "tx_b", authorization: { state: "none" }, createdAt: 1010 },
    { requestedAlias: "tx_a", result: "found", returnedAlias: "tx_a", authorization: known("auth_a"), createdAt: 950 },
  ],
  authorizations: [
    { requestedAlias: "auth_unused", result: "found", returnedAlias: "auth_unused", createdAt: 1100, approved: null },
    { requestedAlias: "auth_a", result: "found", returnedAlias: "auth_a", createdAt: 900, approved: false },
  ],
});
// Hand-calculated oracle. These expected rows, witnesses, deltas and counts
// are literal observations/arithmetics, never obtained from the analyzer.
const expectedMixed = () => ({
  ...context(), disputesState: "partial",
  disputes: [
    { alias: "a", transaction: known("tx_a"), createdAt: 980, createdOffsetSeconds: -20,
      transactionLink: { state: "supported", reason: "matched", requestedAlias: "tx_a" },
      authorizationLink: { state: "supported", reason: "matched", requestedAlias: "auth_a" },
      classification: "supported", disputeMinusTransactionSeconds: 30, transactionMinusAuthorizationSeconds: 50 },
    { alias: "b", transaction: known("tx_b"), createdAt: 1005, createdOffsetSeconds: 5,
      transactionLink: { state: "supported", reason: "matched", requestedAlias: "tx_b" },
      authorizationLink: { state: "gap_or_mismatch", reason: "reference_none", requestedAlias: null },
      classification: "gap_or_mismatch", disputeMinusTransactionSeconds: -5, transactionMinusAuthorizationSeconds: null },
    { alias: "c", transaction: known("missing_tx"), createdAt: null, createdOffsetSeconds: null,
      transactionLink: { state: "unknown", reason: "lookup_missing", requestedAlias: "missing_tx" },
      authorizationLink: { state: "unknown", reason: "transaction_not_matched", requestedAlias: null },
      classification: "unknown", disputeMinusTransactionSeconds: null, transactionMinusAuthorizationSeconds: null },
  ],
  transactions: [
    { requestedAlias: "tx_a", result: "found", returnedAlias: "tx_a", authorization: known("auth_a"), createdAt: 950, createdOffsetSeconds: -50, requestedByDisputes: ["a"] },
    { requestedAlias: "tx_b", result: "found", returnedAlias: "tx_b", authorization: { state: "none" }, createdAt: 1010, createdOffsetSeconds: 10, requestedByDisputes: ["b"] },
    { requestedAlias: "tx_unused", result: "found", returnedAlias: "tx_unused", authorization: known("auth_unused"), createdAt: 1050, createdOffsetSeconds: 50, requestedByDisputes: [] },
  ],
  authorizations: [
    { requestedAlias: "auth_a", result: "found", returnedAlias: "auth_a", createdAt: 900, approved: false, createdOffsetSeconds: -100, referencedByTransactions: ["tx_a"], requestedByDisputes: ["a"] },
    { requestedAlias: "auth_unused", result: "found", returnedAlias: "auth_unused", createdAt: 1100, approved: null, createdOffsetSeconds: 100, referencedByTransactions: ["tx_unused"], requestedByDisputes: [] },
  ],
  counts: {
    selectedDisputes: 3, transactionLookups: 3, authorizationLookups: 2,
    supportedChains: 1, gapOrMismatchChains: 1, unknownChains: 1, determinableChains: 2,
    supportedTransactionLinks: 2, gapOrMismatchTransactionLinks: 0, unknownTransactionLinks: 1,
    supportedAuthorizationLinks: 1, gapOrMismatchAuthorizationLinks: 1, unknownAuthorizationLinks: 1,
    unusedTransactionLookups: 1, unusedAuthorizationLookups: 1,
  },
  coverage: { state: "partial", chainResolutionFraction: 2 / 3 },
  gapOrMismatchSharePercent: 50,
});
function scored(raw: unknown = single()) {
  const result = assessIssuingEvidenceChain(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored reference evidence");
  const prepared = prepareQualifiedEnvelope(TOOL, result.envelope, IssuingEvidenceChainFindings);
  if (!prepared.ok) throw Error(prepared.reason);
  expect(prepared.envelope).toEqual(result.envelope);
  return result.envelope;
}
function findings(raw: unknown) {
  const result = assessIssuingEvidenceChain(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("matches a complete literal mixed-evidence oracle with signed and unknown metadata", () => {
    const e = scored(mixed());
    expect(e.findings).toEqual(expectedMixed());
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, counts: expectedMixed().counts, verdict: "partial_issuing_chain_evidence" });
    expect(e.join.sources).toEqual([
      { source: "supplied_disputes", status: "degraded", records: 3 },
      { source: "supplied_transaction_lookups", status: "ok", records: 3 },
      { source: "supplied_authorization_lookups", status: "degraded", records: 2 },
    ]);
    expect(e.degraded).toHaveLength(1);
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("supports a chain using identity matches independently of an approved=false observation", () => {
    const e = scored();
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "observed_chain_links_supported" });
    expect(e.findings.disputes[0]).toMatchObject({ classification: "supported", disputeMinusTransactionSeconds: 30, transactionMinusAuthorizationSeconds: 50 });
    expect(e.findings.authorizations[0]).toMatchObject({ approved: false, requestedByDisputes: ["dispute"], referencedByTransactions: ["transaction"] });
    expect(e.findings.coverage.state).toBe("complete");
    expect(e.degraded).toEqual([]);
  });

  it("counts shared transactions and authorizations once per selected dispute and preserves every reverse witness", () => {
    const input = single();
    input.disputes = ["z", "a", "c"].map(alias => ({ ...input.disputes[0]!, alias }));
    const e = scored(input);
    expect(e.findings.counts).toMatchObject({ selectedDisputes: 3, determinableChains: 3, supportedChains: 3, transactionLookups: 1, authorizationLookups: 1 });
    expect(e.findings.transactions[0]?.requestedByDisputes).toEqual(["a", "c", "z"]);
    expect(e.findings.authorizations[0]).toMatchObject({ requestedByDisputes: ["a", "c", "z"], referencedByTransactions: ["transaction"] });
  });

  it("does not traverse the authorization of a mismatched returned transaction, while retaining its raw reference", () => {
    const input = single();
    input.transactions[0]!.returnedAlias = "different_transaction";
    const e = scored(input);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "partial_issuing_chain_evidence" });
    expect(e.findings.disputes[0]).toMatchObject({
      transactionLink: { state: "gap_or_mismatch", reason: "identity_mismatch", requestedAlias: "transaction" },
      authorizationLink: { state: "unknown", reason: "transaction_not_matched", requestedAlias: null },
      classification: "gap_or_mismatch", disputeMinusTransactionSeconds: null, transactionMinusAuthorizationSeconds: null,
    });
    expect(e.findings.transactions[0]).toMatchObject({ returnedAlias: "different_transaction", authorization: known("authorization"), createdOffsetSeconds: -50, requestedByDisputes: ["dispute"] });
    expect(e.findings.authorizations[0]).toMatchObject({ approved: false, createdOffsetSeconds: -100, referencedByTransactions: ["transaction"], requestedByDisputes: [] });
    expect(e.findings.counts).toMatchObject({ unusedTransactionLookups: 0, unusedAuthorizationLookups: 1, unknownAuthorizationLinks: 1 });
  });

  it("never aliases a requested transaction to another lookup whose returned identity happens to match", () => {
    const input = single();
    input.transactions[0]!.requestedAlias = "other_request";
    const r = assessIssuingEvidenceChain(input, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: {
      disputes: [{ transactionLink: { reason: "lookup_missing" }, authorizationLink: { reason: "transaction_not_matched" }, classification: "unknown" }],
      counts: { unusedTransactionLookups: 1, unusedAuthorizationLookups: 1, determinableChains: 0 },
    } });
  });

  it("keeps an authorization identity mismatch explicit and excludes its timestamp from chain deltas", () => {
    const input = single();
    input.authorizations[0]!.returnedAlias = "different_authorization";
    const e = scored(input);
    expect(e.findings.disputes[0]).toMatchObject({
      transactionLink: { state: "supported" }, authorizationLink: { state: "gap_or_mismatch", reason: "identity_mismatch" },
      classification: "gap_or_mismatch", disputeMinusTransactionSeconds: 30, transactionMinusAuthorizationSeconds: null,
    });
    expect(e.findings.authorizations[0]).toMatchObject({ createdAt: 900, approved: false, requestedByDisputes: ["dispute"] });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_chain_gaps" });
  });

  it.each(["transactions", "authorizations"] as const)("distinguishes missing %s lookups from confirmed absence even for complete collections", collection => {
    const input = single();
    const missing = { ...input, [collection]: [] };
    expect(assessIssuingEvidenceChain(missing, now)).toMatchObject({ kind: "not_scored", findings: { counts: { determinableChains: 0, unknownChains: 1 }, coverage: { chainResolutionFraction: 0 } } });
    const requestedAlias = input[collection][0]!.requestedAlias;
    const absent = scored({ ...input, [collection]: [{ requestedAlias, result: "confirmed_absent" }] });
    const link = collection === "transactions" ? absent.findings.disputes[0]!.transactionLink : absent.findings.disputes[0]!.authorizationLink;
    expect(link).toEqual({ state: "gap_or_mismatch", reason: "confirmed_absent", requestedAlias });
    expect(absent.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(absent.findings[collection][0]).not.toHaveProperty("createdAt");
    expect(absent.findings[collection][0]).not.toHaveProperty("returnedAlias");
    expect(absent.findings[collection][0]?.createdOffsetSeconds).toBeNull();
  });

  it.each(["transactions", "authorizations"] as const)("keeps an explicitly unknown %s lookup distinct from a missing lookup", collection => {
    const input = single();
    const requestedAlias = input[collection][0]!.requestedAlias;
    const f = findings({ ...input, [collection]: [{ requestedAlias, result: "unknown" }] });
    const link = collection === "transactions" ? f.disputes[0]!.transactionLink : f.disputes[0]!.authorizationLink;
    expect(link).toEqual({ state: "unknown", reason: "lookup_unknown", requestedAlias });
    expect(f.counts.determinableChains).toBe(0);
    expect(f[collection][0]?.result).toBe("unknown");
  });

  it("separates absent and unknown reference states and does not guess from available lookup rows", () => {
    for (const state of ["none", "unknown"]) {
      const first = findings({ ...single(), disputes: [{ alias: "dispute", transaction: { state }, createdAt: 980 }] });
      expect(first.disputes[0]).toMatchObject({
        transactionLink: { state: state === "none" ? "gap_or_mismatch" : "unknown", reason: "reference_" + state, requestedAlias: null },
        authorizationLink: { state: "unknown", reason: "transaction_not_matched", requestedAlias: null },
      });
      expect(first.counts).toMatchObject({ unusedTransactionLookups: 1, unusedAuthorizationLookups: 1 });
      const second = findings({ ...single(), transactions: [{ ...single().transactions[0], authorization: { state } }] });
      expect(second.disputes[0]?.authorizationLink).toEqual({ state: state === "none" ? "gap_or_mismatch" : "unknown", reason: "reference_" + state, requestedAlias: null });
      expect(second.counts.unusedAuthorizationLookups).toBe(1);
    }
  });

  it("retains an explicit gap with an unresolved other link without shrinking the confidence numerator", () => {
    const e = scored({ ...single(), transactions: [{ requestedAlias: "transaction", result: "confirmed_absent" }], authorizationsState: "unavailable", authorizations: [] });
    expect(e.findings.disputes[0]).toMatchObject({ classification: "gap_or_mismatch", transactionLink: { reason: "confirmed_absent" }, authorizationLink: { state: "unknown" } });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("allows the same alias spelling in separate object namespaces without coercing identities", () => {
    const input = {
      ...context(), disputes: [{ alias: "same", transaction: known("same"), createdAt: 980 }],
      transactions: [{ requestedAlias: "same", result: "found", returnedAlias: "same", authorization: known("same"), createdAt: 950 }],
      authorizations: [{ requestedAlias: "same", result: "found", returnedAlias: "same", createdAt: 900, approved: true }],
    };
    expect(scored(input).findings.counts.supportedChains).toBe(1);
    const noAuthorization = findings({ ...input, authorizations: [] });
    expect(noAuthorization.disputes[0]?.authorizationLink.reason).toBe("lookup_missing");
    expect(noAuthorization.counts.determinableChains).toBe(0);
  });

  it("retains duplicate returned identities as separate requested lookups and does not merge their metadata", () => {
    const input = single();
    input.transactions.push({ ...input.transactions[0]!, requestedAlias: "unrelated", createdAt: 500 });
    const f = scored(input).findings;
    expect(f.transactions.map(t => [t.requestedAlias, t.createdOffsetSeconds, t.requestedByDisputes])).toEqual([
      ["transaction", -50, ["dispute"]], ["unrelated", -500, []],
    ]);
    expect(f.authorizations[0]?.referencedByTransactions).toEqual(["transaction", "unrelated"]);
  });

  it("keeps approval and every creation timestamp independent of link score and denominator", () => {
    for (const approved of [true, false, null]) {
      for (const createdAt of [900, null]) {
        const e = scored({ ...single(), authorizations: [{ ...single().authorizations[0], approved, createdAt }] });
        expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
        expect(e.findings.coverage.state).toBe(approved === null || createdAt === null ? "partial" : "complete");
        expect(e.findings.authorizations[0]).toMatchObject({ approved, createdAt });
      }
    }
    const noDisputeTime = scored({ ...single(), disputes: [{ ...single().disputes[0], createdAt: null }] });
    expect(noDisputeTime.findings.disputes[0]).toMatchObject({ createdOffsetSeconds: null, disputeMinusTransactionSeconds: null, transactionMinusAuthorizationSeconds: 50 });
    const noTransactionTime = scored({ ...single(), transactions: [{ ...single().transactions[0], createdAt: null }] });
    expect(noTransactionTime.findings.disputes[0]).toMatchObject({ disputeMinusTransactionSeconds: null, transactionMinusAuthorizationSeconds: null });
    expect(noDisputeTime.decision.confidence).toBe(1);
    expect(noTransactionTime.decision.confidence).toBe(1);
  });

  it("degrades for unknown metadata in unused records while preserving a fully resolved selected denominator", () => {
    const input = single();
    const e = scored({ ...input,
      transactions: [...input.transactions, { requestedAlias: "unused_tx", result: "found", returnedAlias: "unused_tx", authorization: { state: "unknown" }, createdAt: null }],
      authorizations: [...input.authorizations, { requestedAlias: "unused_auth", result: "found", returnedAlias: "unused_auth", createdAt: null, approved: null }],
    });
    expect(e.findings.counts).toMatchObject({ determinableChains: 1, unusedTransactionLookups: 1, unusedAuthorizationLookups: 1 });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_issuing_chain_evidence" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("preserves full unscored lookup evidence, future offsets and unused reverse references", () => {
    const input = { ...single(), disputes: [{ alias: "dispute", transaction: { state: "unknown" }, createdAt: 1100 }] };
    const expected = {
      ...context(),
      disputes: [{ alias: "dispute", transaction: { state: "unknown" }, createdAt: 1100, createdOffsetSeconds: 100,
        transactionLink: { state: "unknown", reason: "reference_unknown", requestedAlias: null },
        authorizationLink: { state: "unknown", reason: "transaction_not_matched", requestedAlias: null },
        classification: "unknown", disputeMinusTransactionSeconds: null, transactionMinusAuthorizationSeconds: null }],
      transactions: [{ ...single().transactions[0], createdOffsetSeconds: -50, requestedByDisputes: [] }],
      authorizations: [{ ...single().authorizations[0], createdOffsetSeconds: -100, referencedByTransactions: ["transaction"], requestedByDisputes: [] }],
      counts: { selectedDisputes: 1, transactionLookups: 1, authorizationLookups: 1,
        supportedChains: 0, gapOrMismatchChains: 0, unknownChains: 1, determinableChains: 0,
        supportedTransactionLinks: 0, gapOrMismatchTransactionLinks: 0, unknownTransactionLinks: 1,
        supportedAuthorizationLinks: 0, gapOrMismatchAuthorizationLinks: 0, unknownAuthorizationLinks: 1,
        unusedTransactionLookups: 1, unusedAuthorizationLookups: 1 },
      coverage: { state: "partial", chainResolutionFraction: 0 }, gapOrMismatchSharePercent: null,
    };
    expect(assessIssuingEvidenceChain(input, now)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: expected });
    expect(IssuingEvidenceChainFindings.parse(expected)).toEqual(expected);
  });

  it.each(["complete", "partial", "unavailable"])("keeps empty %s selections unscored and independent lookup records retained", disputesState => {
    const r = assessIssuingEvidenceChain({ ...single(), disputesState, disputes: [] }, now);
    expect(r).toMatchObject({ kind: "not_scored", findings: {
      disputesState, disputes: [], counts: { selectedDisputes: 0, determinableChains: 0, unusedTransactionLookups: 1, unusedAuthorizationLookups: 1 },
      coverage: { state: disputesState === "complete" ? "complete" : "partial", chainResolutionFraction: null }, gapOrMismatchSharePercent: null,
    } });
    expect(r).not.toHaveProperty("envelope");
  });

  it("keeps collection degradation independent even when every selected chain is resolved", () => {
    for (const stateField of ["disputesState", "transactionsState", "authorizationsState"]) {
      const e = scored({ ...single(), [stateField]: "partial" });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1, verdict: "partial_issuing_chain_evidence" });
      expect(e.findings.coverage.state).toBe("partial");
    }
  });

  it("preserves signed timestamp extremes and never applies chronology to reference classification", () => {
    const e = scored({ ...single(), capturedAt: 1,
      disputes: [{ ...single().disputes[0], createdAt: 4_102_444_800 }],
      transactions: [{ ...single().transactions[0], createdAt: 1 }],
      authorizations: [{ ...single().authorizations[0], createdAt: 4_102_444_800 }],
    });
    expect(e.findings.disputes[0]).toMatchObject({ createdOffsetSeconds: 4_102_444_799, disputeMinusTransactionSeconds: 4_102_444_799, transactionMinusAuthorizationSeconds: -4_102_444_799, classification: "supported" });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
  });

  it("rejects unavailable-with-rows, duplicate requests, excess cardinality and unknown basis/state", () => {
    for (const [collection, state] of [["disputes", "disputesState"], ["transactions", "transactionsState"], ["authorizations", "authorizationsState"]] as const) {
      const input = single();
      expect(IssuingEvidenceChainInput.safeParse({ ...input, [state]: "unavailable" }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, [state]: "failed" }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, [collection]: [input[collection][0], input[collection][0]] }).success).toBe(false);
      const rows = Array.from({ length: 9 }, (_, i) => ({ ...input[collection][0], [collection === "disputes" ? "alias" : "requestedAlias"]: "row_" + i }));
      expect(IssuingEvidenceChainInput.safeParse({ ...input, [collection]: rows }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, [collection]: undefined }).success).toBe(false);
    }
    expect(IssuingEvidenceChainInput.safeParse({ ...single(), basis: "live_stripe" }).success).toBe(false);
    expect(IssuingEvidenceChainInput.safeParse({ ...single(), authorizations: [{ ...single().authorizations[0], approved: "false" }] }).success).toBe(false);
    expect(IssuingEvidenceChainInput.safeParse({ ...single(), authorizations: [{ ...single().authorizations[0], approved: undefined }] }).success).toBe(false);
  });

  it("enforces discriminated references and prevents unobserved lookups from carrying identity or metadata", () => {
    for (const ref of [{ state: "known" }, { state: "none", alias: "x" }, { state: "unknown", alias: "x" }, { state: "absent" }, null]) {
      expect(IssuingEvidenceChainInput.safeParse({ ...single(), disputes: [{ ...single().disputes[0], transaction: ref }] }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...single(), transactions: [{ ...single().transactions[0], authorization: ref }] }).success).toBe(false);
    }
    for (const collection of ["transactions", "authorizations"] as const) {
      for (const result of ["confirmed_absent", "unknown"]) {
        for (const [field, value] of [["returnedAlias", "observed"], ["createdAt", null], ["authorization", { state: "unknown" }], ["approved", false]] as const) {
          expect(IssuingEvidenceChainInput.safeParse({ ...single(), [collection]: [{ requestedAlias: "request", result, [field]: value }] }).success).toBe(false);
        }
      }
      expect(IssuingEvidenceChainInput.safeParse({ ...single(), [collection]: [{ ...single()[collection][0], returnedAlias: undefined }] }).success).toBe(false);
    }
  });

  it("rejects raw fields and cross-variant data at every evidence boundary", () => {
    for (const field of ["card", "customer", "merchant_data", "amount", "currency", "evidence", "client_secret", "api_key", "url"]) {
      const input = single();
      expect(IssuingEvidenceChainInput.safeParse({ ...input, [field]: "raw" }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, disputes: [{ ...input.disputes[0], [field]: "raw" }] }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, disputes: [{ ...input.disputes[0], transaction: { ...known("transaction"), [field]: "raw" } }] }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, transactions: [{ ...input.transactions[0], [field]: "raw" }] }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, authorizations: [{ ...input.authorizations[0], [field]: "raw" }] }).success).toBe(false);
    }
    expect(IssuingEvidenceChainInput.safeParse({ ...single(), transactions: [{ ...single().transactions[0], approved: false }] }).success).toBe(false);
    expect(IssuingEvidenceChainInput.safeParse({ ...single(), authorizations: [{ ...single().authorizations[0], authorization: known("wrong") }] }).success).toBe(false);
  });

  it("rejects invalid aliases and epoch values at input boundaries", () => {
    for (const alias of ["", "x".repeat(49), "a.b", "a b", "a/b", "é", undefined]) {
      const input = single();
      expect(IssuingEvidenceChainInput.safeParse({ ...input, scopeAlias: alias }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, disputes: [{ ...input.disputes[0], alias }] }).success).toBe(false);
      expect(IssuingEvidenceChainInput.safeParse({ ...input, disputes: [{ ...input.disputes[0], transaction: { state: "known", alias } }] }).success).toBe(false);
      for (const collection of ["transactions", "authorizations"] as const) {
        for (const field of ["requestedAlias", "returnedAlias"]) {
          expect(IssuingEvidenceChainInput.safeParse({ ...input, [collection]: [{ ...input[collection][0], [field]: alias }] }).success).toBe(false);
        }
      }
    }
    for (const timestamp of [0, -1, 1.5, 4_102_444_801, "1000", Number.NaN, Infinity]) {
      expect(IssuingEvidenceChainInput.safeParse({ ...single(), capturedAt: timestamp }).success).toBe(false);
      for (const collection of ["disputes", "transactions", "authorizations"] as const) {
        expect(IssuingEvidenceChainInput.safeParse({ ...single(), [collection]: [{ ...single()[collection][0], createdAt: timestamp }] }).success).toBe(false);
      }
    }
  });

  it("reconstructs all derived findings and rejects forged links, metadata attribution, ratios and reverse witnesses", () => {
    const f = expectedMixed();
    const invalid = [
      { ...f, disputes: [{ ...f.disputes[0], classification: "gap_or_mismatch" }, ...f.disputes.slice(1)] },
      { ...f, disputes: [{ ...f.disputes[0], transactionLink: { ...f.disputes[0]!.transactionLink, reason: "identity_mismatch" } }, ...f.disputes.slice(1)] },
      { ...f, disputes: [{ ...f.disputes[0], authorizationLink: { ...f.disputes[0]!.authorizationLink, requestedAlias: "auth_unused" } }, ...f.disputes.slice(1)] },
      { ...f, disputes: [{ ...f.disputes[0], disputeMinusTransactionSeconds: -30 }, ...f.disputes.slice(1)] },
      { ...f, disputes: [{ ...f.disputes[0], createdOffsetSeconds: 20 }, ...f.disputes.slice(1)] },
      { ...f, transactions: [{ ...f.transactions[0], requestedByDisputes: ["b"] }, ...f.transactions.slice(1)] },
      { ...f, authorizations: [{ ...f.authorizations[0], referencedByTransactions: [] }, ...f.authorizations.slice(1)] },
      { ...f, authorizations: [{ ...f.authorizations[0], requestedByDisputes: ["a", "a"] }, ...f.authorizations.slice(1)] },
      { ...f, counts: { ...f.counts, determinableChains: 3 } },
      { ...f, counts: { ...f.counts, unusedAuthorizationLookups: 0 } },
      { ...f, coverage: { ...f.coverage, chainResolutionFraction: 1 } },
      { ...f, coverage: { ...f.coverage, state: "complete" } },
      { ...f, gapOrMismatchSharePercent: 100 },
      { ...f, disputesState: "unavailable" },
      { ...f, transactions: [...f.transactions].reverse() },
      { ...f, disputes: [...f.disputes].reverse() },
      { ...f, authorizations: [...f.authorizations].reverse() },
      { ...f, extra: true }, { ...f, counts: { ...f.counts, extra: 1 } },
      { ...f, disputes: [{ ...f.disputes[0], extra: true }, ...f.disputes.slice(1)] },
    ];
    for (const forged of invalid) expect(IssuingEvidenceChainFindings.safeParse(forged).success).toBe(false);
    const mismatch = findings({ ...single(), transactions: [{ ...single().transactions[0], returnedAlias: "wrong" }] });
    const forgedTraversal = { ...mismatch, disputes: [{ ...mismatch.disputes[0], authorizationLink: { state: "supported", reason: "matched", requestedAlias: "authorization" } }] };
    expect(IssuingEvidenceChainFindings.safeParse(forgedTraversal).success).toBe(false);
  });

  it("sorts deterministically without mutating source rows and keeps generation time outside findings", () => {
    const input = mixed();
    const before = JSON.stringify(input);
    const e = scored(input);
    const reordered = { ...input, disputes: [...input.disputes].reverse(), transactions: [...input.transactions].reverse(), authorizations: [...input.authorizations].reverse() };
    expect(scored(reordered)).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessIssuingEvidenceChain(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored evidence");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum-cardinality and dense-witness full canonical scored/unscored records below the byte cap", () => {
    const id = (prefix: string, i: number) => (prefix + String(i).padStart(2, "0")).padEnd(48, "x");
    const input = {
      ...context(), scopeAlias: "s".repeat(48), capturedAt: 1, transactionsState: "partial",
      disputes: Array.from({ length: 8 }, (_, i) => ({ alias: id("d", i), transaction: known(id("t", i)), createdAt: 4_102_444_800 })),
      transactions: Array.from({ length: 8 }, (_, i) => ({ requestedAlias: id("t", i), result: "found", returnedAlias: id("t", i), authorization: known(id("a", i)), createdAt: 1 })),
      authorizations: Array.from({ length: 8 }, (_, i) => ({ requestedAlias: id("a", i), result: "found", returnedAlias: id("a", i), createdAt: 4_102_444_800, approved: false })),
    };
    const sparse = scored(input);
    const dense = scored({ ...input,
      disputes: input.disputes.map(row => ({ ...row, transaction: known(id("t", 0)) })),
      transactions: input.transactions.map(row => ({ ...row, authorization: known(id("a", 0)) })),
      authorizations: input.authorizations.map(row => ({ ...row, returnedAlias: id("different", 0) })),
    });
    const unscoredInput = { ...input, transactions: input.transactions.map(row => ({ ...row, authorization: known(id("missing", 0)) })) };
    const unscored = assessIssuingEvidenceChain(unscoredInput, now);
    if (unscored.kind !== "not_scored") throw Error("Expected unscored retained evidence");
    const unscoredRecord = { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings };
    const inputBytes = Buffer.byteLength(JSON.stringify(input));
    const sparseBytes = Buffer.byteLength(JSON.stringify(sparse));
    const denseBytes = Buffer.byteLength(JSON.stringify(dense));
    const unscoredBytes = Buffer.byteLength(JSON.stringify(unscoredRecord));
    process.stdout.write("HUGR_ISSUING_EVIDENCE_CHAIN_BOUND " + JSON.stringify({ tool: TOOL,
      disputes: 8, transactions: 8, authorizations: 8, aliasLength: 48,
      inputBytes, sparseBytes, denseBytes, unscoredBytes, providerCallBasis: "source_review_only",
    }) + "\n");
    for (const bytes of [sparseBytes, denseBytes, unscoredBytes]) expect(bytes).toBeLessThanOrEqual(20_000);
    for (const f of [sparse.findings, dense.findings, unscored.findings]) {
      expect(f.disputes).toHaveLength(8);
      expect(f.transactions).toHaveLength(8);
      expect(f.authorizations).toHaveLength(8);
      expect(IssuingEvidenceChainFindings.safeParse(f).success).toBe(true);
    }
    expect(dense.findings.transactions[0]?.requestedByDisputes).toHaveLength(8);
    expect(dense.findings.authorizations[0]?.referencedByTransactions).toHaveLength(8);
    expect(dense.findings.authorizations[0]?.requestedByDisputes).toHaveLength(8);
    expect(sparse.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(dense.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(unscored.findings.coverage.chainResolutionFraction).toBe(0);
    expect(unscored.findings.counts.unusedAuthorizationLookups).toBe(8);
  });
});
