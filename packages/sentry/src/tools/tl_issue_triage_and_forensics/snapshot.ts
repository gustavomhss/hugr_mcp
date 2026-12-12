// Bounded, pure analysis of normalized issue/event detail observations.
// Event and issue identities are checked independently; no live collection.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "sentry_issue_event_detail_snapshot";
const outcome = z.enum(["found", "confirmed_absent", "unknown"]);
const presence = z.enum(["present", "confirmed_absent", "unknown"]);
const observedCount = z.number().int().min(0).max(1_000_000).nullable();
const identity = z.enum(["matched", "mismatch", "confirmed_absent", "unknown"]);
const issueIdentity = z.enum(["matched", "mismatch", "unknown", "not_applicable"]);
const issue = z.strictObject({
  state: sourceState,
  outcome,
  returnedAlias: observationId.nullable(),
  status: z.enum(["unresolved", "resolved", "ignored", "reprocessing", "other", "unknown"]),
  eventCount: observedCount,
});
const event = z.strictObject({
  eventAlias: observationId,
  occurredAt: epochSeconds.nullable(),
  platformAlias: observationId.nullable(),
});
const detail = z.strictObject({
  requestedAlias: observationId,
  outcome,
  returnedAlias: observationId.nullable(),
  issueAlias: observationId.nullable(),
  occurredAt: epochSeconds.nullable(),
  exception: z.strictObject({ state: presence, typeAlias: observationId.nullable() }),
  inAppFrames: observedCount,
  breadcrumbs: observedCount,
  requestContext: presence,
  userContext: presence,
});
const contextShape = {
  scopeAlias: observationId,
  issueAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_issue_event_detail_evidence"),
};

export const IssueEventDetailInput = z.strictObject({
  ...contextShape,
  issue,
  events: z.strictObject({ state: sourceState, records: z.array(event).max(8) }),
  details: z.strictObject({ state: sourceState, records: z.array(detail).max(8) }),
}).superRefine((s, ctx) => {
  for (const [family, state, keys] of [
    ["events", s.events.state, s.events.records.map(r => r.eventAlias)],
    ["details", s.details.state, s.details.records.map(r => r.requestedAlias)],
  ] as const) {
    if (state === "unavailable" && keys.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Unavailable source cannot contain rows" });
    }
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Duplicate alias within a source namespace" });
    }
  }
  if (s.issue.state === "unavailable" && s.issue.outcome !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["issue"], message: "Unavailable issue lookup must remain unknown" });
  }
  if ((s.issue.outcome === "found" && s.issue.returnedAlias === null)
    || (s.issue.outcome !== "found" && (s.issue.returnedAlias !== null || s.issue.status !== "unknown" || s.issue.eventCount !== null))) {
    ctx.addIssue({ code: "custom", path: ["issue"], message: "Found issue requires identity; nonfound lookup cannot assert metadata" });
  }
  s.details.records.forEach((r, i) => {
    if ((r.outcome === "found" && r.returnedAlias === null)
      || (r.outcome !== "found" && (r.returnedAlias !== null || r.issueAlias !== null || r.occurredAt !== null
        || r.exception.state !== "unknown" || r.exception.typeAlias !== null || r.inAppFrames !== null
        || r.breadcrumbs !== null || r.requestContext !== "unknown" || r.userContext !== "unknown"))) {
      ctx.addIssue({ code: "custom", path: ["details", "records", i], message: "Found detail requires identity; nonfound lookup cannot assert metadata" });
    }
    if (r.exception.state !== "present" && r.exception.typeAlias !== null) {
      ctx.addIssue({ code: "custom", path: ["details", "records", i, "exception"], message: "Only present exception evidence can carry a type alias" });
    }
  });
});
type Input = z.infer<typeof IssueEventDetailInput>;
type Detail = z.infer<typeof detail>;

