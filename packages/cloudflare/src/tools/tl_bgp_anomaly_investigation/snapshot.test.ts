import { describe, it, expect } from "vitest";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, BgpPrefixEventAssociationInput, BgpPrefixEventAssociationFindings, assessBgpPrefixEventAssociation } from "./snapshot.js";

const now = () => new Date("2026-01-01T00:00:00Z");
const known = (alias: string) => ({ state: "known" as const, alias });
const base = () => BgpPrefixEventAssociationInput.parse({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_exact_prefix_event_associations",
  selectionState: "complete", announcementsState: "complete", hijacksState: "complete", leaksState: "complete",
  selectedPrefixes: ["b", "a"],
  announcements: [
    { announcementAlias: "ann_unused", prefixRef: known("z") },
    { announcementAlias: "ann_b", prefixRef: known("b") },
    { announcementAlias: "ann_a", prefixRef: known("a") },
  ],
  hijacks: [
    { eventAlias: "h_unused", prefixRef: known("z"), observedAt: 975 },
    { eventAlias: "h_shared_2", prefixRef: known("a"), observedAt: 950 },
    { eventAlias: "h_shared_1", prefixRef: known("a"), observedAt: 900 },
  ],
  leaks: [{ eventAlias: "l_unused", prefixRef: known("z"), observedAt: 980 }, { eventAlias: "l_a", prefixRef: known("a"), observedAt: 990 }],
});
// Complete handwritten expectations: one selected alias has three event witnesses;
// another is announced but has no event match in the supplied complete selections.
const expected = () => ({
  scopeAlias: "sample", capturedAt: 1000, basis: "supplied_exact_prefix_event_associations",
  selectionState: "complete", announcementsState: "complete", hijacksState: "complete", leaksState: "complete",
  prefixes: [
    { alias: "a", announcementIndexes: [0], hijackIndexes: [0, 1], leakIndexes: [0], classification: "observed_match", reason: "matching_both_event_families" },
    { alias: "b", announcementIndexes: [1], hijackIndexes: [], leakIndexes: [], classification: "no_match_in_supplied_set", reason: "complete_event_sets_without_match" },
  ],
  announcements: [
    { announcementAlias: "ann_a", prefixRef: known("a"), prefixIndex: 0 },
    { announcementAlias: "ann_b", prefixRef: known("b"), prefixIndex: 1 },
    { announcementAlias: "ann_unused", prefixRef: known("z"), prefixIndex: null },
  ],
  hijacks: [
    { eventAlias: "h_shared_1", prefixRef: known("a"), observedAt: 900, prefixIndex: 0 },
    { eventAlias: "h_shared_2", prefixRef: known("a"), observedAt: 950, prefixIndex: 0 },
    { eventAlias: "h_unused", prefixRef: known("z"), observedAt: 975, prefixIndex: null },
  ],
  leaks: [
    { eventAlias: "l_a", prefixRef: known("a"), observedAt: 990, prefixIndex: 0 },
    { eventAlias: "l_unused", prefixRef: known("z"), observedAt: 980, prefixIndex: null },
  ],
  counts: { selectedPrefixes: 2, prefixesWithAnnouncements: 2, observedMatchPrefixes: 1, noMatchPrefixes: 1, unknownPrefixes: 0, determinatePrefixes: 2,
    suppliedAnnouncements: 3, usedAnnouncements: 2, unusedAnnouncements: 1, suppliedHijacks: 3, usedHijacks: 2, unusedHijacks: 1,
    suppliedLeaks: 2, usedLeaks: 1, unusedLeaks: 1, unknownAnnouncementReferences: 0, unknownHijackReferences: 0, unknownLeakReferences: 0,
    unknownHijackTimes: 0, unknownLeakTimes: 0 },
  coverage: { state: "complete", determinatePrefixFraction: 1 }, observedAssociationSharePercent: 50,
});
function scored(raw: unknown = base()) {
  const result = assessBgpPrefixEventAssociation(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected determinate prefix associations");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, BgpPrefixEventAssociationFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}
function unscored(raw: unknown) {
  const result = assessBgpPrefixEventAssociation(raw, now);
  if (result.kind !== "not_scored") throw Error("Expected unresolved prefix associations");
  expect(BgpPrefixEventAssociationFindings.safeParse(result.findings).success).toBe(true);
  return result;
}

describe(TOOL, () => {
  it("retains complete independent expectations without treating every announcement as event association", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 1, verdict: "observed_prefix_event_associations", counts: expected().counts });
    expect(e.findings.prefixes[1]).toMatchObject({ announcementIndexes: [1], classification: "no_match_in_supplied_set" });
    expect(e.impact.affected_resources).toEqual([]);
    expect(e.impact.blast_radius.operational_impact_known).toBe(false);
    expect(e.next_actions).toEqual([]);
    expect(e.onset.detected).toBe(false);
    expect(e.memory.persisted).toBe(false);
  });

  it("retains the full handwritten unscored record, including unknown and unused observations", () => {
    const raw = { ...base(),
      hijacks: [{ eventAlias: "h_unused", prefixRef: known("z"), observedAt: 975 }, { eventAlias: "h_unknown", prefixRef: { state: "unknown" }, observedAt: null }],
      leaks: [{ eventAlias: "l_unused", prefixRef: known("z"), observedAt: 980 }],
    };
    expect(unscored(raw)).toEqual({ kind: "not_scored", reason: "insufficient_evidence", findings: {
      ...expected(),
      prefixes: [
        { alias: "a", announcementIndexes: [0], hijackIndexes: [], leakIndexes: [], classification: "unknown", reason: "unknown_event_prefix_references" },
        { alias: "b", announcementIndexes: [1], hijackIndexes: [], leakIndexes: [], classification: "unknown", reason: "unknown_event_prefix_references" },
      ],
      hijacks: [
        { eventAlias: "h_unknown", prefixRef: { state: "unknown" }, observedAt: null, prefixIndex: null },
        { eventAlias: "h_unused", prefixRef: known("z"), observedAt: 975, prefixIndex: null },
      ],
      leaks: [{ eventAlias: "l_unused", prefixRef: known("z"), observedAt: 980, prefixIndex: null }],
      counts: { selectedPrefixes: 2, prefixesWithAnnouncements: 2, observedMatchPrefixes: 0, noMatchPrefixes: 0, unknownPrefixes: 2, determinatePrefixes: 0,
        suppliedAnnouncements: 3, usedAnnouncements: 2, unusedAnnouncements: 1, suppliedHijacks: 2, usedHijacks: 0, unusedHijacks: 2,
        suppliedLeaks: 1, usedLeaks: 0, unusedLeaks: 1, unknownAnnouncementReferences: 0, unknownHijackReferences: 1, unknownLeakReferences: 0,
        unknownHijackTimes: 1, unknownLeakTimes: 0 },
      coverage: { state: "partial", determinatePrefixFraction: 0 }, observedAssociationSharePercent: null,
    } });
  });

  it("counts a selected prefix once despite multiple event and announcement witnesses", () => {
    const e = scored({ ...base(), announcements: [{ announcementAlias: "one", prefixRef: known("a") }, { announcementAlias: "two", prefixRef: known("a") }] });
    expect(e.findings.prefixes[0]).toMatchObject({ announcementIndexes: [0, 1], hijackIndexes: [0, 1], leakIndexes: [0] });
    expect(e.findings.announcements.map(r => r.prefixIndex)).toEqual([0, 0]);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.findings.counts).toMatchObject({ observedMatchPrefixes: 1, usedHijacks: 2, usedLeaks: 1, prefixesWithAnnouncements: 1 });
  });

  it("retains positive evidence despite incomplete sources and unrelated unknown prefix references", () => {
    const e = scored({ ...base(), hijacksState: "partial", leaksState: "unavailable", leaks: [],
      hijacks: [{ eventAlias: "matched", prefixRef: known("a"), observedAt: 900 }, { eventAlias: "unknown", prefixRef: { state: "unknown" }, observedAt: 901 }],
    });
    expect(e.findings.prefixes.map(r => [r.classification, r.reason])).toEqual([
      ["observed_match", "matching_hijack_events"], ["unknown", "incomplete_event_sources_and_unknown_references"],
    ]);
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5, verdict: "partial_prefix_event_associations" });
    expect(e.decision.headline).toBe("1 / 1 determinate selected prefixes have an exact supplied event association.");
    expect(e.impact.affected_resources).toEqual([]);
  });

  it("keeps one-family positive reasons and never requires an announcement for an event association", () => {
    const h = scored({ ...base(), announcementsState: "unavailable", announcements: [], leaks: [] });
    expect(h.findings.prefixes[0]).toMatchObject({ announcementIndexes: [], classification: "observed_match", reason: "matching_hijack_events" });
    const l = scored({ ...base(), announcementsState: "unavailable", announcements: [], hijacks: [] });
    expect(l.findings.prefixes[0]).toMatchObject({ announcementIndexes: [], classification: "observed_match", reason: "matching_leak_events" });
    for (const e of [h, l]) expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
  });

  it.each([
    ["complete", "complete"], ["complete", "partial"], ["complete", "unavailable"],
    ["partial", "complete"], ["partial", "partial"], ["partial", "unavailable"],
    ["unavailable", "complete"], ["unavailable", "partial"], ["unavailable", "unavailable"],
  ] as const)("requires both event selections complete for a negative: %s / %s", (hijacksState, leaksState) => {
    const raw = { ...base(), hijacksState, leaksState, hijacks: [], leaks: [] };
    if (hijacksState === "complete" && leaksState === "complete") {
      const e = scored(raw);
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.prefixes.every(r => r.classification === "no_match_in_supplied_set" && r.reason === "complete_event_sets_without_match")).toBe(true);
    } else {
      const result = unscored(raw);
      expect(result.findings.prefixes.every(r => r.classification === "unknown" && r.reason === "incomplete_event_sources")).toBe(true);
      expect(result.findings.coverage.determinatePrefixFraction).toBe(0);
      expect(result.findings.announcements).toEqual(expected().announcements);
    }
  });

  it.each(["hijacks", "leaks"] as const)("unknown references in %s block only negative findings", family => {
    const raw = { ...base(), [family]: [...base()[family], { eventAlias: "unknown", prefixRef: { state: "unknown" }, observedAt: 900 }] };
    const e = scored(raw);
    expect(e.findings.prefixes[0]?.classification).toBe("observed_match");
    expect(e.findings.prefixes[1]).toMatchObject({ classification: "unknown", reason: "unknown_event_prefix_references" });
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5 });
    expect(e.findings[family].find(r => r.eventAlias === "unknown")?.prefixIndex).toBeNull();
  });

  it("does not let unknown announcement references or unavailable announcements alter event denominators", () => {
    for (const announcementSource of [
      { announcementsState: "complete", announcements: [{ announcementAlias: "unknown", prefixRef: { state: "unknown" } }] },
      { announcementsState: "partial", announcements: [] },
      { announcementsState: "unavailable", announcements: [] },
    ]) {
      const e = scored({ ...base(), ...announcementSource, hijacks: [], leaks: [] });
      expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
      expect(e.findings.counts).toMatchObject({ observedMatchPrefixes: 0, noMatchPrefixes: 2, unknownPrefixes: 0, determinatePrefixes: 2 });
      expect(e.findings.coverage.state).toBe("partial");
      expect(e.degraded[0]?.confidence_penalty).toBe(0);
    }
  });

  it("retains unknown timestamps on used and unused events without changing association classification", () => {
    for (const eventAlias of ["h_shared_1", "h_unused"]) {
      for (const observedAt of [1, 4_102_444_800, null]) {
        const input = base();
        input.hijacks = input.hijacks.map(r => r.eventAlias === eventAlias ? { ...r, observedAt } : r);
        const e = scored(input);
        expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
        expect(e.findings.prefixes).toEqual(expected().prefixes);
        expect(e.findings.hijacks.find(r => r.eventAlias === eventAlias)?.observedAt).toBe(observedAt);
        expect(e.findings.coverage.state).toBe(observedAt === null ? "partial" : "complete");
      }
    }
  });

  it("uses exact case-sensitive aliases, not prefix-name containment or equal event identifiers", () => {
    const e = scored({ ...base(), selectedPrefixes: ["a", "A", "ab"], announcements: [],
      hijacks: [{ eventAlias: "a", prefixRef: known("A"), observedAt: 900 }],
      leaks: [{ eventAlias: "ab", prefixRef: known("a"), observedAt: 900 }],
    });
    expect(e.findings.prefixes.map(r => [r.alias, r.classification])).toEqual([
      ["A", "observed_match"], ["a", "observed_match"], ["ab", "no_match_in_supplied_set"],
    ]);
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 1 });
  });

  it("retains independent identifier namespaces across announcements and both event families", () => {
    const e = scored({ ...base(), announcements: [{ announcementAlias: "same", prefixRef: known("b") }],
      hijacks: [{ eventAlias: "same", prefixRef: known("a"), observedAt: 900 }],
      leaks: [{ eventAlias: "same", prefixRef: known("b"), observedAt: 900 }],
    });
    expect(e.findings.announcements[0]?.prefixIndex).toBe(1);
    expect(e.findings.hijacks[0]?.prefixIndex).toBe(0);
    expect(e.findings.leaks[0]?.prefixIndex).toBe(1);
    expect(e.decision).toMatchObject({ score: 100, confidence: 1 });
  });

  it.each(["complete", "partial", "unavailable"] as const)("retains every family with an empty %s prefix selection", selectionState => {
    const result = unscored({ ...base(), selectionState, selectedPrefixes: [] });
    expect(result.findings.prefixes).toEqual([]);
    expect(result.findings.selectionState).toBe(selectionState);
    expect(result.findings.coverage).toEqual({ state: selectionState === "complete" ? "complete" : "partial", determinatePrefixFraction: null });
    expect(result.findings.observedAssociationSharePercent).toBeNull();
    expect(result.findings.announcements).toHaveLength(3);
    expect(result.findings.hijacks).toHaveLength(3);
    expect(result.findings.leaks).toHaveLength(2);
    expect([...result.findings.announcements, ...result.findings.hijacks, ...result.findings.leaks].every(r => r.prefixIndex === null)).toBe(true);
  });

  it("keeps a partial selection degraded even when all selected associations are determinate", () => {
    const e = scored({ ...base(), selectionState: "partial" });
    expect(e.decision).toMatchObject({ score: 50, confidence: 1, verdict: "partial_prefix_event_associations" });
    expect(e.degraded[0]?.confidence_penalty).toBe(0);
  });

  it("rejects ambiguous identifiers within each family and nonempty unavailable sources", () => {
    const s = base();
    for (const value of [
      { ...s, selectedPrefixes: ["a", "a"] },
      { ...s, announcements: [s.announcements[0], { ...s.announcements[0], prefixRef: known("different") }] },
      { ...s, hijacks: [s.hijacks[0], { ...s.hijacks[0], prefixRef: known("different") }] },
      { ...s, leaks: [s.leaks[0], { ...s.leaks[0], prefixRef: known("different") }] },
      { ...s, selectionState: "unavailable" }, { ...s, announcementsState: "unavailable" },
      { ...s, hijacksState: "unavailable" }, { ...s, leaksState: "unavailable" },
    ]) expect(BgpPrefixEventAssociationInput.safeParse(value).success).toBe(false);
  });

  it("requires explicit strict prefix-reference states and rejects raw routing or provider fields", () => {
    const s = base();
    for (const prefixRef of [null, undefined, { state: "known" }, { state: "unknown", alias: "hidden" }, { state: "absent" }, { state: "known", alias: "a", asn: 1 }]) {
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, announcements: [{ announcementAlias: "x", prefixRef }] }).success).toBe(false);
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, hijacks: [{ eventAlias: "x", prefixRef, observedAt: 900 }] }).success).toBe(false);
    }
    for (const field of ["prefix", "cidr", "asn", "aspa", "rpki", "peerAddress", "rawEvent", "confidenceScore", "credential"]) {
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, [field]: "unsupported" }).success).toBe(false);
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, announcements: [{ ...s.announcements[0], [field]: "unsupported" }] }).success).toBe(false);
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, leaks: [{ ...s.leaks[0], [field]: "unsupported" }] }).success).toBe(false);
    }
    expect(BgpPrefixEventAssociationInput.safeParse({ ...s, hijacks: [{ ...s.hijacks[0], observedAt: undefined }] }).success).toBe(false);
    expect(BgpPrefixEventAssociationInput.safeParse({ ...s, basis: "live_bgp" }).success).toBe(false);
  });

  it("enforces shared alias and timestamp limits and all four collection bounds", () => {
    const s = base();
    for (const alias of ["", "x".repeat(49), "a/b", "a.b", "a b", "é", undefined]) {
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, selectedPrefixes: [alias] }).success).toBe(false);
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, hijacks: [{ ...s.hijacks[0], eventAlias: alias }] }).success).toBe(false);
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, leaks: [{ ...s.leaks[0], prefixRef: { state: "known", alias } }] }).success).toBe(false);
    }
    for (const capturedAt of [0, -1, 1.5, 4_102_444_801, Infinity, Number.NaN, "1000", undefined]) {
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, capturedAt }).success).toBe(false);
      expect(BgpPrefixEventAssociationInput.safeParse({ ...s, leaks: [{ ...s.leaks[0], observedAt: capturedAt }] }).success).toBe(false);
    }
    for (const raw of [
      { ...s, selectedPrefixes: Array.from({ length: 9 }, (_, i) => "p" + i) },
      { ...s, announcements: Array.from({ length: 9 }, (_, i) => ({ announcementAlias: "a" + i, prefixRef: known("a") })) },
      { ...s, hijacks: Array.from({ length: 9 }, (_, i) => ({ eventAlias: "h" + i, prefixRef: known("a"), observedAt: 900 })) },
      { ...s, leaks: Array.from({ length: 9 }, (_, i) => ({ eventAlias: "l" + i, prefixRef: known("a"), observedAt: 900 })) },
    ]) expect(BgpPrefixEventAssociationInput.safeParse(raw).success).toBe(false);
  });

  it("rejects fabricated forward/reverse witnesses, negative classifications, counts, ratios and order", () => {
    const f = expected();
    const badCounts = Object.keys(f.counts).map(key => ({ ...f, counts: { ...f.counts, [key]: f.counts[key as keyof typeof f.counts] + 1 } }));
    for (const value of [
      ...badCounts,
      { ...f, prefixes: [{ ...f.prefixes[0], hijackIndexes: [0] }, f.prefixes[1]] },
      { ...f, prefixes: [{ ...f.prefixes[0], leakIndexes: [1] }, f.prefixes[1]] },
      { ...f, prefixes: [{ ...f.prefixes[0], announcementIndexes: [1] }, f.prefixes[1]] },
      { ...f, prefixes: [{ ...f.prefixes[0], reason: "matching_hijack_events" }, f.prefixes[1]] },
      { ...f, prefixes: [f.prefixes[0], { ...f.prefixes[1], classification: "observed_match" }] },
      { ...f, prefixes: [...f.prefixes].reverse() },
      { ...f, announcements: [{ ...f.announcements[0], prefixIndex: 1 }, ...f.announcements.slice(1)] },
      { ...f, hijacks: [{ ...f.hijacks[0], prefixIndex: null }, ...f.hijacks.slice(1)] },
      { ...f, leaks: [...f.leaks].reverse() }, { ...f, hijacks: [...f.hijacks].reverse() },
      { ...f, coverage: { state: "partial", determinatePrefixFraction: 1 } },
      { ...f, coverage: { state: "complete", determinatePrefixFraction: 0.5 } },
      { ...f, observedAssociationSharePercent: 100 }, { ...f, leaksState: "partial" }, { ...f, hijacksState: "unavailable" },
      { ...f, hidden: "unsupported" }, { ...f, prefixes: [{ ...f.prefixes[0], affected: true }, f.prefixes[1]] },
    ]) expect(BgpPrefixEventAssociationFindings.safeParse(value).success).toBe(false);
  });

  it("is deterministic across source ordering and reporting clocks without changing input", () => {
    const input = base(), before = JSON.stringify(input), e = scored(input);
    expect(scored({ ...input, selectedPrefixes: [...input.selectedPrefixes].reverse(), announcements: [...input.announcements].reverse(),
      hijacks: [...input.hijacks].reverse(), leaks: [...input.leaks].reverse() })).toEqual(e);
    expect(JSON.stringify(input)).toBe(before);
    const later = assessBgpPrefixEventAssociation(input, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected determinate associations");
    expect(later.envelope.findings).toEqual(e.findings);
    expect(later.envelope.decision).toEqual(e.decision);
    expect(later.envelope.generated_at).not.toBe(e.generated_at);
  });

  it("retains maximum cardinality, long aliases and dense witnesses within the unchanged canonical cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const selectedPrefixes = Array.from({ length: 8 }, (_, i) => alias("p", i));
    const dense = { ...base(), scopeAlias: "s".repeat(48), capturedAt: 4_102_444_800, selectionState: "partial", announcementsState: "partial", selectedPrefixes,
      announcements: Array.from({ length: 8 }, (_, i) => ({ announcementAlias: alias("a", i), prefixRef: known(selectedPrefixes[0]!) })),
      hijacks: Array.from({ length: 8 }, (_, i) => ({ eventAlias: alias("h", i), prefixRef: known(selectedPrefixes[0]!), observedAt: 4_102_444_800 })),
      leaks: Array.from({ length: 8 }, (_, i) => ({ eventAlias: alias("l", i), prefixRef: known(selectedPrefixes[0]!), observedAt: 4_102_444_800 })),
    };
    const unused = { ...dense,
      announcements: dense.announcements.map(r => ({ ...r, prefixRef: known("z".repeat(48)) })),
      hijacks: dense.hijacks.map(r => ({ ...r, prefixRef: known("z".repeat(48)) })),
      leaks: dense.leaks.map(r => ({ ...r, prefixRef: known("z".repeat(48)) })),
    };
    const mixed = { ...unused, hijacksState: "partial", leaksState: "partial",
      hijacks: unused.hijacks.map((r, i) => i === 0 ? { ...r, prefixRef: known(selectedPrefixes[0]!) }
        : i === 1 ? { ...r, prefixRef: { state: "unknown" } } : r),
    };
    const denseReport = scored(dense), unusedReport = scored(unused), mixedReport = scored(mixed);
    const unresolved = { ...unused, selectionState: "complete", announcementsState: "complete", hijacksState: "partial",
      hijacks: unused.hijacks.map((r, i) => i === 0 ? { ...r, prefixRef: { state: "unknown" } } : r),
    };
    const noScore = unscored(unresolved);
    const noScoreDenseAnnouncements = unscored({ ...unresolved, announcements: dense.announcements });
    const bytes = (o: unknown) => Buffer.byteLength(JSON.stringify(o));
    const outer = (findings: unknown) => ({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings });
    const envelopeBytes = Math.max(bytes(denseReport), bytes(unusedReport), bytes(mixedReport));
    const unscoredBytes = Math.max(bytes(outer(noScore.findings)), bytes(outer(noScoreDenseAnnouncements.findings)));
    console.info("HUGR_BGP_PREFIX_EVENT_ASSOCIATION_BOUND " + JSON.stringify({ tool: TOOL, prefixes: 8, announcements: 8, hijacks: 8, leaks: 8,
      inputBytes: bytes({ ...unused, selectionState: "complete", announcementsState: "complete" }), envelopeBytes, unscoredBytes,
      denseEnvelopeBytes: bytes(denseReport), mixedEnvelopeBytes: bytes(mixedReport),
      providerCalls: 0, providerCallBasis: "source_review_only" }));
    expect(envelopeBytes).toBeLessThanOrEqual(20_000);
    expect(unscoredBytes).toBeLessThanOrEqual(20_000);
    for (const f of [denseReport.findings, unusedReport.findings, mixedReport.findings, noScore.findings, noScoreDenseAnnouncements.findings]) {
      expect(f.prefixes).toHaveLength(8); expect(f.announcements).toHaveLength(8); expect(f.hijacks).toHaveLength(8); expect(f.leaks).toHaveLength(8);
    }
    const allIndexes = Array.from({ length: 8 }, (_, i) => i);
    expect(denseReport.findings.prefixes[0]).toMatchObject({ announcementIndexes: allIndexes, hijackIndexes: allIndexes, leakIndexes: allIndexes });
    expect(denseReport.findings.hijacks.every(r => r.prefixIndex === 0)).toBe(true);
    expect(denseReport.decision).toMatchObject({ score: 12.5, confidence: 1 });
    expect(unusedReport.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(mixedReport.decision).toMatchObject({ score: 100, confidence: 0.125 });
    expect(noScore.findings.prefixes.every(r => r.reason === "incomplete_event_sources_and_unknown_references")).toBe(true);
    expect(noScoreDenseAnnouncements.findings.prefixes[0]?.announcementIndexes).toEqual(allIndexes);
    expect(noScore.findings.coverage.determinatePrefixFraction).toBe(0);
  });
});
