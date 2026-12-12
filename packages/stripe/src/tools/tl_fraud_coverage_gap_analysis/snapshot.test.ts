import { describe, it, expect } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, WarningDisputeAssociationInput, WarningDisputeAssociationFindings, assessWarningDisputeAssociation,
} from "./snapshot.js";

type Input = z.infer<typeof WarningDisputeAssociationInput>;
type Findings = z.infer<typeof WarningDisputeAssociationFindings>;
const now = () => new Date("2026-01-01T00:00:00.000Z");
const input = (): Input => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_warning_dispute_charge_references",
  disputes: { state: "complete", records: [{
    alias: "d", chargeRef: { state: "known", alias: "charge" }, createdAt: 200, reasonAlias: "fraud", statusAlias: "open",
  }] },
  warnings: { state: "complete", records: [{
    alias: "w", chargeRef: { state: "known", alias: "charge" }, createdAt: 100, fraudTypeAlias: "notice", actionable: false,
  }] },
});
const findings = (s: Input): Findings => {
  const result = assessWarningDisputeAssociation(s, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
};
const scored = (s: Input) => {
  const result = assessWarningDisputeAssociation(s, now);
  if (result.kind !== "validated_candidate") throw new Error("Expected scored report");
  return result.envelope;
};
const withRef = (s: Input, kind: "disputes" | "warnings", ref: Input["disputes"]["records"][number]["chargeRef"]) => {
  s[kind].records[0]!.chargeRef = ref;
  return s;
};

describe("supplied warning and dispute charge associations", () => {
  it("retains full observations and exact forward, reverse and chronology witnesses", () => {
    const f = findings(input());
    expect(f).toEqual({
      scopeAlias: "sample", capturedAt: 1000, basis: "supplied_warning_dispute_charge_references",
      disputes: { state: "complete", records: [{
        alias: "d", chargeRef: { state: "known", alias: "charge" }, createdAt: 200, reasonAlias: "fraud", statusAlias: "open",
        createdOffsetSeconds: -800, matchingWarningIndexes: [0], nonmatchingWarningIndexes: [], unknownWarningIndexes: [],
        association: "observed_match", associationReason: "matched_charge_reference",
      }] },
      warnings: { state: "complete", records: [{
        alias: "w", chargeRef: { state: "known", alias: "charge" }, createdAt: 100, fraudTypeAlias: "notice", actionable: false,
        createdOffsetSeconds: -900, matchingDisputeIndexes: [0], nonmatchingDisputeIndexes: [], unknownDisputeIndexes: [],
      }] },
      associations: [{ disputeIndex: 0, warningIndex: 0, chronology: "before_dispute", warningMinusDisputeSeconds: -100 }],
      summary: { disputes: 1, warnings: 1, linkedDisputes: 1, unlinkedDisputes: 0, unknownDisputes: 0,
        notApplicableDisputes: 0, eligibleDisputes: 1, comparableDisputes: 1,
        matchedPairs: 1, nonmatchingPairs: 0, unknownPairs: 0,
        beforeDisputePairs: 1, sameTimePairs: 0, afterDisputePairs: 0, unknownChronologyPairs: 0 },
      noWarningAssociationSharePercent: 0, comparisonCoverage: 1, dataQuality: "complete",
    });
    const e = scored(input());
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.next_actions).toEqual([]);
    expect(e.impact.estimated_cost_usd).toBeNull();
  });

  it.each([
    [100, "before_dispute", -100], [200, "same_time", 0], [300, "after_dispute", 100], [null, "unknown", null],
  ] as const)("preserves independent chronology for warning timestamp %s", (at, order, delta) => {
    const s = input(); s.warnings.records[0]!.createdAt = at;
    const f = findings(s);
    expect(f.associations).toEqual([{ disputeIndex: 0, warningIndex: 0, chronology: order, warningMinusDisputeSeconds: delta }]);
    expect(f.disputes.records[0]!.association).toBe("observed_match");
    expect(f.noWarningAssociationSharePercent).toBe(0);
    expect(f.comparisonCoverage).toBe(1);
  });

  it("unknown dispute time keeps a known association without a chronology", () => {
    const s = input(); s.disputes.records[0]!.createdAt = null;
    const f = findings(s);
    expect(f.associations[0]).toMatchObject({ chronology: "unknown", warningMinusDisputeSeconds: null });
    expect(f.disputes.records[0]!.createdOffsetSeconds).toBeNull();
    expect(f.dataQuality).toBe("partial");
    expect(f.comparisonCoverage).toBe(1);
  });

  it("future observations retain signed offsets and chronology while quality degrades", () => {
    const s = input(); s.warnings.records[0]!.createdAt = 1100;
    const f = findings(s);
    expect(f.warnings.records[0]!.createdOffsetSeconds).toBe(100);
    expect(f.associations[0]).toMatchObject({ chronology: "after_dispute", warningMinusDisputeSeconds: 900 });
    expect(f.dataQuality).toBe("partial");
    expect(scored(s).decision).toMatchObject({ score: 0, confidence: 1 });
  });

  it("positive reference evidence survives incomplete sources and unrelated metadata", () => {
    const s = input(); s.disputes.state = "partial"; s.warnings.state = "partial";
    s.disputes.records[0]!.reasonAlias = null; s.warnings.records[0]!.fraudTypeAlias = null; s.warnings.records[0]!.actionable = null;
    const f = findings(s);
    expect(f.disputes.records[0]).toMatchObject({ association: "observed_match", reasonAlias: null });
    expect(f.warnings.records[0]).toMatchObject({ fraudTypeAlias: null, actionable: null });
    expect(scored(s).decision).toMatchObject({ score: 0, confidence: 1 });
    expect(f.dataQuality).toBe("partial");
  });

  it("different known charge references establish a bounded negative only for complete warnings", () => {
    const s = withRef(input(), "warnings", { state: "known", alias: "other" });
    expect(findings(s).disputes.records[0]).toMatchObject({ association: "no_match_in_complete_selection", associationReason: "complete_no_match" });
    expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1 });
    s.warnings.state = "partial";
    const r = assessWarningDisputeAssociation(s, now);
    expect(r.kind).toBe("not_scored");
    const f = findings(s);
    expect(f.disputes.records[0]).toMatchObject({ association: "unknown", associationReason: "warnings_incomplete", nonmatchingWarningIndexes: [0] });
    expect(f.warnings.records[0]!.nonmatchingDisputeIndexes).toEqual([0]);
  });

  it.each(["complete", "partial", "unavailable"] as const)("preserves known empty versus %s warning source", state => {
    const s = input(); s.warnings = { state, records: [] };
    const f = findings(s);
    expect(f.noWarningAssociationSharePercent).toBe(state === "complete" ? 100 : null);
    expect(f.disputes.records[0]!.associationReason).toBe(state === "complete" ? "complete_no_match" : state === "partial" ? "warnings_incomplete" : "warnings_unavailable");
    expect(f.summary.nonmatchingPairs).toBe(0);
  });

  it("unknown warning references block a negative even when source is complete", () => {
    const f = findings(withRef(input(), "warnings", { state: "unknown" }));
    expect(f.disputes.records[0]).toMatchObject({ association: "unknown", associationReason: "unresolved_warning_references", unknownWarningIndexes: [0] });
    expect(f.warnings.records[0]!.unknownDisputeIndexes).toEqual([0]);
    expect(f.noWarningAssociationSharePercent).toBeNull();
    expect(f.comparisonCoverage).toBe(0);
  });

  it("explicit none is a known false pair but an inapplicable dispute denominator", () => {
    const s = withRef(input(), "disputes", { state: "none" });
    s.warnings.records[0]!.chargeRef = { state: "unknown" };
    const f = findings(s);
    expect(f.disputes.records[0]).toMatchObject({ association: "not_applicable", associationReason: "no_charge_reference", nonmatchingWarningIndexes: [0] });
    expect(f.summary).toMatchObject({ notApplicableDisputes: 1, eligibleDisputes: 0, nonmatchingPairs: 1, unknownPairs: 0 });
    expect(f.noWarningAssociationSharePercent).toBeNull();
    expect(f.comparisonCoverage).toBeNull();
  });

  it("unknown dispute references remain unresolved against none and empty complete warning selections", () => {
    const s = withRef(input(), "disputes", { state: "unknown" });
    s.warnings.records[0]!.chargeRef = { state: "none" };
    let f = findings(s);
    expect(f.disputes.records[0]).toMatchObject({ association: "unknown", associationReason: "unknown_charge_reference", nonmatchingWarningIndexes: [0] });
    expect(f.comparisonCoverage).toBe(0);
    s.warnings.records = [];
    f = findings(s);
    expect(f.noWarningAssociationSharePercent).toBeNull();
    expect(f.disputes.records[0]!.associationReason).toBe("unknown_charge_reference");
  });

  it("known none warning is not an unknown reference and cannot create a match", () => {
    const s = withRef(input(), "warnings", { state: "none" });
    const f = findings(s);
    expect(f.dataQuality).toBe("complete");
    expect(f.summary).toMatchObject({ unlinkedDisputes: 1, nonmatchingPairs: 1, unknownPairs: 0 });
    expect(f.noWarningAssociationSharePercent).toBe(100);
  });

  it("matches dominate other unknown warning references", () => {
    const s = input(); s.warnings.records.push({ ...s.warnings.records[0]!, alias: "z", chargeRef: { state: "unknown" } });
    const f = findings(s);
    expect(f.disputes.records[0]).toMatchObject({ matchingWarningIndexes: [0], unknownWarningIndexes: [1], association: "observed_match" });
    expect(f.dataQuality).toBe("partial");
    expect(f.comparisonCoverage).toBe(1);
  });

  it("row aliases, labels and actionable flags never substitute for charge references", () => {
    const s = withRef(input(), "warnings", { state: "known", alias: "d" });
    s.warnings.records[0]!.alias = "charge"; s.warnings.records[0]!.fraudTypeAlias = "fraud"; s.warnings.records[0]!.actionable = true;
    expect(findings(s).summary).toMatchObject({ matchedPairs: 0, unlinkedDisputes: 1 });
  });

  it("canonicalizes ASCII order, retains all 64 pair witnesses and counts dispute rows only", () => {
    const s = dense(); s.disputes.records.reverse(); s.warnings.records.reverse();
    const f = findings(s);
    expect(f.summary).toMatchObject({ disputes: 8, warnings: 8, linkedDisputes: 8, comparableDisputes: 8, matchedPairs: 64, beforeDisputePairs: 64 });
    expect(f.associations).toHaveLength(64);
    expect(f.associations.map(a => [a.disputeIndex, a.warningIndex])).toEqual(Array.from({ length: 8 }, (_, d) => Array.from({ length: 8 }, (_, w) => [d, w])).flat());
    for (const row of f.disputes.records) expect(row.matchingWarningIndexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    for (const row of f.warnings.records) expect(row.matchingDisputeIndexes).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(scored(s).decision.score).toBe(0);
    const canonical = dense();
    expect(f).toEqual(findings(canonical));
  });

  it("excludes none references and preserves exact coverage independently from the row-based share", () => {
    const s = input();
    s.disputes.records = [
      { ...s.disputes.records[0]!, alias: "z", chargeRef: { state: "none" } },
      { ...s.disputes.records[0]!, alias: "d", chargeRef: { state: "unknown" } },
      { ...s.disputes.records[0]!, alias: "c", chargeRef: { state: "known", alias: "different" } },
      { ...s.disputes.records[0]!, alias: "b" }, { ...s.disputes.records[0]!, alias: "A" },
    ];
    const f = findings(s);
    expect(f.disputes.records.map(d => d.alias)).toEqual(["A", "b", "c", "d", "z"]);
    expect(f.summary).toMatchObject({ disputes: 5, linkedDisputes: 2, unlinkedDisputes: 1, unknownDisputes: 1, notApplicableDisputes: 1, eligibleDisputes: 4, comparableDisputes: 3 });
    expect(f.noWarningAssociationSharePercent).toBe(33.33);
    expect(f.comparisonCoverage).toBe(0.75);
  });

  it("complete empty and wholly unavailable remain distinct full unscored findings", () => {
    const s = input(); s.disputes.records = []; s.warnings.records = [];
    const r = assessWarningDisputeAssociation(s, now);
    expect(r).toMatchObject({ kind: "not_scored", reason: "insufficient_evidence", findings: { dataQuality: "complete", comparisonCoverage: null, noWarningAssociationSharePercent: null } });
    s.disputes.state = "unavailable"; s.warnings.state = "unavailable";
    expect(findings(s).dataQuality).toBe("unavailable");
    s.disputes.state = "partial";
    expect(findings(s).dataQuality).toBe("partial");
  });

  it("retains all known negative pairs in an unscored partial warning selection", () => {
    const s = dense(); s.warnings.state = "partial";
    for (const w of s.warnings.records) w.chargeRef = { state: "known", alias: "Z".repeat(48) };
    const r = assessWarningDisputeAssociation(s, now);
    expect(r.kind).toBe("not_scored");
    const f = findings(s);
    expect(f.disputes.records).toHaveLength(8); expect(f.warnings.records).toHaveLength(8);
    expect(f.summary).toMatchObject({ matchedPairs: 0, nonmatchingPairs: 64, unknownPairs: 0, unknownDisputes: 8 });
    expect(f.disputes.records.every(d => d.nonmatchingWarningIndexes.length === 8)).toBe(true);
    expect(f.warnings.records.every(w => w.nonmatchingDisputeIndexes.length === 8)).toBe(true);
    expect(f.noWarningAssociationSharePercent).toBeNull(); expect(f.comparisonCoverage).toBe(0);
  });

  it.each([
    ["extra outer field", (s: any) => { s.raw = "not-accepted"; }],
    ["extra row field", (s: any) => { s.disputes.records[0].payment_intent = "not-accepted"; }],
    ["missing nullable field", (s: any) => { delete s.warnings.records[0].actionable; }],
    ["known reference missing alias", (s: any) => { delete s.disputes.records[0].chargeRef.alias; }],
    ["unknown reference with alias", (s: any) => { s.disputes.records[0].chargeRef = { state: "unknown", alias: "x" }; }],
    ["none reference with alias", (s: any) => { s.disputes.records[0].chargeRef = { state: "none", alias: "x" }; }],
    ["unsupported basis", (s: any) => { s.basis = "fraud_effectiveness"; }],
    ["fractional time", (s: any) => { s.warnings.records[0].createdAt = 1.5; }],
    ["time below bound", (s: any) => { s.capturedAt = 0; }],
    ["time above bound", (s: any) => { s.capturedAt = 4_102_444_801; }],
    ["long alias", (s: any) => { s.scopeAlias = "x".repeat(49); }],
    ["unicode alias", (s: any) => { s.scopeAlias = "café"; }],
    ["coerced boolean", (s: any) => { s.warnings.records[0].actionable = 0; }],
    ["duplicate dispute alias", (s: any) => { s.disputes.records.push({ ...s.disputes.records[0] }); }],
    ["duplicate warning alias", (s: any) => { s.warnings.records.push({ ...s.warnings.records[0] }); }],
    ["unavailable disputes with row", (s: any) => { s.disputes.state = "unavailable"; }],
    ["unavailable warnings with row", (s: any) => { s.warnings.state = "unavailable"; }],
  ])("rejects %s", (_name, mutate) => {
    const s = input(); mutate(s); expect(WarningDisputeAssociationInput.safeParse(s).success).toBe(false);
    expect(() => assessWarningDisputeAssociation(s, now)).toThrow();
  });

  it.each(["disputes", "warnings"] as const)("rejects a ninth %s row without trimming", source => {
    const s = dense(); s[source].records.push({ ...s[source].records[0]!, alias: "ninth" } as never);
    expect(WarningDisputeAssociationInput.safeParse(s).success).toBe(false);
  });

  it.each([
    ["dropped forward match", (f: Findings) => { f.disputes.records[0]!.matchingWarningIndexes = []; }],
    ["dropped reverse match", (f: Findings) => { f.warnings.records[0]!.matchingDisputeIndexes = []; }],
    ["false aggregate", (f: Findings) => { f.disputes.records[0]!.association = "unknown"; }],
    ["false reason", (f: Findings) => { f.disputes.records[0]!.associationReason = "warnings_incomplete"; }],
    ["wrong capture offset", (f: Findings) => { f.warnings.records[0]!.createdOffsetSeconds = 0; }],
    ["dropped chronology", (f: Findings) => { f.associations = []; }],
    ["wrong chronology", (f: Findings) => { f.associations[0]!.chronology = "after_dispute"; }],
    ["wrong delta", (f: Findings) => { f.associations[0]!.warningMinusDisputeSeconds = 100; }],
    ["false row count", (f: Findings) => { f.summary.comparableDisputes = 2; }],
    ["false pair count", (f: Findings) => { f.summary.matchedPairs = 0; }],
    ["false chronology count", (f: Findings) => { f.summary.beforeDisputePairs = 0; }],
    ["false share", (f: Findings) => { f.noWarningAssociationSharePercent = 100; }],
    ["false coverage", (f: Findings) => { f.comparisonCoverage = 0; }],
    ["false quality", (f: Findings) => { f.dataQuality = "partial"; }],
    ["source inconsistency", (f: Findings) => { f.warnings.state = "unavailable"; }],
  ])("rejects malformed findings: %s", (_name, mutate) => {
    const f = findings(input()); mutate(f); expect(WarningDisputeAssociationFindings.safeParse(f).success).toBe(false);
  });

  it("rejects noncanonical row, index and association order", () => {
    const original = findings(dense());
    for (const mutate of [
      (f: Findings) => f.disputes.records.reverse(),
      (f: Findings) => f.warnings.records.reverse(),
      (f: Findings) => f.disputes.records[0]!.matchingWarningIndexes.reverse(),
      (f: Findings) => f.warnings.records[0]!.matchingDisputeIndexes.reverse(),
      (f: Findings) => f.associations.reverse(),
    ]) {
      const f = structuredClone(original); mutate(f);
      expect(WarningDisputeAssociationFindings.safeParse(f).success).toBe(false);
    }
  });

  it("keeps dense, sparse, mixed, degraded dense and complete unscored maximum-cardinality records within the canonical cap", () => {
    const denseInput = dense();
    const sparseInput = dense();
    for (const w of sparseInput.warnings.records) w.chargeRef = { state: "known", alias: "Z".repeat(48) };
    const mixedInput = dense();
    mixedInput.warnings.records.slice(4).forEach(w => { w.chargeRef = { state: "known", alias: "Z".repeat(48) }; });
    const degradedDenseInput = dense();
    degradedDenseInput.capturedAt = 2_000_000_000;
    degradedDenseInput.disputes.state = "partial"; degradedDenseInput.warnings.state = "partial";
    const sizes = [denseInput, sparseInput, mixedInput, degradedDenseInput].map(s => {
      const e = scored(s); const p = prepareQualifiedEnvelope(TOOL, e, WarningDisputeAssociationFindings);
      expect(p.ok).toBe(true); if (!p.ok) throw new Error("Canonical publication rejected");
      expect(e.findings.disputes.records).toHaveLength(8); expect(e.findings.warnings.records).toHaveLength(8);
      return Buffer.byteLength(p.json, "utf8");
    });
    const unscoredInput = structuredClone(sparseInput); unscoredInput.warnings.state = "partial";
    const r = assessWarningDisputeAssociation(unscoredInput, now); expect(r.kind).toBe("not_scored");
    const f = findings(unscoredInput);
    const unscoredBytes = Buffer.byteLength(JSON.stringify({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: f }), "utf8");
    expect(f.summary.nonmatchingPairs).toBe(64);
    for (const size of [...sizes, unscoredBytes]) expect(size).toBeLessThanOrEqual(20_000);
    console.info("HUGR_WARNING_DISPUTE_ASSOCIATION_BOUND " + JSON.stringify({
      tool: TOOL, disputes: 8, warnings: 8, pairs: 64, aliasLength: 48,
      inputBytes: Buffer.byteLength(JSON.stringify(denseInput), "utf8"),
      denseBytes: sizes[0], sparseBytes: sizes[1], mixedBytes: sizes[2], degradedDenseBytes: sizes[3], unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});

function dense(): Input {
  return {
    scopeAlias: "S".repeat(48), capturedAt: 4_102_444_800, basis: "supplied_warning_dispute_charge_references",
    disputes: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({
      alias: "d" + i + "_" + "D".repeat(45), chargeRef: { state: "known" as const, alias: "C".repeat(48) },
      createdAt: 4_102_444_800, reasonAlias: "R".repeat(48), statusAlias: "T".repeat(48),
    })) },
    warnings: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({
      alias: "w" + i + "_" + "W".repeat(45), chargeRef: { state: "known" as const, alias: "C".repeat(48) },
      createdAt: 1, fraudTypeAlias: "F".repeat(48), actionable: false,
    })) },
  };
}
