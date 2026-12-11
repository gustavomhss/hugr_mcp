import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, DnsRecordSelectionEvidenceInput, DnsRecordSelectionEvidenceFindings, assessDnsRecordSelectionEvidence } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const known = (alias: string) => ({ state: "known" as const, alias });
const context = () => ({
  scopeAlias: "sample", zoneAlias: "zone", capturedAt: 1000, basis: "supplied_dns_record_selection_evidence",
  selectionState: "complete", recordsState: "complete", zoneState: "complete", zone: { status: "active", paused: false },
  dnssecState: "complete", dnssecStatus: "disabled", secondaryState: "complete", secondary: { state: "not_configured" },
});
const base = () => DnsRecordSelectionEvidenceInput.parse({
  ...context(),
  queries: [
    { alias: "q_c", ownerAlias: "gamma", recordType: "TXT" },
    { alias: "q_b", ownerAlias: "beta", recordType: "MX" },
    { alias: "q_a", ownerAlias: "alpha", recordType: "A" },
  ],
  records: [
    { alias: "r_unused", ownerRef: known("outside"), recordType: "CAA", proxied: null, modifiedAt: null },
    { alias: "r_uncertain", ownerRef: known("gamma"), recordType: "unknown", proxied: true, modifiedAt: 900 },
    { alias: "r_known_mismatch", ownerRef: known("beta"), recordType: "AAAA", proxied: false, modifiedAt: 950 },
    { alias: "r_a2", ownerRef: known("alpha"), recordType: "A", proxied: false, modifiedAt: 900 },
    { alias: "r_a", ownerRef: known("alpha"), recordType: "A", proxied: true, modifiedAt: 1000 },
  ],
});
// Complete handwritten oracle. A known owner mismatch excludes the gamma row
// for beta/MX even though that record's type is unknown.
const expected = () => ({
  ...context(),
  queries: [
    { alias: "q_a", ownerAlias: "alpha", recordType: "A", matchingRecordIndexes: [0, 1], unresolvedRecordIndexes: [], classification: "observed_present", reason: "matching_records" },
    { alias: "q_b", ownerAlias: "beta", recordType: "MX", matchingRecordIndexes: [], unresolvedRecordIndexes: [], classification: "no_match_in_complete_selection", reason: "complete_selection_without_match" },
    { alias: "q_c", ownerAlias: "gamma", recordType: "TXT", matchingRecordIndexes: [], unresolvedRecordIndexes: [3], classification: "unknown", reason: "unresolved_record_keys" },
  ],
  records: [
    { alias: "r_a", ownerRef: known("alpha"), recordType: "A", proxied: true, modifiedAt: 1000, matchingQueryIndexes: [0], unresolvedQueryIndexes: [] },
    { alias: "r_a2", ownerRef: known("alpha"), recordType: "A", proxied: false, modifiedAt: 900, matchingQueryIndexes: [0], unresolvedQueryIndexes: [] },
    { alias: "r_known_mismatch", ownerRef: known("beta"), recordType: "AAAA", proxied: false, modifiedAt: 950, matchingQueryIndexes: [], unresolvedQueryIndexes: [] },
    { alias: "r_uncertain", ownerRef: known("gamma"), recordType: "unknown", proxied: true, modifiedAt: 900, matchingQueryIndexes: [], unresolvedQueryIndexes: [2] },
    { alias: "r_unused", ownerRef: known("outside"), recordType: "CAA", proxied: null, modifiedAt: null, matchingQueryIndexes: [], unresolvedQueryIndexes: [] },
  ],
  counts: { selectedQueries: 3, presentQueries: 1, noMatchQueries: 1, unknownQueries: 1, determinateQueries: 2,
    suppliedRecords: 5, matchedRecords: 2, unresolvedRecords: 1, unusedRecords: 2,
    unknownOwnerReferences: 0, unknownRecordTypes: 1, unknownProxiedFlags: 1, unknownModifiedTimes: 1 },
  coverage: { state: "partial", queryResolutionFraction: 2 / 3 }, noMatchSharePercent: 50,
});
const single = () => ({
  ...context(), queries: [{ alias: "query", ownerAlias: "owner", recordType: "A" }],
  records: [{ alias: "record", ownerRef: known("owner"), recordType: "A", proxied: false, modifiedAt: 900 }],
});
function scored(raw: unknown = base()) {
  const result = assessDnsRecordSelectionEvidence(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected determinate selection evidence");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, DnsRecordSelectionEvidenceFindings);
  if (!checked.ok) throw Error(checked.reason);
  expect(checked.envelope).toEqual(result.envelope);
  return result.envelope;
}
function unscored(raw: unknown) {
  const result = assessDnsRecordSelectionEvidence(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected unresolved selection evidence");
  expect(DnsRecordSelectionEvidenceFindings.safeParse(result.findings).success).toBe(true);
  return result;
}

describe(TOOL, () => {
  it("matches the full independently written scored oracle and preserves every unused row", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 2 / 3, counts: expected().counts, verdict: "partial_dns_selection_evidence" });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius.operational_impact_known).toBe(false);
    expect(e.next_actions).toEqual([]);
    expect(e.memory.persisted).toBe(false);
    expect(e.onset.detected).toBe(false);
  });

  it("preserves the full handwritten unscored record with independent known context and unused records", () => {
    const raw = { ...base(), recordsState: "partial", queries: base().queries.filter(q => q.alias !== "q_a") };
    expect(unscored(raw)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...context(), recordsState: "partial",
      queries: [
        { alias: "q_b", ownerAlias: "beta", recordType: "MX", matchingRecordIndexes: [], unresolvedRecordIndexes: [], classification: "unknown", reason: "incomplete_record_selection" },
        { alias: "q_c", ownerAlias: "gamma", recordType: "TXT", matchingRecordIndexes: [], unresolvedRecordIndexes: [3], classification: "unknown", reason: "incomplete_selection_and_unresolved_keys" },
      ],
      records: [
        { alias: "r_a", ownerRef: known("alpha"), recordType: "A", proxied: true, modifiedAt: 1000, matchingQueryIndexes: [], unresolvedQueryIndexes: [] },
        { alias: "r_a2", ownerRef: known("alpha"), recordType: "A", proxied: false, modifiedAt: 900, matchingQueryIndexes: [], unresolvedQueryIndexes: [] },
        { alias: "r_known_mismatch", ownerRef: known("beta"), recordType: "AAAA", proxied: false, modifiedAt: 950, matchingQueryIndexes: [], unresolvedQueryIndexes: [] },
        { alias: "r_uncertain", ownerRef: known("gamma"), recordType: "unknown", proxied: true, modifiedAt: 900, matchingQueryIndexes: [], unresolvedQueryIndexes: [1] },
        { alias: "r_unused", ownerRef: known("outside"), recordType: "CAA", proxied: null, modifiedAt: null, matchingQueryIndexes: [], unresolvedQueryIndexes: [] },
      ],
      counts: { selectedQueries: 2, presentQueries: 0, noMatchQueries: 0, unknownQueries: 2, determinateQueries: 0,
        suppliedRecords: 5, matchedRecords: 0, unresolvedRecords: 1, unusedRecords: 4,
        unknownOwnerReferences: 0, unknownRecordTypes: 1, unknownProxiedFlags: 1, unknownModifiedTimes: 1 },
      coverage: { state: "partial", queryResolutionFraction: 0 }, noMatchSharePercent: null,
    } });
  });

  it.each([
    ["same", "same", "observed_present"], ["same", "different", "no_match_in_complete_selection"], ["same", "unknown", "unknown"],
    ["different", "same", "no_match_in_complete_selection"], ["different", "different", "no_match_in_complete_selection"], ["different", "unknown", "no_match_in_complete_selection"],
    ["unknown", "same", "unknown"], ["unknown", "different", "no_match_in_complete_selection"], ["unknown", "unknown", "unknown"],
  ])("uses component evidence independently for owner=%s/type=%s", (owner, type, classification) => {
    const input = { ...single(), records: [{ alias: "record", ownerRef: owner === "unknown" ? { state: "unknown" } : known(owner === "same" ? "owner" : "other_owner"),
      recordType: type === "unknown" ? "unknown" : type === "same" ? "A" : "MX", proxied: false, modifiedAt: 900 }] };
    const result = assessDnsRecordSelectionEvidence(input, now);
    const f = result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
    expect(f.queries[0]?.classification).toBe(classification);
    expect(f.queries[0]?.matchingRecordIndexes).toEqual(classification === "observed_present" ? [0] : []);
    expect(f.queries[0]?.unresolvedRecordIndexes).toEqual(classification === "unknown" ? [0] : []);
    expect(f.records[0]?.matchingQueryIndexes).toEqual(classification === "observed_present" ? [0] : []);
    expect(f.records[0]?.unresolvedQueryIndexes).toEqual(classification === "unknown" ? [0] : []);
    expect(f.noMatchSharePercent).toBe(classification === "unknown" ? null : classification === "observed_present" ? 0 : 100);
    expect(f.coverage.queryResolutionFraction).toBe(classification === "unknown" ? 0 : 1);
  });

  it("keeps known other record types excluded even when their owner reference is unknown", () => {
    const e = scored({ ...single(), records: [{ ...single().records[0], ownerRef: { state: "unknown" }, recordType: "other" }] });
    expect(e.findings.counts).toMatchObject({ noMatchQueries: 1, unresolvedRecords: 0, unusedRecords: 1 });
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("keeps positive evidence under partial selections, unresolved rows and unavailable unrelated contexts", () => {
    const e = scored({ ...single(), recordsState: "partial", selectionState: "partial",
      records: [...single().records, { alias: "unknown", ownerRef: { state: "unknown" }, recordType: "unknown", proxied: null, modifiedAt: null }],
      zoneState: "unavailable", zone: { status: "unknown", paused: null },
      dnssecState: "unavailable", dnssecStatus: "unknown", secondaryState: "unavailable", secondary: { state: "unknown" },
    });
    expect(e.findings.queries[0]).toMatchObject({ classification: "observed_present", matchingRecordIndexes: [0], unresolvedRecordIndexes: [1] });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.counts).toMatchObject({ matchedRecords: 1, unresolvedRecords: 1, unusedRecords: 0 });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("counts a selected query once while retaining all records for the same owner/type", () => {
    const e = scored({ ...single(), records: [single().records[0], { ...single().records[0], alias: "second" }] });
    expect(e.findings.queries[0]?.matchingRecordIndexes).toEqual([0, 1]);
    expect(e.findings.records.map(r => r.matchingQueryIndexes)).toEqual([[0], [0]]);
    expect(e.findings.counts).toMatchObject({ selectedQueries: 1, presentQueries: 1, matchedRecords: 2, determinateQueries: 1 });
  });

  it.each(["complete", "partial", "unavailable"])("preserves an empty %s record selection without fabricating a negative", recordsState => {
    const input = { ...single(), recordsState, records: [] };
    if (recordsState === "complete") {
      const e = scored(input);
      expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
      expect(e.findings.queries[0]).toMatchObject({ classification: "no_match_in_complete_selection", reason: "complete_selection_without_match" });
    } else {
      const r = unscored(input);
      expect(r.findings.recordsState).toBe(recordsState);
      expect(r.findings.queries[0]).toMatchObject({ classification: "unknown", reason: recordsState === "partial" ? "incomplete_record_selection" : "record_source_unavailable" });
      expect(r.findings.coverage.queryResolutionFraction).toBe(0);
    }
  });

  it("retains unknown proxy and timestamp observations independently from exact key matches", () => {
    for (const proxied of [true, false, null]) for (const modifiedAt of [1, 4_102_444_800, null]) {
      const e = scored({ ...single(), records: [{ ...single().records[0], proxied, modifiedAt }] });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.records[0]).toMatchObject({ proxied, modifiedAt });
      expect(e.findings.coverage.state).toBe(proxied === null || modifiedAt === null ? "partial" : "complete");
    }
  });

  it("retains metadata gaps in unused rows without inflating or removing determinate query coverage", () => {
    const e = scored({ ...single(), records: [...single().records,
      { alias: "unused", ownerRef: known("different"), recordType: "unknown", proxied: null, modifiedAt: null }],
    });
    expect(e.findings.records[1]).toMatchObject({ matchingQueryIndexes: [], unresolvedQueryIndexes: [] });
    expect(e.findings.counts).toMatchObject({ unusedRecords: 1, unknownRecordTypes: 1, unknownProxiedFlags: 1, unknownModifiedTimes: 1 });
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("keeps zone, DNSSEC and secondary observations outside the score and cause claims", () => {
    for (const contextChange of [
      { zone: { status: "deactivated", paused: true }, dnssecStatus: "error", secondary: { state: "not_configured" } },
      { zone: { status: "unknown", paused: null }, dnssecStatus: "unknown", secondary: { state: "unknown" } },
      { zoneState: "partial", dnssecState: "partial", secondaryState: "partial", secondary: { state: "configured", peerCount: 0, checkedAt: 4_102_444_800 } },
      { secondary: { state: "configured", peerCount: null, checkedAt: null } },
    ]) {
      const e = scored({ ...single(), ...contextChange });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.queries[0]?.classification).toBe("observed_present");
      expect(e.impact.affected_resources).toEqual([]);
      expect(e.next_actions).toEqual([]);
    }
    const knownAbsence = scored(single()), unknown = scored({ ...single(), secondary: { state: "unknown" } });
    expect(knownAbsence.findings.coverage.state).toBe("complete");
    expect(unknown.findings.coverage.state).toBe("partial");
    expect(knownAbsence.findings.secondary).toEqual({ state: "not_configured" });
  });

  it("uses exact aliases and types without matching query labels, owner substrings or namespaces", () => {
    const e = scored({ ...single(), queries: [
      { alias: "one", ownerAlias: "A", recordType: "A" }, { alias: "two", ownerAlias: "a", recordType: "A" },
      { alias: "three", ownerAlias: "ab", recordType: "A" },
    ], records: [{ ...single().records[0], alias: "one", ownerRef: known("a") }] });
    expect(e.findings.queries.map(q => [q.alias, q.classification])).toEqual([
      ["one", "no_match_in_complete_selection"], ["three", "no_match_in_complete_selection"], ["two", "observed_present"],
    ]);
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 1 });
  });

  it.each(["complete", "partial", "unavailable"])("preserves every record for an empty %s query selection", selectionState => {
    const r = unscored({ ...base(), selectionState, queries: [] });
    expect(r.findings.queries).toEqual([]);
    expect(r.findings.coverage.queryResolutionFraction).toBeNull();
    expect(r.findings.noMatchSharePercent).toBeNull();
    expect(r.findings.counts.unusedRecords).toBe(5);
    expect(r.findings.records.every(row => row.matchingQueryIndexes.length === 0 && row.unresolvedQueryIndexes.length === 0)).toBe(true);
    expect(r.findings.secondary).toEqual({ state: "not_configured" });
  });

  it("permits a completely known empty input while retaining an unscored null denominator", () => {
    expect(unscored({ ...single(), queries: [], records: [] }).findings.coverage).toEqual({ state: "complete", queryResolutionFraction: null });
  });

  it("rejects duplicate identities or selected tuples and contradictory unavailable sources", () => {
    const s = single();
    for (const input of [
      { ...s, queries: [s.queries[0], { ...s.queries[0], ownerAlias: "different" }] },
      { ...s, queries: [s.queries[0], { ...s.queries[0], alias: "different" }] },
      { ...s, records: [s.records[0], { ...s.records[0], ownerRef: known("different") }] },
      { ...s, selectionState: "unavailable" }, { ...s, recordsState: "unavailable" },
      { ...s, zoneState: "unavailable" }, { ...s, dnssecState: "unavailable" }, { ...s, secondaryState: "unavailable" },
    ]) expect(DnsRecordSelectionEvidenceInput.safeParse(input).success).toBe(false);
  });

  it("rejects ambiguous reference, context and source variants without imposing live API assumptions", () => {
    for (const ownerRef of [null, undefined, { state: "none" }, { state: "known" }, { state: "unknown", alias: "hidden" }]) {
      expect(DnsRecordSelectionEvidenceInput.safeParse({ ...single(), records: [{ ...single().records[0], ownerRef }] }).success).toBe(false);
    }
    for (const secondary of [
      { state: "configured", peerCount: 0 }, { state: "configured", checkedAt: null },
      { state: "not_configured", checkedAt: null }, { state: "unknown", peerCount: null },
      { state: "configured", peerCount: -1, checkedAt: null }, { state: "configured", peerCount: 1_000_000_001, checkedAt: null },
    ]) expect(DnsRecordSelectionEvidenceInput.safeParse({ ...single(), secondary }).success).toBe(false);
    for (const field of ["selectionState", "recordsState", "zoneState", "dnssecState", "secondaryState"]) {
      expect(DnsRecordSelectionEvidenceInput.safeParse({ ...single(), [field]: "missing" }).success).toBe(false);
    }
    for (const recordType of ["unknown", "other", "a", "ANY"]) {
      expect(DnsRecordSelectionEvidenceInput.safeParse({ ...single(), queries: [{ ...single().queries[0], recordType }] }).success).toBe(false);
    }
    expect(DnsRecordSelectionEvidenceInput.safeParse({ ...single(), records: undefined }).success).toBe(false);
    expect(DnsRecordSelectionEvidenceInput.safeParse({ ...single(), zone: { status: "active" } }).success).toBe(false);
  });

  it("rejects raw DNS material and unexpected fields at every evidence boundary", () => {
    for (const field of ["domain", "content", "address", "upstream_ips", "dnssec_key", "ds", "credential", "rawRecord"]) {
      const s = single();
      for (const input of [
        { ...s, [field]: "raw" }, { ...s, queries: [{ ...s.queries[0], [field]: "raw" }] },
        { ...s, records: [{ ...s.records[0], [field]: "raw" }] },
        { ...s, records: [{ ...s.records[0], ownerRef: { ...known("owner"), [field]: "raw" } }] },
        { ...s, zone: { ...s.zone, [field]: "raw" } }, { ...s, secondary: { ...s.secondary, [field]: "raw" } },
      ]) expect(DnsRecordSelectionEvidenceInput.safeParse(input).success).toBe(false);
    }
  });

  it("enforces shared alias, time and cardinality bounds", () => {
    const s = single();
    for (const alias of ["", "x".repeat(49), "a.b", "a/b", "a b", "é", undefined]) {
      for (const input of [{ ...s, scopeAlias: alias }, { ...s, zoneAlias: alias },
        { ...s, queries: [{ ...s.queries[0], alias }] }, { ...s, queries: [{ ...s.queries[0], ownerAlias: alias }] },
        { ...s, records: [{ ...s.records[0], alias }] }, { ...s, records: [{ ...s.records[0], ownerRef: { state: "known", alias } }] },
      ]) expect(DnsRecordSelectionEvidenceInput.safeParse(input).success).toBe(false);
    }
    for (const value of [0, -1, 1.5, 4_102_444_801, Infinity, Number.NaN, "1000", undefined]) {
      expect(DnsRecordSelectionEvidenceInput.safeParse({ ...s, capturedAt: value }).success).toBe(false);
      expect(DnsRecordSelectionEvidenceInput.safeParse({ ...s, records: [{ ...s.records[0], modifiedAt: value }] }).success).toBe(false);
      expect(DnsRecordSelectionEvidenceInput.safeParse({ ...s, secondary: { state: "configured", peerCount: 0, checkedAt: value } }).success).toBe(false);
    }
    expect(DnsRecordSelectionEvidenceInput.safeParse({ ...s, queries: Array.from({ length: 9 }, (_, i) => ({ alias: "q" + i, ownerAlias: "o" + i, recordType: "A" })) }).success).toBe(false);
    expect(DnsRecordSelectionEvidenceInput.safeParse({ ...s, records: Array.from({ length: 13 }, (_, i) => ({ ...s.records[0], alias: "r" + i })) }).success).toBe(false);
  });

  it("reconstructs findings and rejects forged matches, uncertainties, reverse witnesses, counts and ratios", () => {
    const f = expected();
    const badCounts = Object.keys(f.counts).map(key => ({ ...f, counts: { ...f.counts, [key]: f.counts[key as keyof typeof f.counts] + 1 } }));
    for (const forged of [
      ...badCounts,
      { ...f, queries: [{ ...f.queries[0], matchingRecordIndexes: [0] }, ...f.queries.slice(1)] },
      { ...f, queries: [f.queries[0], { ...f.queries[1], unresolvedRecordIndexes: [3] }, f.queries[2]] },
      { ...f, queries: [f.queries[0], { ...f.queries[1], classification: "unknown" }, f.queries[2]] },
      { ...f, queries: [{ ...f.queries[0], reason: "unresolved_record_keys" }, ...f.queries.slice(1)] },
      { ...f, records: [{ ...f.records[0], matchingQueryIndexes: [] }, ...f.records.slice(1)] },
      { ...f, records: [...f.records.slice(0, 3), { ...f.records[3], unresolvedQueryIndexes: [1, 2] }, f.records[4]] },
      { ...f, queries: [...f.queries].reverse() }, { ...f, records: [...f.records].reverse() },
      { ...f, recordsState: "partial" }, { ...f, zoneState: "unavailable" },
      { ...f, coverage: { state: "complete", queryResolutionFraction: 2 / 3 } },
      { ...f, coverage: { state: "partial", queryResolutionFraction: 1 } },
      { ...f, noMatchSharePercent: 100 }, { ...f, hidden: true },
      { ...f, records: [{ ...f.records[0], hidden: true }, ...f.records.slice(1)] },
    ]) expect(DnsRecordSelectionEvidenceFindings.safeParse(forged).success).toBe(false);
  });

  it("sorts deterministically without input mutation or deriving findings from the reporting clock", () => {
    const s = base(), before = JSON.stringify(s), e = scored(s);
    expect(scored({ ...s, queries: [...s.queries].reverse(), records: [...s.records].reverse() })).toEqual(e);
    expect(JSON.stringify(s)).toBe(before);
    const later = assessDnsRecordSelectionEvidence(s, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected determinate evidence");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains all 8x12 dense and mixed witnesses under the unchanged full-object byte limit", () => {
    const id = (prefix: string, i: number) => (prefix + String(i).padStart(2, "0")).padEnd(48, "x");
    const queries = Array.from({ length: 8 }, (_, i) => ({ alias: id("q", i), ownerAlias: id("o", i), recordType: "CNAME" }));
    const denseInput = { ...context(), scopeAlias: "s".repeat(48), zoneAlias: "z".repeat(48), capturedAt: 4_102_444_800,
      zone: { status: "initializing", paused: false }, dnssecState: "unavailable", dnssecStatus: "unknown",
      secondary: { state: "configured", peerCount: 1_000_000_000, checkedAt: 4_102_444_800 }, queries,
      records: Array.from({ length: 12 }, (_, i) => ({ alias: id("r", i), ownerRef: { state: "unknown" }, recordType: "unknown", proxied: false, modifiedAt: 4_102_444_800 })),
    };
    const denseUnscored = unscored(denseInput);
    const mixedInput = { ...denseInput, selectionState: "partial", recordsState: "partial", zoneState: "partial", secondaryState: "partial",
      records: denseInput.records.map((r, i) => i === 0 ? { ...r, ownerRef: known(queries[0]!.ownerAlias), recordType: "CNAME" } : r),
    };
    const mixed = scored(mixedInput);
    const sparseInput = { ...mixedInput, recordsState: "complete",
      records: denseInput.records.map(r => ({ ...r, ownerRef: known("u".repeat(48)) })),
    };
    const sparse = scored(sparseInput);
    const denseMatched = scored({ ...sparseInput, records: sparseInput.records.map(r => ({ ...r, ownerRef: known(queries[0]!.ownerAlias), recordType: "CNAME" })) });
    const longUnscored = unscored({ ...sparseInput, selectionState: "complete", recordsState: "partial", zoneState: "complete", secondaryState: "complete" });
    const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
    const outer = (findings: unknown) => ({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings });
    const envelopeBytes = Math.max(bytes(mixed), bytes(sparse), bytes(denseMatched));
    const unscoredBytes = Math.max(bytes(outer(denseUnscored.findings)), bytes(outer(longUnscored.findings)));
    process.stdout.write("HUGR_DNS_RECORD_SELECTION_EVIDENCE_BOUND " + JSON.stringify({ tool: TOOL, queries: 8, records: 12,
      inputBytes: bytes({ ...sparseInput, selectionState: "complete", zoneState: "complete", secondaryState: "complete" }),
      envelopeBytes, mixedEnvelopeBytes: bytes(mixed), denseEnvelopeBytes: bytes(denseMatched),
      unscoredBytes, denseUnscoredBytes: bytes(outer(denseUnscored.findings)),
      providerCalls: 0, providerCallBasis: "source_review_only" }) + "\n");
    expect(envelopeBytes).toBeLessThanOrEqual(20_000);
    expect(unscoredBytes).toBeLessThanOrEqual(20_000);
    for (const f of [mixed.findings, sparse.findings, denseMatched.findings, denseUnscored.findings, longUnscored.findings]) {
      expect(f.queries).toHaveLength(8); expect(f.records).toHaveLength(12);
    }
    expect(denseUnscored.findings.queries.every(q => q.unresolvedRecordIndexes.length === 12)).toBe(true);
    expect(denseUnscored.findings.records.every(r => r.unresolvedQueryIndexes.length === 8)).toBe(true);
    expect(mixed.findings.queries.every(q => q.unresolvedRecordIndexes.length === 11)).toBe(true);
    expect(mixed.decision).toMatchObject({ score: 0, confidence: 1 / 8 });
    expect(sparse.decision).toMatchObject({ score: 100, confidence: 1 });
    expect(denseMatched.findings.queries[0]?.matchingRecordIndexes).toHaveLength(12);
    expect(denseMatched.decision).toMatchObject({ score: 87.5, confidence: 1 });
    expect(longUnscored.findings.counts.unusedRecords).toBe(12);
  });
});
