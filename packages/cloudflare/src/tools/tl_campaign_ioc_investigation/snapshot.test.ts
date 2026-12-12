import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import { TOOL, CampaignIndicatorIssueInput, CampaignIndicatorIssueFindings, assessCampaignIndicatorIssue } from "./snapshot.js";

type Input = z.infer<typeof CampaignIndicatorIssueInput>;
type Findings = z.infer<typeof CampaignIndicatorIssueFindings>;
type Indicator = Input["indicators"]["records"][number];
type Issue = Input["issues"]["records"][number];
const now = () => new Date("2026-01-01T00:00:00Z");
const bytes = (x: unknown) => Buffer.byteLength(JSON.stringify(x), "utf8");
const present = (alias: string): Issue["domainReference"] => ({ state: "present", alias });
const absent = (): Issue["domainReference"] => ({ state: "confirmed_absent", alias: null });
const unknown = (): Issue["domainReference"] => ({ state: "unknown", alias: null });
const selected = (): Indicator["eventReferences"] => ({ state: "complete", records: [{ datasetAlias: "data", eventAlias: "event" }] });
const single = (): Input => ({
  scopeAlias: "scope", accountAlias: "acct", datasetAlias: "data", eventAlias: "event", capturedAt: 1000,
  basis: "supplied_campaign_indicator_issue_references",
  indicators: { state: "complete", accountAlias: "acct", records: [
    { alias: "a_domain", kind: "domain", valueAlias: "x", eventReferences: selected(), updatedAt: 900 },
  ] },
  issues: { state: "complete", accountAlias: "acct", records: [
    { alias: "a_issue", domainReference: present("x"), addressReference: absent(), severity: "low", resolution: "open", observedAt: 950 },
  ] },
});
const base = (): Input => ({
  ...single(),
  indicators: { state: "complete", accountAlias: "acct", records: [
    { alias: "b_address", kind: "address", valueAlias: "p", eventReferences: selected(), updatedAt: 1100 },
    { alias: "d_other", kind: "other", valueAlias: "w", eventReferences: { state: "complete", records: [] }, updatedAt: 800 },
    { alias: "c_domain", kind: "domain", valueAlias: "z", eventReferences: selected(), updatedAt: null },
    { alias: "a_domain", kind: "domain", valueAlias: "x", eventReferences: { state: "complete", records: [
      { datasetAlias: "zdata", eventAlias: "event" }, { datasetAlias: "data", eventAlias: "event" },
    ] }, updatedAt: 900 },
  ] },
  issues: { state: "complete", accountAlias: "acct", records: [
    { alias: "b_issue", domainReference: present("y"), addressReference: present("p"), severity: "unknown", resolution: "resolved", observedAt: 1200 },
    { alias: "c_issue", domainReference: absent(), addressReference: unknown(), severity: "other", resolution: "other", observedAt: null },
    { alias: "a_issue", domainReference: present("x"), addressReference: absent(), severity: "critical", resolution: "open", observedAt: 900 },
  ] },
});
// Complete manually authored expected observations and derived facts.
const expected = (): Findings => ({
  scopeAlias: "scope", accountAlias: "acct", datasetAlias: "data", eventAlias: "event", capturedAt: 1000,
  basis: "supplied_campaign_indicator_issue_references",
  indicators: { state: "complete", accountAlias: "acct", records: [
    { alias: "a_domain", kind: "domain", valueAlias: "x", eventReferences: { state: "complete", records: [
      { datasetAlias: "data", eventAlias: "event" }, { datasetAlias: "zdata", eventAlias: "event" },
    ] }, updatedAt: 900, updatedAgeSeconds: 100, campaignMembership: "referenced", campaignReason: "explicit_reference",
    matchingIssueIndexes: [0], unresolvedIssueIndexes: [], association: "matched", reason: "literal_reference" },
    { alias: "b_address", kind: "address", valueAlias: "p", eventReferences: selected(), updatedAt: 1100, updatedAgeSeconds: -100,
      campaignMembership: "referenced", campaignReason: "explicit_reference", matchingIssueIndexes: [1], unresolvedIssueIndexes: [2], association: "matched", reason: "literal_reference" },
    { alias: "c_domain", kind: "domain", valueAlias: "z", eventReferences: selected(), updatedAt: null, updatedAgeSeconds: null,
      campaignMembership: "referenced", campaignReason: "explicit_reference", matchingIssueIndexes: [], unresolvedIssueIndexes: [], association: "unmatched", reason: "complete_without_reference" },
    { alias: "d_other", kind: "other", valueAlias: "w", eventReferences: { state: "complete", records: [] }, updatedAt: 800, updatedAgeSeconds: 200,
      campaignMembership: "not_referenced", campaignReason: "complete_without_reference", matchingIssueIndexes: [], unresolvedIssueIndexes: [0, 1, 2], association: "not_in_campaign", reason: "outside_selected_campaign" },
  ], scopeIdentity: "matched" },
  issues: { state: "complete", accountAlias: "acct", records: [
    { alias: "a_issue", domainReference: present("x"), addressReference: absent(), severity: "critical", resolution: "open", observedAt: 900,
      observedAgeSeconds: 100, matchingIndicatorIndexes: [0], unresolvedIndicatorIndexes: [3] },
    { alias: "b_issue", domainReference: present("y"), addressReference: present("p"), severity: "unknown", resolution: "resolved", observedAt: 1200,
      observedAgeSeconds: -200, matchingIndicatorIndexes: [1], unresolvedIndicatorIndexes: [3] },
    { alias: "c_issue", domainReference: absent(), addressReference: unknown(), severity: "other", resolution: "other", observedAt: null,
      observedAgeSeconds: null, matchingIndicatorIndexes: [], unresolvedIndicatorIndexes: [1, 3] },
  ], scopeIdentity: "matched" },
  summary: { indicators: 4, campaignReferencedIndicators: 3, campaignUnreferencedIndicators: 1, campaignUnknownIndicators: 0,
    matchedIndicators: 2, unmatchedIndicators: 1, unresolvedIndicators: 0, excludedIndicators: 1, issues: 3,
    rawMatchingPairs: 2, rawUnresolvedPairs: 4, rawNonmatchingPairs: 6, issuesWithLiteralMatches: 2,
    severityCounts: { critical: 1, high: 0, medium: 0, low: 0, other: 1, unknown: 1 },
    resolutionCounts: { open: 1, resolved: 1, other: 1, unknown: 0 } },
  matchingIndicatorSharePercent: 66.67, associationCoverage: 1, dataQuality: "partial",
});
function findings(input: unknown): Findings {
  const r = assessCampaignIndicatorIssue(input, now);
  return r.kind === "validated_candidate" ? r.envelope.findings : r.findings;
}
function scored(input: unknown = single()) {
  const r = assessCampaignIndicatorIssue(input, now);
  if (r.kind !== "validated_candidate") throw Error("Expected determinate association");
  const p = prepareQualifiedEnvelope(TOOL, r.envelope, CampaignIndicatorIssueFindings);
  if (!p.ok) throw Error(p.reason);
  expect(p.envelope).toEqual(r.envelope);
  return r.envelope;
}
function unscored(input: unknown) {
  const r = assessCampaignIndicatorIssue(input, now);
  expect(r.kind).toBe("not_scored");
  if (r.kind !== "not_scored") throw Error("Expected complete unscored findings");
  expect(CampaignIndicatorIssueFindings.safeParse(r.findings).success).toBe(true);
  return r.findings;
}