const index = z.number().int().min(0).max(7);
const count = z.number().int().min(0).max(8);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const resolution = z.enum([
  "matched", "confirmed_absent", "lookup_unknown", "event_identity_mismatch",
  "issue_identity_mismatch", "issue_identity_unknown", "not_supplied", "source_unavailable",
]);
const eventFinding = event.extend({
  detailIndex: index.nullable(),
  resolution,
  detailState: presence,
  occurredOffsetSeconds: offset,
  timestampComparison: z.enum(["same", "different", "unknown"]),
  timestampDeltaSeconds: offset,
});
const findingsShape = z.strictObject({
  ...contextShape,
  issue: issue.extend({ identity }),
  events: z.strictObject({ state: sourceState, records: z.array(eventFinding).max(8) }),
  details: z.strictObject({
    state: sourceState,
    records: z.array(detail.extend({ eventIndex: index.nullable(), eventIdentity: identity, issueIdentity, occurredOffsetSeconds: offset })).max(8),
  }),
  summary: z.strictObject({
    selectedEvents: count,
    detailsPresent: count,
    detailsAbsent: count,
    detailsUnknown: count,
    determinateEvents: count,
    suppliedDetails: count,
    usedDetails: count,
    unusedDetails: count,
  }),
  detailGapSharePercent: z.number().min(0).max(100).nullable(),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    determinateEventFraction: z.number().min(0).max(1).nullable(),
  }),
});
type Findings = z.infer<typeof findingsShape>;
type EventFinding = z.infer<typeof eventFinding>;

