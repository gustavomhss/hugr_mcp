import { describe, it, expect } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, IssueEventDetailInput, IssueEventDetailFindings, assessIssueEventDetail } from "./snapshot.js";

type Input = z.infer<typeof IssueEventDetailInput>;
type Detail = Input["details"]["records"][number];
const now = () => new Date("2026-01-01T00:00:00Z");
const found = (alias: string): Detail => ({
  requestedAlias: alias, outcome: "found", returnedAlias: alias, issueAlias: "focus", occurredAt: 900,
  exception: { state: "present", typeAlias: "type" }, inAppFrames: 2, breadcrumbs: 3,
  requestContext: "confirmed_absent", userContext: "confirmed_absent",
});
const nonfound = (alias: string, outcome: "unknown" | "confirmed_absent"): Detail => ({
  requestedAlias: alias, outcome, returnedAlias: null, issueAlias: null, occurredAt: null,
  exception: { state: "unknown", typeAlias: null }, inAppFrames: null, breadcrumbs: null,
  requestContext: "unknown", userContext: "unknown",
});
const base = (): Input => ({
  scopeAlias: "sample", issueAlias: "focus", capturedAt: 1000, basis: "supplied_issue_event_detail_evidence",
  issue: { state: "complete", outcome: "found", returnedAlias: "focus", status: "unresolved", eventCount: 25 },
  events: { state: "complete", records: [
    { eventAlias: "b", occurredAt: 800, platformAlias: "node" },
    { eventAlias: "a", occurredAt: 900, platformAlias: "node" },
  ] },
  details: { state: "complete", records: [nonfound("b", "confirmed_absent"), found("a")] },
});
const one = (): Input => {
  const s = base();
  s.events.records = [s.events.records[1]!];
  s.details.records = [found("a")];
  return s;
};
const expected = () => ({
  scopeAlias: "sample", issueAlias: "focus", capturedAt: 1000, basis: "supplied_issue_event_detail_evidence",
  issue: { state: "complete", outcome: "found", returnedAlias: "focus", status: "unresolved", eventCount: 25, identity: "matched" },
  events: { state: "complete", records: [
    { eventAlias: "a", occurredAt: 900, platformAlias: "node", detailIndex: 0, resolution: "matched", detailState: "present", occurredOffsetSeconds: -100, timestampComparison: "same", timestampDeltaSeconds: 0 },
    { eventAlias: "b", occurredAt: 800, platformAlias: "node", detailIndex: 1, resolution: "confirmed_absent", detailState: "confirmed_absent", occurredOffsetSeconds: -200, timestampComparison: "unknown", timestampDeltaSeconds: null },
  ] },
  details: { state: "complete", records: [
    { requestedAlias: "a", outcome: "found", returnedAlias: "a", issueAlias: "focus", occurredAt: 900, exception: { state: "present", typeAlias: "type" }, inAppFrames: 2, breadcrumbs: 3, requestContext: "confirmed_absent", userContext: "confirmed_absent", eventIndex: 0, eventIdentity: "matched", issueIdentity: "matched", occurredOffsetSeconds: -100 },
    { requestedAlias: "b", outcome: "confirmed_absent", returnedAlias: null, issueAlias: null, occurredAt: null, exception: { state: "unknown", typeAlias: null }, inAppFrames: null, breadcrumbs: null, requestContext: "unknown", userContext: "unknown", eventIndex: 1, eventIdentity: "confirmed_absent", issueIdentity: "not_applicable", occurredOffsetSeconds: null },
  ] },
  summary: { selectedEvents: 2, detailsPresent: 1, detailsAbsent: 1, detailsUnknown: 0, determinateEvents: 2, suppliedDetails: 2, usedDetails: 2, unusedDetails: 0 },
  detailGapSharePercent: 50,
  coverage: { state: "complete", determinateEventFraction: 1 },
});
function scored(raw: unknown = base()) {
  const result = assessIssueEventDetail(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected a scored detail-availability comparison");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, IssueEventDetailFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}
function findings(raw: unknown) {
  const r = assessIssueEventDetail(raw, now);
  return r.kind === "validated_candidate" ? r.envelope.findings : r.findings;
}

describe(TOOL, () => {
  it("retains complete handwritten findings and scores only determinate selected detail observations", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 1, counts: expected().summary });
    expect(e.degraded).toEqual([]);
    expect(e.next_actions).toEqual([]);
  });

  it("preserves identities independently and gives returned-event mismatch precedence", () => {
    const s = one(); s.details.records[0]!.returnedAlias = "wrong";
    const f = findings(s);
    expect(f.events.records[0]).toMatchObject({ resolution: "event_identity_mismatch", detailState: "unknown", detailIndex: 0, timestampComparison: "unknown", timestampDeltaSeconds: null });
    expect(f.details.records[0]).toMatchObject({ returnedAlias: "wrong", issueAlias: "focus", eventIdentity: "mismatch", issueIdentity: "matched", eventIndex: 0, occurredOffsetSeconds: -100 });
    expect(f.summary).toMatchObject({ detailsUnknown: 1, usedDetails: 1, unusedDetails: 0 });
    s.details.records[0]!.issueAlias = "wrong_issue";
    expect(findings(s).events.records[0]!.resolution).toBe("event_identity_mismatch");
    expect(findings(s).details.records[0]!.issueIdentity).toBe("mismatch");
  });

  it.each(["wrong_issue", null])("does not attribute matched event metadata without focal issue identity: %s", issueAlias => {
    const s = one(); s.details.records[0]!.issueAlias = issueAlias;
    const f = findings(s);
    expect(f.events.records[0]).toMatchObject({ resolution: issueAlias === null ? "issue_identity_unknown" : "issue_identity_mismatch", detailState: "unknown", timestampComparison: "unknown", timestampDeltaSeconds: null });
    expect(f.details.records[0]!.eventIdentity).toBe("matched");
    expect(f.detailGapSharePercent).toBeNull();
  });

  it.each(["complete", "partial", "unavailable"] as const)("omitted details remain unresolved with source state %s", state => {
    const s = one(); s.details = { state, records: [] };
    const r = assessIssueEventDetail(s, now);
    expect(r.kind).toBe("not_scored");
    const f = findings(s);
    expect(f.events.records[0]).toMatchObject({ detailIndex: null, resolution: state === "unavailable" ? "source_unavailable" : "not_supplied", detailState: "unknown" });
    expect(f.details).toEqual({ state, records: [] });
    expect(f.coverage).toEqual({ state: "partial", determinateEventFraction: 0 });
  });

  it("keeps explicit unknown separate from confirmed absence without a usable denominator", () => {
    const s = one(); s.details.records = [nonfound("a", "unknown")];
    const f = findings(s);
    expect(f.events.records[0]!.resolution).toBe("lookup_unknown");
    expect(f.details.records[0]).toMatchObject({ eventIdentity: "unknown", issueIdentity: "not_applicable", eventIndex: 0 });
    expect(f.summary).toMatchObject({ detailsAbsent: 0, determinateEvents: 0, detailsUnknown: 1 });
    expect(f.detailGapSharePercent).toBeNull();
  });

  it("preserves explicit negative observations under partial source selection", () => {
    const s = base(); s.issue.state = "partial"; s.events.state = "partial"; s.details.state = "partial";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
    expect(e.degraded[0]!.confidence_penalty).toBe(0);
    expect(e.findings.events.records[1]!.detailState).toBe("confirmed_absent");
  });

  it("keeps the main issue lookup independent of explicitly matched event detail associations", () => {
    const s = one(); s.issue.returnedAlias = "different"; s.issue.status = "resolved"; s.issue.eventCount = 999;
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.issue).toMatchObject({ identity: "mismatch", returnedAlias: "different", status: "resolved", eventCount: 999 });
    expect(e.findings.events.records[0]!.detailState).toBe("present");
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("does not turn confirmed main-issue absence into missing event detail", () => {
    const s = one(); s.issue = { state: "complete", outcome: "confirmed_absent", returnedAlias: null, status: "unknown", eventCount: null };
    const e = scored(s);
    expect(e.findings.issue.identity).toBe("confirmed_absent");
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.coverage.state).toBe("complete");
  });

  it("retains unused details and counts usage by requested key even for absent or mismatched identities", () => {
    const s = base(); s.details.records[1]!.returnedAlias = "b"; s.details.records.push(found("z"));
    const f = findings(s);
    expect(f.summary).toEqual({ selectedEvents: 2, detailsPresent: 0, detailsAbsent: 1, detailsUnknown: 1, determinateEvents: 1, suppliedDetails: 3, usedDetails: 2, unusedDetails: 1 });
    expect(f.detailGapSharePercent).toBe(100);
    expect(f.events.records[0]!.resolution).toBe("event_identity_mismatch");
    expect(f.events.records[1]!.resolution).toBe("confirmed_absent");
    expect(f.details.records[2]).toMatchObject({ requestedAlias: "z", eventIndex: null, eventIdentity: "matched", issueIdentity: "matched" });
  });

  it.each(["unknown", "mismatch", "metadata"] as const)("unused detail %s still degrades independent metadata quality", variant => {
    const s = one(); const d = variant === "unknown" ? nonfound("z", "unknown") : found("z");
    if (variant === "mismatch") d.returnedAlias = "other";
    if (variant === "metadata") d.inAppFrames = null;
    s.details.records.push(d);
    const e = scored(s);
    expect(e.findings.details.records).toHaveLength(2);
    expect(e.findings.details.records[1]!.eventIndex).toBeNull();
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("retains zero counts and confirmed-absent contexts without treating them as unknown", () => {
    const s = one(); const d = s.details.records[0]!;
    d.exception = { state: "confirmed_absent", typeAlias: null }; d.inAppFrames = 0; d.breadcrumbs = 0;
    const e = scored(s);
    expect(e.findings.coverage.state).toBe("complete");
    expect(e.findings.details.records[0]).toMatchObject({ exception: { state: "confirmed_absent", typeAlias: null }, inAppFrames: 0, breadcrumbs: 0, requestContext: "confirmed_absent", userContext: "confirmed_absent" });
    d.inAppFrames = null;
    expect(scored(s).findings.coverage.state).toBe("partial");
  });

  it("unknown diagnostic metadata does not erase identity-matched detail availability", () => {
    const s = one(); const d = s.details.records[0]!;
    d.exception = { state: "unknown", typeAlias: null }; d.inAppFrames = null; d.breadcrumbs = null; d.requestContext = "unknown"; d.userContext = "unknown";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.events.records[0]!.detailState).toBe("present");
    expect(e.findings.coverage.state).toBe("partial");
  });

  it.each([null, 901, 1100])("preserves signed timestamps and independent quality for detail time %s", occurredAt => {
    const s = one(); s.details.records[0]!.occurredAt = occurredAt;
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.events.records[0]).toMatchObject({ detailState: "present", timestampComparison: occurredAt === null ? "unknown" : "different", timestampDeltaSeconds: occurredAt === null ? null : occurredAt - 900 });
    expect(e.findings.details.records[0]!.occurredOffsetSeconds).toBe(occurredAt === null ? null : occurredAt - 1000);
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("preserves selected unknown and future metadata without changing detail presence", () => {
    const s = one(); s.events.records[0]!.occurredAt = null; s.events.records[0]!.platformAlias = null;
    let e = scored(s);
    expect(e.findings.events.records[0]).toMatchObject({ occurredAt: null, platformAlias: null, detailState: "present", occurredOffsetSeconds: null, timestampComparison: "unknown", timestampDeltaSeconds: null });
    expect(e.findings.coverage.state).toBe("partial");
    s.events.records[0]!.occurredAt = 1100; s.details.records[0]!.occurredAt = 1100;
    e = scored(s);
    expect(e.findings.events.records[0]).toMatchObject({ occurredOffsetSeconds: 100, timestampComparison: "same", timestampDeltaSeconds: 0 });
    expect(e.findings.coverage.state).toBe("partial");
  });

  it("bounds signed offsets at both epoch extremes", () => {
    const s = one(); s.capturedAt = 1; s.events.records[0]!.occurredAt = 4_102_444_800; s.details.records[0]!.occurredAt = 1;
    const f = scored(s).findings;
    expect(f.events.records[0]).toMatchObject({ occurredOffsetSeconds: 4_102_444_799, timestampDeltaSeconds: -4_102_444_799 });
    expect(f.details.records[0]!.occurredOffsetSeconds).toBe(0);
  });

  it("retains complete unscored evidence including unused known and unknown details", () => {
    const s = base(); s.details.records = [{ ...found("a"), returnedAlias: "wrong" }, nonfound("b", "unknown"), found("z")];
    const r = assessIssueEventDetail(s, now);
    expect(r.kind).toBe("not_scored");
    if (r.kind !== "not_scored") throw Error("Expected unscored");
    expect(r.reason).toBe("insufficient_evidence");
    expect(r.findings.events.records).toHaveLength(2);
    expect(r.findings.details.records).toHaveLength(3);
    expect(r.findings.summary).toEqual({ selectedEvents: 2, detailsPresent: 0, detailsAbsent: 0, detailsUnknown: 2, determinateEvents: 0, suppliedDetails: 3, usedDetails: 2, unusedDetails: 1 });
    expect(r.findings.coverage).toEqual({ state: "partial", determinateEventFraction: 0 });
    expect(r.findings.detailGapSharePercent).toBeNull();
    expect(r.findings.details.records[2]).toMatchObject({ ...found("z"), eventIndex: null });
    expect(IssueEventDetailFindings.safeParse(r.findings).success).toBe(true);
  });

  it.each(["complete", "partial", "unavailable"] as const)("empty %s selection has null coverage and preserves unused detail evidence", state => {
    const s = one(); s.events = { state, records: [] };
    const r = assessIssueEventDetail(s, now);
    expect(r.kind).toBe("not_scored");
    const f = findings(s);
    expect(f.events).toEqual({ state, records: [] });
    expect(f.coverage.determinateEventFraction).toBeNull();
    expect(f.summary).toMatchObject({ selectedEvents: 0, suppliedDetails: 1, usedDetails: 0, unusedDetails: 1 });
    expect(f.details.records[0]).toMatchObject({ ...found("a"), eventIndex: null });
  });

  it("rejects unavailable sources containing observations and unavailable known issue lookup", () => {
    const s = base();
    for (const source of ["events", "details"] as const) expect(IssueEventDetailInput.safeParse({ ...s, [source]: { ...s[source], state: "unavailable" } }).success).toBe(false);
    expect(IssueEventDetailInput.safeParse({ ...s, issue: { ...s.issue, state: "unavailable" } }).success).toBe(false);
    s.issue = { state: "unavailable", outcome: "unknown", returnedAlias: null, status: "unknown", eventCount: null };
    expect(IssueEventDetailInput.safeParse(s).success).toBe(true);
  });

  it("requires found identities and coherent nonfound metadata without coercion", () => {
    const s = one(); const d = s.details.records[0]!;
    for (const invalid of [
      { ...s, issue: { ...s.issue, returnedAlias: null } },
      { ...s, issue: { ...s.issue, outcome: "unknown" } },
      { ...s, details: { ...s.details, records: [{ ...d, returnedAlias: null }] } },
      { ...s, details: { ...s.details, records: [{ ...d, outcome: "confirmed_absent" }] } },
      { ...s, details: { ...s.details, records: [{ ...d, exception: { state: "confirmed_absent", typeAlias: "type" } }] } },
      { ...s, details: { ...s.details, records: [{ ...nonfound("a", "unknown"), breadcrumbs: 0 }] } },
      { ...s, details: { ...s.details, records: [{ ...nonfound("a", "confirmed_absent"), exception: { state: "confirmed_absent", typeAlias: null } }] } },
      { ...s, capturedAt: "1000" },
      { ...s, issue: { ...s.issue, eventCount: "25" } },
      { ...s, details: { ...s.details, records: [{ ...d, inAppFrames: true }] } },
    ]) expect(IssueEventDetailInput.safeParse(invalid).success).toBe(false);
  });

  it("rejects duplicate keys, unsupported bounds, missing required metadata and raw fields", () => {
    const s = one(); const d = s.details.records[0]!;
    for (const invalid of [
      { ...s, events: { ...s.events, records: [s.events.records[0], s.events.records[0]] } },
      { ...s, details: { ...s.details, records: [d, d] } },
      { ...s, events: { ...s.events, records: Array.from({ length: 9 }, (_, i) => ({ ...s.events.records[0], eventAlias: "e" + i })) } },
      { ...s, details: { ...s.details, records: Array.from({ length: 9 }, (_, i) => found("e" + i)) } },
      { ...s, issueAlias: "x".repeat(49) }, { ...s, scopeAlias: "bad alias" },
      { ...s, capturedAt: 0 }, { ...s, capturedAt: 4_102_444_801 },
      { ...s, issue: { ...s.issue, eventCount: -1 } }, { ...s, issue: { ...s.issue, eventCount: 1_000_001 } },
      { ...s, details: { ...s.details, records: [{ ...d, breadcrumbs: 0.5 }] } },
      { ...s, details: { ...s.details, records: [{ requestedAlias: "a", outcome: "unknown" }] } },
    ]) expect(IssueEventDetailInput.safeParse(invalid).success).toBe(false);
    for (const field of ["eventID", "issue_id", "url", "email", "headers", "frames", "vars", "payload", "token"]) {
      for (const invalid of [
        { ...s, [field]: "unsupported" },
        { ...s, issue: { ...s.issue, [field]: "unsupported" } },
        { ...s, events: { ...s.events, [field]: "unsupported" } },
        { ...s, events: { ...s.events, records: [{ ...s.events.records[0], [field]: "unsupported" }] } },
        { ...s, details: { ...s.details, records: [{ ...d, [field]: "unsupported" }] } },
        { ...s, details: { ...s.details, records: [{ ...d, exception: { ...d.exception, [field]: "unsupported" } }] } },
      ]) expect(IssueEventDetailInput.safeParse(invalid).success).toBe(false);
    }
  });

  it("rejects tampered derived identities, indexes, ordering, counts, offsets, ratios and quality", () => {
    const original = expected();
    const mutations: Array<(f: typeof original) => void> = [
      f => { f.issue.identity = "mismatch"; },
      f => { f.events.records[0]!.resolution = "confirmed_absent"; },
      f => { f.events.records[0]!.detailIndex = 1; },
      f => { f.events.records[0]!.timestampComparison = "different"; },
      f => { f.events.records[0]!.timestampDeltaSeconds = 1; },
      f => { f.events.records[0]!.occurredOffsetSeconds = 100; },
      f => { f.details.records[0]!.eventIndex = 1; },
      f => { f.details.records[0]!.eventIdentity = "mismatch"; },
      f => { f.details.records[1]!.issueIdentity = "matched"; },
      f => { f.details.records[0]!.occurredOffsetSeconds = 100; },
      f => { f.coverage.state = "partial"; },
      f => { f.coverage.determinateEventFraction = 0.5; },
      f => { f.detailGapSharePercent = 0; },
      f => { f.events.records.reverse(); }, f => { f.details.records.reverse(); },
    ];
    for (const key of Object.keys(original.summary) as (keyof typeof original.summary)[]) mutations.push(f => { f.summary[key] += 1; });
    for (const mutate of mutations) {
      const f = structuredClone(original); mutate(f);
      expect(IssueEventDetailFindings.safeParse(f).success).toBe(false);
    }
    expect(expected()).toEqual(original);
    expect(IssueEventDetailFindings.safeParse({ ...original, hidden: true }).success).toBe(false);
  });

  it("is permutation-invariant without mutating supplied arrays or depending on report time", () => {
    const s = base(); const before = JSON.stringify(s); const first = scored(s);
    const reordered = { ...s, events: { ...s.events, records: [...s.events.records].reverse() }, details: { ...s.details, records: [...s.details.records].reverse() } };
    expect(scored(reordered)).toEqual(first);
    expect(JSON.stringify(s)).toBe(before);
    const later = assessIssueEventDetail(s, () => new Date("2027-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored");
    expect(later.envelope.findings).toEqual(first.findings);
    expect(later.envelope.decision).toEqual(first.decision);
    expect(later.envelope.generated_at).not.toBe(first.generated_at);
  });

  it("retains maximum-cardinality observations and diagnostic metadata under the unchanged canonical cap", () => {
    const alias = (prefix: string, i: number) => prefix + String(i).padStart(2, "0") + "x".repeat(45);
    const input: Input = {
      scopeAlias: "s".repeat(48), issueAlias: "i".repeat(48), capturedAt: 1, basis: "supplied_issue_event_detail_evidence",
      issue: { state: "partial", outcome: "found", returnedAlias: "i".repeat(48), status: "reprocessing", eventCount: 1_000_000 },
      events: { state: "partial", records: Array.from({ length: 8 }, (_, i) => ({ eventAlias: alias("e", i), occurredAt: 1, platformAlias: "p".repeat(48) })) },
      details: { state: "partial", records: Array.from({ length: 8 }, (_, i) => ({ ...found(alias("e", i)), issueAlias: "i".repeat(48), occurredAt: 4_102_444_800, exception: { state: "present", typeAlias: "t".repeat(48) }, inAppFrames: 1_000_000, breadcrumbs: 1_000_000 })) },
    };
    const dense = scored(input);
    const sparseInput = structuredClone(input);
    sparseInput.details.records = [nonfound(alias("e", 0), "confirmed_absent"), ...input.details.records.slice(1).map((r, i) => ({ ...r, requestedAlias: alias("z", i), returnedAlias: alias("z", i) }))];
    const sparse = scored(sparseInput);
    const mixedInput = structuredClone(input);
    mixedInput.details.records[1] = nonfound(alias("e", 1), "confirmed_absent");
    mixedInput.details.records[2] = nonfound(alias("e", 2), "unknown");
    mixedInput.details.records[3]!.returnedAlias = alias("w", 3);
    mixedInput.details.records[4]!.issueAlias = "w".repeat(48);
    mixedInput.details.records[5]!.issueAlias = null;
    mixedInput.details.records[6]!.requestedAlias = alias("z", 6);
    mixedInput.details.records[6]!.returnedAlias = alias("z", 6);
    const mixed = scored(mixedInput);
    const unknownInput = structuredClone(input);
    unknownInput.details.records.forEach(r => { r.issueAlias = null; });
    const unscored = assessIssueEventDetail(unknownInput, now);
    if (unscored.kind !== "not_scored") throw Error("Expected complete unscored evidence");
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
    const sizes = [dense, sparse, mixed].map(e => {
      const checked = prepareQualifiedEnvelope(TOOL, e, IssueEventDetailFindings);
      if (!checked.ok) throw Error(checked.reason);
      expect(e.findings.events.records).toHaveLength(8);
      expect(e.findings.details.records).toHaveLength(8);
      return checked.utf8Bytes;
    });
    const unscoredBytes = bytes({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings });
    expect(unscored.findings.events.records).toHaveLength(8);
    expect(unscored.findings.details.records).toHaveLength(8);
    expect(unscored.findings.summary).toMatchObject({ detailsUnknown: 8, determinateEvents: 0, suppliedDetails: 8, usedDetails: 8 });
    expect(dense.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(sparse.decision).toMatchObject({ score: 100, confidence: 0.125 });
    expect(mixed.decision).toMatchObject({ score: 33.33, confidence: 0.375 });
    for (const size of [...sizes, unscoredBytes]) expect(size).toBeLessThan(20_000);
    console.info("HUGR_ISSUE_EVENT_DETAIL_BOUND " + JSON.stringify({
      tool: TOOL, events: 8, details: 8, aliasLength: 48, inputBytes: bytes(input),
      denseBytes: sizes[0], sparseBytes: sizes[1], mixedBytes: sizes[2], unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