describe(TOOL, () => {
  it("matches complete handwritten findings, preserving both directions and independent context", () => {
    const e = scored(base());
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 1, verdict: "partial_campaign_indicator_associations" });
    expect(e.decision.counts).toMatchObject({ indicators: 4, matchedIndicators: 2, unmatchedIndicators: 1, rawMatchingPairs: 2 });
    expect(e.decision.counts).not.toHaveProperty("severityCounts");
  });
  it("uses shared offline envelope defaults without affected resources or actions", () => {
    const e = scored();
    expect(e.decision).toMatchObject({ score: 100, confidence: 1, verdict: "observed_campaign_indicator_associations" });
    expect(e.onset).toMatchObject({ detected: false, first_breach_at: null, ongoing: false });
    expect(e.memory).toMatchObject({ store: "disabled", persisted: false });
    expect(e.impact).toMatchObject({ affected_count: 0, affected_resources: [], estimated_cost_usd: null });
    expect(e.next_actions).toEqual([]);
    expect(e.degraded).toEqual([]);
    expect(e.join.sources.map(r => r.status)).toEqual(["ok", "ok"]);
  });
  it("requires the complete dataset/event pair instead of event alias alone", () => {
    const s = single(); s.indicators.records[0]!.eventReferences.records[0]!.datasetAlias = "other_dataset";
    const f = unscored(s);
    expect(f.indicators.records[0]).toMatchObject({ campaignMembership: "not_referenced", association: "not_in_campaign", matchingIssueIndexes: [0] });
    expect(f.associationCoverage).toBeNull();
  });
  it("retains a positive campaign reference under partial selection", () => {
    const s = single(); s.indicators.state = "partial"; s.indicators.records[0]!.eventReferences.state = "partial";
    expect(scored(s).findings).toMatchObject({ matchingIndicatorSharePercent: 100, associationCoverage: 1, dataQuality: "partial" });
  });
  it.each(["partial", "unavailable"] as const)("keeps omitted campaign membership unknown for %s reference lists", state => {
    const s = single(); s.indicators.records[0]!.eventReferences = { state, records: [] };
    const f = unscored(s);
    expect(f.indicators.records[0]).toMatchObject({ campaignMembership: "unknown", campaignReason: state === "partial" ? "references_partial" : "references_unavailable",
      matchingIssueIndexes: [0], association: "unknown", reason: "campaign_membership_unknown" });
    expect(f.associationCoverage).toBe(0);
  });
  const branches: Array<{ name: string; change: (s: Input) => void; association: string; reason: string }> = [
    { name: "indicator account mismatch", change: s => { s.indicators.accountAlias = "wrong"; s.issues.accountAlias = null; }, association: "unknown", reason: "indicator_scope_mismatch" },
    { name: "indicator account unknown", change: s => { s.indicators.accountAlias = null; s.indicators.records[0]!.eventReferences.records = []; }, association: "unknown", reason: "indicator_scope_unknown" },
    { name: "outside selected campaign", change: s => { s.indicators.records[0]!.eventReferences.records = []; s.indicators.records[0]!.kind = "other"; }, association: "not_in_campaign", reason: "outside_selected_campaign" },
    { name: "membership unknown", change: s => { s.indicators.records[0]!.eventReferences = { state: "partial", records: [] }; s.indicators.records[0]!.kind = "other"; }, association: "unknown", reason: "campaign_membership_unknown" },
    { name: "unsupported kind", change: s => { s.indicators.records[0]!.kind = "other"; s.issues = { state: "unavailable", accountAlias: null, records: [] }; }, association: "unknown", reason: "unsupported_indicator_kind" },
    { name: "unknown kind", change: s => { s.indicators.records[0]!.kind = "unknown"; }, association: "unknown", reason: "indicator_kind_unknown" },
    { name: "unavailable issues", change: s => { s.issues = { state: "unavailable", accountAlias: null, records: [] }; }, association: "unknown", reason: "issue_source_unavailable" },
    { name: "issue account mismatch", change: s => { s.issues.accountAlias = "wrong"; }, association: "unknown", reason: "issue_scope_mismatch" },
    { name: "issue account unknown", change: s => { s.issues.accountAlias = null; }, association: "unknown", reason: "issue_scope_unknown" },
    { name: "positive literal witness", change: s => { s.issues.state = "partial"; }, association: "matched", reason: "literal_reference" },
    { name: "unresolved issue reference", change: s => { s.issues.records[0]!.domainReference = unknown(); s.issues.state = "partial"; }, association: "unknown", reason: "unresolved_issue_references" },
    { name: "partial without witness", change: s => { s.issues.state = "partial"; s.issues.records[0]!.domainReference = present("different"); }, association: "unknown", reason: "partial_without_reference" },
    { name: "complete without witness", change: s => { s.issues.records[0]!.domainReference = present("different"); }, association: "unmatched", reason: "complete_without_reference" },
  ];
  it.each(branches)("honors primary precedence: $name", ({ change, association, reason }) => {
    const s = single(); change(s);
    expect(findings(s).indicators.records[0]).toMatchObject({ association, reason });
  });
  it("retains raw memberships, references and metadata when source scope blocks all scoring", () => {
    const s = base(); s.indicators.accountAlias = "wrong";
    const f = unscored(s);
    expect(f.summary).toMatchObject({ campaignReferencedIndicators: 3, campaignUnreferencedIndicators: 1, unresolvedIndicators: 4,
      excludedIndicators: 0, rawMatchingPairs: 2, rawUnresolvedPairs: 4, rawNonmatchingPairs: 6 });
    expect(f.issues.records).toEqual(expected().issues.records);
    expect(f.indicators.records.map(r => [r.matchingIssueIndexes, r.unresolvedIssueIndexes])).toEqual(expected().indicators.records.map(r => [r.matchingIssueIndexes, r.unresolvedIssueIndexes]));
    expect(f.associationCoverage).toBe(0);
  });
  it("keeps domain and address aliases in separate comparison kinds", () => {
    const s = single(); s.issues.records[0]!.domainReference = present("other"); s.issues.records[0]!.addressReference = present("x");
    expect(scored(s).decision.score).toBe(0);
    s.indicators.records[0]!.kind = "address";
    expect(scored(s).decision.score).toBe(100);
  });
  it("uses exact case-sensitive aliases and does not normalize them", () => {
    const s = single(); s.issues.records[0]!.domainReference = present("X");
    expect(findings(s).summary).toMatchObject({ rawMatchingPairs: 0, rawNonmatchingPairs: 1, unmatchedIndicators: 1 });
  });
  it("preserves the full negative complement of the bounded raw pair domain", () => {
    const f = findings(base());
    const negatives = f.indicators.records.map(r => f.issues.records.flatMap((_, i) => r.matchingIssueIndexes.includes(i) || r.unresolvedIssueIndexes.includes(i) ? [] : [i]));
    expect(negatives).toEqual([[1, 2], [0], [0, 1, 2], []]);
    expect(negatives.reduce((n, r) => n + r.length, 0)).toBe(6);
  });
  it("allows explicit absence to decide a false pair with an unknown indicator value", () => {
    const s = single(); s.indicators.records[0]!.valueAlias = null; s.issues.records[0]!.domainReference = absent();
    const f = scored(s).findings;
    expect(f).toMatchObject({ matchingIndicatorSharePercent: 0, associationCoverage: 1, dataQuality: "partial" });
    expect(f.summary).toMatchObject({ rawNonmatchingPairs: 1, rawUnresolvedPairs: 0, unmatchedIndicators: 1 });
  });
  it("keeps unknown value versus a present reference unresolved", () => {
    const s = single(); s.indicators.records[0]!.valueAlias = null;
    expect(unscored(s).summary).toMatchObject({ rawUnresolvedPairs: 1, unresolvedIndicators: 1 });
  });
  it("retains a positive witness even when another issue reference is unknown", () => {
    const s = single(); s.issues.state = "partial"; s.issues.records.push({ ...s.issues.records[0]!, alias: "b_issue", domainReference: unknown() });
    const f = scored(s).findings;
    expect(f.indicators.records[0]).toMatchObject({ matchingIssueIndexes: [0], unresolvedIssueIndexes: [1], association: "matched" });
    expect(f.matchingIndicatorSharePercent).toBe(100);
  });
  it("distinguishes complete empty issues from unavailable and partial empty selections", () => {
    const s = single(); s.issues.records = []; s.indicators.records[0]!.valueAlias = null;
    expect(scored(s).findings).toMatchObject({ matchingIndicatorSharePercent: 0, associationCoverage: 1, summary: { unmatchedIndicators: 1 } });
    s.issues.state = "partial"; expect(unscored(s).indicators.records[0]!.reason).toBe("partial_without_reference");
    s.issues = { state: "unavailable", accountAlias: null, records: [] };
    expect(unscored(s).indicators.records[0]!.reason).toBe("issue_source_unavailable");
  });
  it("counts indicator observations rather than matching issue rows", () => {
    const s = single(); s.issues.records.push({ ...s.issues.records[0]!, alias: "b_issue" });
    const f = scored(s).findings;
    expect(f.summary).toMatchObject({ matchedIndicators: 1, rawMatchingPairs: 2, issuesWithLiteralMatches: 2 });
    expect(f.matchingIndicatorSharePercent).toBe(100);
  });
  it("preserves duplicate values under distinct indicator identities", () => {
    const s = single(); s.indicators.records.push({ ...s.indicators.records[0]!, alias: "b_domain" });
    const f = scored(s).findings;
    expect(f.summary).toMatchObject({ indicators: 2, matchedIndicators: 2, rawMatchingPairs: 2 });
    expect(f.issues.records[0]!.matchingIndicatorIndexes).toEqual([0, 1]);
  });
  it("uses potential campaign rows for coverage while excluding complete nonmembers", () => {
    const s = single(); s.indicators.records.push(
      { ...s.indicators.records[0]!, alias: "b_unknown", eventReferences: { state: "partial", records: [] } },
      { ...s.indicators.records[0]!, alias: "c_excluded", eventReferences: { state: "complete", records: [] } },
    );
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 100, confidence: 0.5 });
    expect(e.findings.summary).toMatchObject({ matchedIndicators: 1, unresolvedIndicators: 1, excludedIndicators: 1 });
  });
  it("retains signed future and missing timestamps independently of associations", () => {
    const f = findings(base());
    expect(f.indicators.records.map(r => r.updatedAgeSeconds)).toEqual([100, -100, null, 200]);
    expect(f.issues.records.map(r => r.observedAgeSeconds)).toEqual([100, -200, null]);
    const s = single(); s.indicators.records[0]!.updatedAt = 1200; s.issues.records[0]!.observedAt = 1300;
    expect(scored(s).findings.dataQuality).toBe("complete");
  });
  it("retains explicit other labels without inventing severity or resolution values", () => {
    const s = single(); s.issues.records[0]!.severity = "other"; s.issues.records[0]!.resolution = "other";
    expect(scored(s).findings).toMatchObject({ dataQuality: "complete", summary: { severityCounts: { other: 1 }, resolutionCounts: { other: 1 } } });
  });
  it("can have full numerical coverage while metadata is degraded", () => {
    const s = single(); s.indicators.records[0]!.updatedAt = null;
    const e = scored(s); expect(e.decision.confidence).toBe(1); expect(e.findings.dataQuality).toBe("partial");
    expect(e.join.sources.map(r => r.status)).toEqual(["degraded", "ok"]);
  });
  it("keeps empty and wholly unavailable observations unscored with distinct quality", () => {
    const empty = single(); empty.indicators.records = []; empty.issues.records = [];
    expect(unscored(empty)).toMatchObject({ dataQuality: "complete", matchingIndicatorSharePercent: null, associationCoverage: null });
    const unavailable = single(); unavailable.indicators = { state: "unavailable", accountAlias: null, records: [] }; unavailable.issues = { state: "unavailable", accountAlias: null, records: [] };
    expect(unscored(unavailable)).toMatchObject({ dataQuality: "unavailable", summary: { indicators: 0, issues: 0 } });
  });
  it("normalizes only ordering and preserves byte-equivalent findings under permutations", () => {
    const s = base(); s.indicators.records.reverse(); s.issues.records.reverse();
    for (const row of s.indicators.records) row.eventReferences.records.reverse();
    expect(findings(s)).toEqual(expected());
  });
  it("rejects duplicate aliases and event tuples", () => {
    const cases = [single(), single(), single()];
    cases[0]!.indicators.records.push(structuredClone(cases[0]!.indicators.records[0]!));
    cases[1]!.issues.records.push(structuredClone(cases[1]!.issues.records[0]!));
    cases[2]!.indicators.records[0]!.eventReferences.records.push({ datasetAlias: "data", eventAlias: "event" });
    for (const s of cases) expect(CampaignIndicatorIssueInput.safeParse(s).success).toBe(false);
  });
  it("rejects inconsistent absence and unavailable collection assertions", () => {
    const mutations: Array<(s: Input) => void> = [
      s => { s.indicators.state = "unavailable"; }, s => { s.issues.state = "unavailable"; },
      s => { s.indicators.records = []; s.indicators.state = "unavailable"; },
      s => { s.indicators.records[0]!.eventReferences.state = "unavailable"; },
      s => { s.issues.records[0]!.domainReference = { state: "present", alias: null }; },
      s => { s.issues.records[0]!.domainReference = { state: "unknown", alias: "unexpected" }; },
      s => { s.issues.records[0]!.addressReference = { state: "confirmed_absent", alias: "unexpected" }; },
    ];
    for (const change of mutations) { const s = single(); change(s); expect(CampaignIndicatorIssueInput.safeParse(s).success).toBe(false); }
  });
  it("rejects oversize, malformed and unsupported inputs before analysis", () => {
    const cases: unknown[] = [{ ...single(), payload: "unsupported" }];
    const many = single(); many.indicators.records = Array.from({ length: 9 }, (_, i) => ({ ...many.indicators.records[0]!, alias: `i_${i}` })); cases.push(many);
    const issues = single(); issues.issues.records = Array.from({ length: 9 }, (_, i) => ({ ...issues.issues.records[0]!, alias: `i_${i}` })); cases.push(issues);
    const refs = single(); refs.indicators.records[0]!.eventReferences.records = Array.from({ length: 5 }, (_, i) => ({ datasetAlias: "data", eventAlias: `e_${i}` })); cases.push(refs);
    const long = single(); long.accountAlias = "x".repeat(49); cases.push(long);
    const url = single(); url.indicators.records[0]!.valueAlias = "https://example.invalid/"; cases.push(url);
    const lowTime = single(); lowTime.capturedAt = 0; cases.push(lowTime);
    const floatTime = single(); floatTime.capturedAt = 1.5; cases.push(floatTime);
    const bigTime = single(); bigTime.capturedAt = 4_102_444_801; cases.push(bigTime);
    for (const s of cases) expect(() => assessCampaignIndicatorIssue(s, now)).toThrow();
  });
  it("rejects tampered relationships, scope, summaries, ordering and metrics", () => {
    const mutations: Array<(f: Findings) => void> = [
      f => { f.indicators.scopeIdentity = "unknown"; }, f => { f.issues.scopeIdentity = "mismatch"; },
      f => { f.indicators.records.reverse(); }, f => { f.issues.records.reverse(); },
      f => { f.indicators.records[0]!.eventReferences.records.reverse(); },
      f => { f.indicators.records[0]!.updatedAgeSeconds = 0; }, f => { f.issues.records[0]!.observedAgeSeconds = 0; },
      f => { f.indicators.records[0]!.campaignMembership = "unknown"; },
      f => { f.indicators.records[0]!.campaignReason = "references_partial"; },
      f => { f.indicators.records[0]!.matchingIssueIndexes = []; }, f => { f.indicators.records[1]!.unresolvedIssueIndexes = []; },
      f => { f.indicators.records[0]!.association = "unmatched"; }, f => { f.indicators.records[0]!.reason = "complete_without_reference"; },
      f => { f.issues.records[0]!.matchingIndicatorIndexes = []; }, f => { f.issues.records[2]!.unresolvedIndicatorIndexes.reverse(); },
      f => { f.summary.rawNonmatchingPairs = 0; }, f => { f.summary.campaignReferencedIndicators = 4; },
      f => { f.summary.severityCounts.unknown = 0; }, f => { f.summary.resolutionCounts.open = 0; },
      f => { f.matchingIndicatorSharePercent = 66.66; }, f => { f.associationCoverage = 0.5; }, f => { f.dataQuality = "complete"; },
    ];
    for (const change of mutations) { const f = expected(); change(f); expect(CampaignIndicatorIssueFindings.safeParse(f).success).toBe(false); }
    expect(CampaignIndicatorIssueFindings.safeParse({ ...expected(), inferredExposure: true }).success).toBe(false);
  });
  it("measures maximal bounded evidence before enforcing every publication limit", () => {
    const id = (prefix: string, n: number) => `${prefix}_${n}`.padEnd(48, "x");
    const account = id("account", 0), dataset = id("dataset", 0), event = id("event", 0), value = id("value", 0);
    const dense: Input = {
      scopeAlias: id("scope", 0), accountAlias: account, datasetAlias: dataset, eventAlias: event, capturedAt: 4_102_444_800,
      basis: "supplied_campaign_indicator_issue_references",
      indicators: { state: "complete", accountAlias: account, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("indicator", i), kind: "domain", valueAlias: value, eventReferences: { state: "complete",
          records: Array.from({ length: 4 }, (_, j) => ({ datasetAlias: id("dataset", j), eventAlias: id("event", j) })) }, updatedAt: 1,
      })) },
      issues: { state: "complete", accountAlias: account, records: Array.from({ length: 8 }, (_, i) => ({
        alias: id("issue", i), domainReference: present(value), addressReference: present(id("address", i)),
        severity: "critical", resolution: "resolved", observedAt: 1,
      })) },
    };
    const degraded = structuredClone(dense); degraded.indicators.state = "partial"; degraded.issues.state = "partial";
    for (const row of degraded.indicators.records) row.eventReferences.state = "partial";
    const sparse = structuredClone(dense); for (const row of sparse.indicators.records) row.valueAlias = id("unmatched", 0);
    const mixed = structuredClone(dense); for (const row of mixed.issues.records.slice(0, 4)) row.domainReference = unknown();
    for (const row of mixed.indicators.records.slice(0, 4)) row.valueAlias = id("unmatched", 0);
    const unscorable = structuredClone(dense); unscorable.indicators.accountAlias = id("wrong", 0);
    const inputs = [dense, degraded, sparse, mixed, unscorable], reports = inputs.map(s => assessCampaignIndicatorIssue(s, now));
    const canonical = reports.map(r => r.kind === "validated_candidate" ? r.envelope : { protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: r.findings });
    const measurement = { tool: TOOL, indicators: 8, eventReferencesPerIndicator: 4, issues: 8, pairDomain: 64, aliasLength: 48,
      inputBytes: bytes(dense), denseBytes: bytes(canonical[0]), degradedDenseBytes: bytes(canonical[1]), sparseBytes: bytes(canonical[2]),
      mixedBytes: bytes(canonical[3]), unscoredBytes: bytes(canonical[4]), providerCalls: 0, providerCallBasis: "source_review_only" };
    console.log("HUGR_CAMPAIGN_INDICATOR_ISSUE_BOUND", JSON.stringify(measurement));
    for (const [i, r] of reports.entries()) {
      expect(bytes(canonical[i])).toBeLessThanOrEqual(20_000);
      if (r.kind === "validated_candidate") expect(prepareQualifiedEnvelope(TOOL, r.envelope, CampaignIndicatorIssueFindings).ok).toBe(true);
      else expect(CampaignIndicatorIssueFindings.safeParse(r.findings).success).toBe(true);
    }
    expect(findings(dense).summary).toMatchObject({ indicators: 8, issues: 8, rawMatchingPairs: 64, matchedIndicators: 8 });
    expect(findings(mixed)).toMatchObject({ associationCoverage: 0.5, matchingIndicatorSharePercent: 100, summary: { matchedIndicators: 4, unresolvedIndicators: 4 } });
    expect(findings(unscorable).summary).toMatchObject({ rawMatchingPairs: 64, unresolvedIndicators: 8 });
  });
});