function lookupIdentity(r: { outcome: Input["issue"]["outcome"]; returnedAlias: string | null }, requestedAlias: string): z.infer<typeof identity> {
  return r.outcome === "found" ? r.returnedAlias === requestedAlias ? "matched" : "mismatch"
    : r.outcome === "confirmed_absent" ? "confirmed_absent" : "unknown";
}
function detailIssueIdentity(r: Detail, focal: string): z.infer<typeof issueIdentity> {
  return r.outcome !== "found" ? "not_applicable" : r.issueAlias === null ? "unknown"
    : r.issueAlias === focal ? "matched" : "mismatch";
}
function resolve(r: Detail | undefined, focal: string, state: Input["details"]["state"]): EventFinding["resolution"] {
  if (!r) return state === "unavailable" ? "source_unavailable" : "not_supplied";
  if (r.outcome !== "found") return r.outcome === "confirmed_absent" ? "confirmed_absent" : "lookup_unknown";
  if (r.returnedAlias !== r.requestedAlias) return "event_identity_mismatch";
  if (r.issueAlias === null) return "issue_identity_unknown";
  return r.issueAlias === focal ? "matched" : "issue_identity_mismatch";
}
function hasIssueGap(s: Input): boolean {
  const id = lookupIdentity(s.issue, s.issueAlias);
  return s.issue.state !== "complete" || id === "mismatch" || id === "unknown"
    || (id === "matched" && (s.issue.status === "unknown" || s.issue.eventCount === null));
}
function hasEventMetadataGap(s: Input): boolean {
  return s.events.state !== "complete" || s.events.records.some(r => r.occurredAt === null
    || r.occurredAt > s.capturedAt || r.platformAlias === null);
}
function hasDetailMetadataGap(s: Input): boolean {
  return s.details.state !== "complete" || s.details.records.some(r => r.outcome === "unknown"
    || (r.outcome === "found" && (lookupIdentity(r, r.requestedAlias) !== "matched"
      || detailIssueIdentity(r, s.issueAlias) !== "matched" || r.occurredAt === null || r.occurredAt > s.capturedAt
      || r.exception.state === "unknown" || (r.exception.state === "present" && r.exception.typeAlias === null)
      || r.inAppFrames === null || r.breadcrumbs === null || r.requestContext === "unknown" || r.userContext === "unknown")));
}
function derive(s: Input): Findings {
  const events = [...s.events.records].sort((a, b) => compare(a.eventAlias, b.eventAlias));
  const details = [...s.details.records].sort((a, b) => compare(a.requestedAlias, b.requestedAlias));
  const eventIndexes = new Map(events.map((r, i) => [r.eventAlias, i]));
  const detailIndexes = new Map(details.map((r, i) => [r.requestedAlias, i]));
  const eventRows = events.map<EventFinding>(r => {
    const detailIndex = detailIndexes.get(r.eventAlias) ?? null;
    const d = detailIndex === null ? undefined : details[detailIndex];
    const resolved = resolve(d, s.issueAlias, s.details.state);
    const delta = resolved === "matched" && r.occurredAt !== null && d?.occurredAt != null ? d.occurredAt - r.occurredAt : null;
    return {
      ...r, detailIndex, resolution: resolved,
      detailState: resolved === "matched" ? "present" : resolved === "confirmed_absent" ? "confirmed_absent" : "unknown",
      occurredOffsetSeconds: r.occurredAt === null ? null : r.occurredAt - s.capturedAt,
      timestampComparison: delta === null ? "unknown" : delta === 0 ? "same" : "different",
      timestampDeltaSeconds: delta,
    };
  });
  const detailRows = details.map(r => ({
    ...r, eventIndex: eventIndexes.get(r.requestedAlias) ?? null,
    eventIdentity: lookupIdentity(r, r.requestedAlias), issueIdentity: detailIssueIdentity(r, s.issueAlias),
    occurredOffsetSeconds: r.occurredAt === null ? null : r.occurredAt - s.capturedAt,
  }));
  const detailsPresent = eventRows.filter(r => r.detailState === "present").length;
  const detailsAbsent = eventRows.filter(r => r.detailState === "confirmed_absent").length;
  const detailsUnknown = eventRows.length - detailsPresent - detailsAbsent;
  const determinateEvents = detailsPresent + detailsAbsent;
  const usedDetails = detailRows.filter(r => r.eventIndex !== null).length;
  const partial = hasIssueGap(s) || hasEventMetadataGap(s) || hasDetailMetadataGap(s)
    || detailsUnknown > 0 || eventRows.some(r => r.timestampComparison === "different");
  return {
    scopeAlias: s.scopeAlias, issueAlias: s.issueAlias, capturedAt: s.capturedAt, basis: s.basis,
    issue: { ...s.issue, identity: lookupIdentity(s.issue, s.issueAlias) },
    events: { state: s.events.state, records: eventRows },
    details: { state: s.details.state, records: detailRows },
    summary: {
      selectedEvents: events.length, detailsPresent, detailsAbsent, detailsUnknown, determinateEvents,
      suppliedDetails: details.length, usedDetails, unusedDetails: details.length - usedDetails,
    },
    detailGapSharePercent: determinateEvents ? pct(detailsAbsent, determinateEvents) : null,
    coverage: { state: partial ? "partial" : "complete", determinateEventFraction: events.length ? determinateEvents / events.length : null },
  };
}

export const IssueEventDetailFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = IssueEventDetailInput.safeParse({
    scopeAlias: f.scopeAlias, issueAlias: f.issueAlias, capturedAt: f.capturedAt, basis: f.basis,
    issue: { state: f.issue.state, outcome: f.issue.outcome, returnedAlias: f.issue.returnedAlias, status: f.issue.status, eventCount: f.issue.eventCount },
    events: { state: f.events.state, records: f.events.records.map(({ eventAlias, occurredAt, platformAlias }) => ({ eventAlias, occurredAt, platformAlias })) },
    details: { state: f.details.state, records: f.details.records.map(({ requestedAlias, outcome, returnedAlias, issueAlias, occurredAt, exception, inAppFrames, breadcrumbs, requestContext, userContext }) => ({ requestedAlias, outcome, returnedAlias, issueAlias, occurredAt, exception, inAppFrames, breadcrumbs, requestContext, userContext })) },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact identities, indexes, offsets, counts, coverage and share" });
  }
});

