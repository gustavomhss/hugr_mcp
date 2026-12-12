// Bounded offline reference association; no collector or exposure diagnosis.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport, type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "cf_campaign_indicator_issue_snapshot";
const nullableAlias = observationId.nullable();
const nullableTime = epochSeconds.nullable();
const reference = z.strictObject({ state: z.enum(["present", "confirmed_absent", "unknown"]), alias: nullableAlias });
const eventReference = z.strictObject({ datasetAlias: observationId, eventAlias: observationId });
const indicator = z.strictObject({
  alias: observationId, kind: z.enum(["domain", "address", "other", "unknown"]), valueAlias: nullableAlias,
  eventReferences: z.strictObject({ state: sourceState, records: z.array(eventReference).max(4) }),
  updatedAt: nullableTime,
});
const issue = z.strictObject({
  alias: observationId, domainReference: reference, addressReference: reference,
  severity: z.enum(["critical", "high", "medium", "low", "other", "unknown"]),
  resolution: z.enum(["open", "resolved", "other", "unknown"]), observedAt: nullableTime,
});
const context = {
  scopeAlias: observationId, accountAlias: observationId, datasetAlias: observationId, eventAlias: observationId,
  capturedAt: epochSeconds, basis: z.literal("supplied_campaign_indicator_issue_references"),
};
const tuple = (a: string, b: string) => `${a}\0${b}`;
export const CampaignIndicatorIssueInput = z.strictObject({
  ...context,
  indicators: z.strictObject({ state: sourceState, accountAlias: nullableAlias, records: z.array(indicator).max(8) }),
  issues: z.strictObject({ state: sourceState, accountAlias: nullableAlias, records: z.array(issue).max(8) }),
}).superRefine((s, ctx) => {
  for (const key of ["indicators", "issues"] as const) {
    const collection = s[key];
    if (collection.state === "unavailable" && (collection.accountAlias !== null || collection.records.length)) {
      ctx.addIssue({ code: "custom", path: [key], message: "Unavailable collections cannot assert identity or records" });
    }
    if (new Set(collection.records.map(r => r.alias)).size !== collection.records.length) {
      ctx.addIssue({ code: "custom", path: [key, "records"], message: "Record aliases must be unique" });
    }
  }
  for (const [i, row] of s.indicators.records.entries()) {
    const refs = row.eventReferences;
    if ((refs.state === "unavailable" && refs.records.length)
      || new Set(refs.records.map(r => tuple(r.datasetAlias, r.eventAlias))).size !== refs.records.length) {
      ctx.addIssue({ code: "custom", path: ["indicators", "records", i, "eventReferences"], message: "References must be unique; unavailable references must be empty" });
    }
  }
  for (const [i, row] of s.issues.records.entries()) for (const key of ["domainReference", "addressReference"] as const) {
    if ((row[key].state === "present") !== (row[key].alias !== null)) {
      ctx.addIssue({ code: "custom", path: ["issues", "records", i, key], message: "Only a present reference carries an alias" });
    }
  }
});
type Input = z.infer<typeof CampaignIndicatorIssueInput>;
type Indicator = Input["indicators"]["records"][number];
type Issue = Input["issues"]["records"][number];
const scopeIdentity = z.enum(["matched", "mismatch", "unknown"]);
const index = z.number().int().min(0).max(7);
const count = z.number().int().min(0).max(8);
const pairCount = z.number().int().min(0).max(64);
const age = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const indicatorFinding = indicator.extend({
  updatedAgeSeconds: age,
  campaignMembership: z.enum(["referenced", "not_referenced", "unknown"]),
  campaignReason: z.enum(["explicit_reference", "complete_without_reference", "references_partial", "references_unavailable"]),
  matchingIssueIndexes: z.array(index).max(8), unresolvedIssueIndexes: z.array(index).max(8),
  association: z.enum(["matched", "unmatched", "unknown", "not_in_campaign"]),
  reason: z.enum([
    "indicator_scope_mismatch", "indicator_scope_unknown", "outside_selected_campaign", "campaign_membership_unknown",
    "unsupported_indicator_kind", "indicator_kind_unknown", "issue_source_unavailable", "issue_scope_mismatch",
    "issue_scope_unknown", "literal_reference", "unresolved_issue_references", "partial_without_reference", "complete_without_reference",
  ]),
});
const issueFinding = issue.extend({
  observedAgeSeconds: age, matchingIndicatorIndexes: z.array(index).max(8), unresolvedIndicatorIndexes: z.array(index).max(8),
});
const findingsShape = z.strictObject({
  ...context,
  indicators: z.strictObject({ state: sourceState, accountAlias: nullableAlias, records: z.array(indicatorFinding).max(8), scopeIdentity }),
  issues: z.strictObject({ state: sourceState, accountAlias: nullableAlias, records: z.array(issueFinding).max(8), scopeIdentity }),
  summary: z.strictObject({
    indicators: count, campaignReferencedIndicators: count, campaignUnreferencedIndicators: count, campaignUnknownIndicators: count,
    matchedIndicators: count, unmatchedIndicators: count, unresolvedIndicators: count, excludedIndicators: count, issues: count,
    rawMatchingPairs: pairCount, rawUnresolvedPairs: pairCount, rawNonmatchingPairs: pairCount, issuesWithLiteralMatches: count,
    severityCounts: z.strictObject({ critical: count, high: count, medium: count, low: count, other: count, unknown: count }),
    resolutionCounts: z.strictObject({ open: count, resolved: count, other: count, unknown: count }),
  }),
  matchingIndicatorSharePercent: z.number().min(0).max(100).nullable(),
  associationCoverage: z.number().min(0).max(1).nullable(), dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;
type IndicatorFinding = z.infer<typeof indicatorFinding>;
function identity(observed: string | null, expected: string): z.infer<typeof scopeIdentity> {
  return observed === null ? "unknown" : observed === expected ? "matched" : "mismatch";
}
function membership(s: Input, row: Indicator): Pick<IndicatorFinding, "campaignMembership" | "campaignReason"> {
  if (row.eventReferences.records.some(r => r.datasetAlias === s.datasetAlias && r.eventAlias === s.eventAlias)) {
    return { campaignMembership: "referenced", campaignReason: "explicit_reference" };
  }
  if (row.eventReferences.state === "complete") return { campaignMembership: "not_referenced", campaignReason: "complete_without_reference" };
  return { campaignMembership: "unknown", campaignReason: row.eventReferences.state === "unavailable" ? "references_unavailable" : "references_partial" };
}
function relation(ind: Indicator, row: Issue): boolean | null {
  if (ind.kind !== "domain" && ind.kind !== "address") return null;
  const ref = ind.kind === "domain" ? row.domainReference : row.addressReference;
  if (ref.state === "confirmed_absent") return false;
  return ref.state === "present" && ind.valueAlias !== null ? ind.valueAlias === ref.alias : null;
}
function classify(s: Input, row: Indicator, member: IndicatorFinding["campaignMembership"], matches: number[], unresolved: number[]): Pick<IndicatorFinding, "association" | "reason"> {
  const indicatorScope = identity(s.indicators.accountAlias, s.accountAlias), issueScope = identity(s.issues.accountAlias, s.accountAlias);
  const reason: IndicatorFinding["reason"] = indicatorScope === "mismatch" ? "indicator_scope_mismatch"
    : indicatorScope === "unknown" ? "indicator_scope_unknown"
    : member === "not_referenced" ? "outside_selected_campaign"
    : member === "unknown" ? "campaign_membership_unknown"
    : row.kind === "other" ? "unsupported_indicator_kind"
    : row.kind === "unknown" ? "indicator_kind_unknown"
    : s.issues.state === "unavailable" ? "issue_source_unavailable"
    : issueScope === "mismatch" ? "issue_scope_mismatch"
    : issueScope === "unknown" ? "issue_scope_unknown"
    : matches.length ? "literal_reference"
    : unresolved.length ? "unresolved_issue_references"
    : s.issues.state === "partial" ? "partial_without_reference" : "complete_without_reference";
  return { association: reason === "literal_reference" ? "matched" : reason === "complete_without_reference" ? "unmatched"
    : reason === "outside_selected_campaign" ? "not_in_campaign" : "unknown", reason };
}
function indicatorGap(s: Input): boolean {
  return s.indicators.state !== "complete" || identity(s.indicators.accountAlias, s.accountAlias) !== "matched"
    || s.indicators.records.some(r => r.eventReferences.state !== "complete" || membership(s, r).campaignMembership === "unknown"
      || r.kind === "other" || r.kind === "unknown" || r.valueAlias === null || r.updatedAt === null);
}
function issueGap(s: Input): boolean {
  return s.issues.state !== "complete" || identity(s.issues.accountAlias, s.accountAlias) !== "matched"
    || s.issues.records.some(r => r.domainReference.state === "unknown" || r.addressReference.state === "unknown"
      || r.severity === "unknown" || r.resolution === "unknown" || r.observedAt === null);
}
function derive(s: Input): Findings {
  const issues: z.infer<typeof issueFinding>[] = [...s.issues.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({
    ...r, observedAgeSeconds: r.observedAt === null ? null : s.capturedAt - r.observedAt,
    matchingIndicatorIndexes: [], unresolvedIndicatorIndexes: [],
  }));
  const indicators: IndicatorFinding[] = [...s.indicators.records].sort((a, b) => compare(a.alias, b.alias)).map((r, i) => {
    const eventReferences = { state: r.eventReferences.state, records: [...r.eventReferences.records]
      .sort((a, b) => compare(a.datasetAlias, b.datasetAlias) || compare(a.eventAlias, b.eventAlias)) };
    const member = membership(s, r), matches: number[] = [], unresolved: number[] = [];
    for (const [j, issue] of issues.entries()) {
      const result = relation(r, issue);
      if (result === true) { matches.push(j); issue.matchingIndicatorIndexes.push(i); }
      else if (result === null) { unresolved.push(j); issue.unresolvedIndicatorIndexes.push(i); }
    }
    return { alias: r.alias, kind: r.kind, valueAlias: r.valueAlias, eventReferences, updatedAt: r.updatedAt,
      updatedAgeSeconds: r.updatedAt === null ? null : s.capturedAt - r.updatedAt, ...member,
      matchingIssueIndexes: matches, unresolvedIssueIndexes: unresolved, ...classify(s, r, member.campaignMembership, matches, unresolved) };
  });
  const campaignReferencedIndicators = indicators.filter(r => r.campaignMembership === "referenced").length;
  const campaignUnreferencedIndicators = indicators.filter(r => r.campaignMembership === "not_referenced").length;
  const campaignUnknownIndicators = indicators.filter(r => r.campaignMembership === "unknown").length;
  const matchedIndicators = indicators.filter(r => r.association === "matched").length;
  const unmatchedIndicators = indicators.filter(r => r.association === "unmatched").length;
  const unresolvedIndicators = indicators.filter(r => r.association === "unknown").length;
  const rawMatchingPairs = indicators.reduce((n, r) => n + r.matchingIssueIndexes.length, 0);
  const rawUnresolvedPairs = indicators.reduce((n, r) => n + r.unresolvedIssueIndexes.length, 0);
  const determinate = matchedIndicators + unmatchedIndicators, potential = campaignReferencedIndicators + campaignUnknownIndicators;
  return {
    scopeAlias: s.scopeAlias, accountAlias: s.accountAlias, datasetAlias: s.datasetAlias, eventAlias: s.eventAlias, capturedAt: s.capturedAt, basis: s.basis,
    indicators: { state: s.indicators.state, accountAlias: s.indicators.accountAlias, records: indicators, scopeIdentity: identity(s.indicators.accountAlias, s.accountAlias) },
    issues: { state: s.issues.state, accountAlias: s.issues.accountAlias, records: issues, scopeIdentity: identity(s.issues.accountAlias, s.accountAlias) },
    summary: {
      indicators: indicators.length, campaignReferencedIndicators, campaignUnreferencedIndicators, campaignUnknownIndicators,
      matchedIndicators, unmatchedIndicators, unresolvedIndicators, excludedIndicators: indicators.filter(r => r.association === "not_in_campaign").length,
      issues: issues.length, rawMatchingPairs, rawUnresolvedPairs, rawNonmatchingPairs: indicators.length * issues.length - rawMatchingPairs - rawUnresolvedPairs,
      issuesWithLiteralMatches: issues.filter(r => r.matchingIndicatorIndexes.length).length,
      severityCounts: { critical: issues.filter(r => r.severity === "critical").length, high: issues.filter(r => r.severity === "high").length,
        medium: issues.filter(r => r.severity === "medium").length, low: issues.filter(r => r.severity === "low").length,
        other: issues.filter(r => r.severity === "other").length, unknown: issues.filter(r => r.severity === "unknown").length },
      resolutionCounts: { open: issues.filter(r => r.resolution === "open").length, resolved: issues.filter(r => r.resolution === "resolved").length,
        other: issues.filter(r => r.resolution === "other").length, unknown: issues.filter(r => r.resolution === "unknown").length },
    },
    matchingIndicatorSharePercent: determinate ? pct(matchedIndicators, determinate) : null,
    associationCoverage: potential ? determinate / potential : null,
    dataQuality: s.indicators.state === "unavailable" && s.issues.state === "unavailable" ? "unavailable"
      : indicatorGap(s) || issueGap(s) || unresolvedIndicators > 0 ? "partial" : "complete",
  };
}
export const CampaignIndicatorIssueFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = CampaignIndicatorIssueInput.safeParse({
    scopeAlias: f.scopeAlias, accountAlias: f.accountAlias, datasetAlias: f.datasetAlias, eventAlias: f.eventAlias, capturedAt: f.capturedAt, basis: f.basis,
    indicators: { state: f.indicators.state, accountAlias: f.indicators.accountAlias, records: f.indicators.records.map(r => ({
      alias: r.alias, kind: r.kind, valueAlias: r.valueAlias, eventReferences: r.eventReferences, updatedAt: r.updatedAt,
    })) },
    issues: { state: f.issues.state, accountAlias: f.issues.accountAlias, records: f.issues.records.map(r => ({
      alias: r.alias, domainReference: r.domainReference, addressReference: r.addressReference,
      severity: r.severity, resolution: r.resolution, observedAt: r.observedAt,
    })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact memberships, relationships, offsets, counts, metrics and quality" });
  }
});

export function assessCampaignIndicatorIssue(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = CampaignIndicatorIssueInput.parse(raw), findings = CampaignIndicatorIssueFindings.parse(derive(s));
  if (findings.matchingIndicatorSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.associationCoverage!, partial = findings.dataQuality !== "complete";
  const { severityCounts: _severity, resolutionCounts: _resolution, ...counts } = findings.summary;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, account: s.accountAlias, dataset: s.datasetAlias, event: s.eventAlias, captured_at: s.capturedAt, source: "supplied campaign indicator and issue references" },
    decision: {
      verdict: partial ? "partial_campaign_indicator_associations" : "observed_campaign_indicator_associations",
      headline: `${counts.matchedIndicators} / ${counts.matchedIndicators + counts.unmatchedIndicators} determinate supplied campaign indicators have literal issue references.`,
      score: findings.matchingIndicatorSharePercent,
      score_semantics: "Matched / determinate supplied campaign indicator rows (%). Describes literal references, not exposure, risk, compromise, ownership or campaign attribution.",
      confidence, counts,
      rationale: [
        "Campaign membership requires an exact dataset/event tuple. Reference-list completeness is independent of indicator collection completeness.",
        "A positive typed reference survives partial issue selection; a negative requires complete selection without an unresolved pair. Confidence is determinate / potentially selected indicator rows.",
        "Raw pair relations, both join directions, labels and signed timestamps remain independent context, including wrong-scope observations.",
      ],
    },
    sources: [
      { source: "supplied_campaign_indicators", status: indicatorGap(s) ? "degraded" : "ok", records: s.indicators.records.length },
      { source: "supplied_issue_references", status: issueGap(s) ? "degraded" : "ok", records: s.issues.records.length },
    ],
    degraded: partial ? [{ source: s.basis, code: "partial_data", reason: "Selection, scope or contextual gaps remain visible.",
      impact: "Only determinate supplied indicator associations enter the share; omitted observations are not inferred absent.", confidence_penalty: 1 - confidence }] : [],
    affected: [], impact: "Supplied references only; no account compromise, exposure, attribution, urgency or operational effect is established.",
    skillPath: "packages/cloudflare/src/tools/tl_campaign_ioc_investigation/MIGRATION.md",
    rules: [
      "Supply at most eight indicators with four dataset/event references each and eight issues. Completeness describes the caller's selection, not verified account coverage.",
      "Aliases are exact, typed references. No URL parsing, DNS resolution, IP normalization, case folding or live enrichment occurs.",
      "Every accepted field and reciprocal witness remains present in scored and unscored findings. Signed future offsets are preserved without causal inference.",
      "Use non-sensitive aliases. No requests, credentials, scans, persistence, mutations or automatic recommendations occur; provenance and anonymization are not independently verified.",
    ], findings,
  }, now);
}