export function assessIssueEventDetail(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = IssueEventDetailInput.parse(raw);
  const findings = IssueEventDetailFindings.parse(derive(s));
  if (findings.detailGapSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const coverage = findings.coverage.determinateEventFraction!;
  const partial = findings.coverage.state === "partial";
  const detailGap = hasDetailMetadataGap(s) || findings.summary.detailsUnknown > 0
    || findings.events.records.some(r => r.timestampComparison === "different");
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, issue: s.issueAlias, captured_at: s.capturedAt, source: "supplied normalized issue event detail evidence" },
    decision: {
      verdict: partial ? "partial_issue_event_detail_evidence" : "observed_issue_event_detail_evidence",
      headline: findings.summary.detailsAbsent + " / " + findings.summary.determinateEvents + " determinate selected events have an explicitly confirmed-absent detail observation.",
      score: findings.detailGapSharePercent,
      score_semantics: "Confirmed-absent detail observations / determinate selected event detail observations (%). A matched detail must match both the requested event alias and the focal issue alias. Detail-gap share only; not issue severity, event loss or diagnostic completeness.",
      confidence: coverage,
      counts: findings.summary,
      rationale: [
        "Missing, unavailable, unknown and mismatched lookups remain unresolved. A complete supplied table does not manufacture omitted lookups or an absent detail.",
        "Confidence is determinate / selected events, not calibrated certainty. Issue status/count, diagnostic metadata and unused rows never enter either denominator.",
        "Metadata gaps, future timestamps and trusted list/detail timestamp disagreements remain visible independently of detail availability. Complete row coverage can coexist with partial context.",
      ],
    },
    sources: [
      { source: "supplied_issue_lookup", status: hasIssueGap(s) ? "degraded" : "ok", records: s.issue.state === "unavailable" ? 0 : 1 },
      { source: "supplied_issue_event_selection", status: hasEventMetadataGap(s) ? "degraded" : "ok", records: s.events.records.length },
      { source: "supplied_event_detail_lookups", status: detailGap ? "degraded" : "ok", records: s.details.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_issue_event_detail_evidence", code: "partial_data",
      reason: "Source gaps, unresolved identities/lookups, unknown applicable metadata, future times or trusted timestamp disagreement remain in the findings.",
      impact: "The share covers determinate selected details only. Missing evidence never proves absence, and independent diagnostic context cannot establish cause or severity.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Detail-availability evidence only. No event-loss rate, issue-resolution outcome, regression cause, source-map diagnosis, exploitability, incident severity or customer/financial impact is established.",
    skillPath: "packages/sentry/src/tools/tl_issue_triage_and_forensics/MIGRATION.md",
    rules: [
      "Supply one issue alias, at most eight selected event observations and eight detail lookups. Each requested lookup key is unique; event and issue aliases are independent namespaces.",
      "Supply consistently scoped authorized observations. Completeness describes the supplied selection, not the project or organization; omitted lookups remain unknown even in complete collections.",
      "Matched details require the returned event identity and explicit issue association to match. Main issue lookup metadata is independent and never fills an event denominator.",
      "Known zero frame/breadcrumb counts and confirmed-absent contexts remain distinct from unknown metadata. Counts describe supplied normalized observations, not raw payload completeness.",
      "Capture-relative offsets and trusted detail-minus-list timestamp deltas preserve their signs. Future dates and differences are observations, not a cause or freshness verdict.",
      "No determinate detail produces complete unscored evidence, including unused lookups. Empty selection has null coverage and does not establish an error-free issue.",
      "Use normalized non-sensitive aliases and metadata only. No raw identifiers, stack traces, local variables, request URLs, headers, breadcrumbs, PII or credentials; syntax cannot verify anonymization.",
      "No provider calls, credential loading, file reads, account discovery, persistence, cross-system queries, escalation or remediation occurs.",
    ],
    findings,
  }, now);
}
