// Pure audit of supplied replay references, explicit associations and issue observations.
// Error and issue aliases have separate namespaces; no provider identity is inferred.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "sentry_replay_issue_association_snapshot";
const association = z.strictObject({
  errorAlias: observationId,
  outcome: z.enum(["linked", "confirmed_unlinked", "unknown"]),
  issueAlias: observationId.nullable(),
});
const issue = z.strictObject({
  issueAlias: observationId,
  presence: z.enum(["present", "confirmed_absent", "unknown"]),
  status: z.enum(["unresolved", "resolved", "other", "unknown"]),
});
const contextShape = {
  scopeAlias: observationId,
  replayAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_replay_error_issue_associations"),
};

export const ReplayIssueAssociationInput = z.strictObject({
  ...contextShape,
  references: z.strictObject({ state: sourceState, errorAliases: z.array(observationId).max(16) }),
  associations: z.strictObject({ state: sourceState, records: z.array(association).max(16) }),
  issues: z.strictObject({ state: sourceState, records: z.array(issue).max(16) }),
}).superRefine((s, ctx) => {
  for (const [family, state, keys] of [
    ["references", s.references.state, s.references.errorAliases],
    ["associations", s.associations.state, s.associations.records.map(r => r.errorAlias)],
    ["issues", s.issues.state, s.issues.records.map(r => r.issueAlias)],
  ] as const) {
    if (state === "unavailable" && keys.length > 0) {
      ctx.addIssue({ code: "custom", path: [family], message: "Unavailable source cannot contain observations" });
    }
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Duplicate alias within a source namespace" });
    }
  }
  s.associations.records.forEach((r, i) => {
    if ((r.outcome === "linked") !== (r.issueAlias !== null)) {
      ctx.addIssue({ code: "custom", path: ["associations", "records", i], message: "Only an explicit linked association carries an issue alias" });
    }
  });
  s.issues.records.forEach((r, i) => {
    if (r.presence !== "present" && r.status !== "unknown") {
      ctx.addIssue({ code: "custom", path: ["issues", "records", i], message: "Absent or unknown issue observation cannot assert a current issue status" });
    }
  });
});
type Input = z.infer<typeof ReplayIssueAssociationInput>;

const index = z.number().int().min(0).max(15);
const count = z.number().int().min(0).max(16);
const referenceFinding = z.strictObject({
  errorAlias: observationId,
  associationIndex: index.nullable(),
  issueIndex: index.nullable(),
  classification: z.enum(["linked_issue_present", "linked_issue_absent", "confirmed_unlinked", "unresolved"]),
  reason: z.enum([
    "issue_present", "issue_confirmed_absent", "association_confirmed_unlinked",
    "association_not_supplied", "association_unknown", "issue_not_supplied", "issue_presence_unknown",
  ]),
});
const findingsShape = z.strictObject({
  ...contextShape,
  references: z.strictObject({ state: sourceState, records: z.array(referenceFinding).max(16) }),
  associations: z.strictObject({
    state: sourceState,
    records: z.array(association.extend({ referenceIndex: index.nullable() })).max(16),
  }),
  issues: z.strictObject({
    state: sourceState,
    records: z.array(issue.extend({ referenceIndexes: z.array(index).max(16) })).max(16),
  }),
  counts: z.strictObject({
    selectedReferences: count,
    linkedIssuePresent: count,
    linkedIssueAbsent: count,
    confirmedUnlinked: count,
    unresolvedReferences: count,
    determinateReferences: count,
    evidenceGaps: count,
    suppliedAssociations: count,
    usedAssociations: count,
    unusedAssociations: count,
    suppliedIssueObservations: count,
    usedIssueObservations: count,
    unusedIssueObservations: count,
  }),
  coverage: z.strictObject({
    state: z.enum(["complete", "partial"]),
    determinateReferenceFraction: z.number().min(0).max(1).nullable(),
  }),
  evidenceGapSharePercent: z.number().min(0).max(100).nullable(),
});
type Findings = z.infer<typeof findingsShape>;
type ReferenceFinding = z.infer<typeof referenceFinding>;

function derive(s: Input): Findings {
  const errorAliases = [...s.references.errorAliases].sort(compare);
  const associations = [...s.associations.records].sort((a, b) => compare(a.errorAlias, b.errorAlias));
  const issues = [...s.issues.records].sort((a, b) => compare(a.issueAlias, b.issueAlias));
  const referenceIndexes = new Map(errorAliases.map((alias, i) => [alias, i]));
  const associationIndexes = new Map(associations.map((r, i) => [r.errorAlias, i]));
  const issueIndexes = new Map(issues.map((r, i) => [r.issueAlias, i]));
  const references = errorAliases.map<ReferenceFinding>(errorAlias => {
    const associationIndex = associationIndexes.get(errorAlias) ?? null;
    const base = { errorAlias, associationIndex, issueIndex: null };
    if (associationIndex === null) {
      return { ...base, classification: "unresolved", reason: "association_not_supplied" };
    }
    const a = associations[associationIndex]!;
    if (a.outcome === "confirmed_unlinked") {
      return { ...base, classification: "confirmed_unlinked", reason: "association_confirmed_unlinked" };
    }
    if (a.outcome === "unknown") {
      return { ...base, classification: "unresolved", reason: "association_unknown" };
    }
    const issueIndex = issueIndexes.get(a.issueAlias!) ?? null;
    if (issueIndex === null) {
      return { ...base, classification: "unresolved", reason: "issue_not_supplied" };
    }
    const presence = issues[issueIndex]!.presence;
    return {
      ...base, issueIndex,
      classification: presence === "present" ? "linked_issue_present"
        : presence === "confirmed_absent" ? "linked_issue_absent" : "unresolved",
      reason: presence === "present" ? "issue_present"
        : presence === "confirmed_absent" ? "issue_confirmed_absent" : "issue_presence_unknown",
    };
  });
  const associationRows = associations.map(r => ({ ...r, referenceIndex: referenceIndexes.get(r.errorAlias) ?? null }));
  const issueRows = issues.map((r, i) => ({
    ...r, referenceIndexes: references.flatMap((ref, j) => ref.issueIndex === i ? [j] : []),
  }));
  const linkedIssuePresent = references.filter(r => r.classification === "linked_issue_present").length;
  const linkedIssueAbsent = references.filter(r => r.classification === "linked_issue_absent").length;
  const confirmedUnlinked = references.filter(r => r.classification === "confirmed_unlinked").length;
  const determinateReferences = linkedIssuePresent + linkedIssueAbsent + confirmedUnlinked;
  const unresolvedReferences = references.length - determinateReferences;
  const evidenceGaps = linkedIssueAbsent + confirmedUnlinked;
  const usedAssociations = associationRows.filter(r => r.referenceIndex !== null).length;
  const usedIssueObservations = issueRows.filter(r => r.referenceIndexes.length > 0).length;
  const partial = s.references.state !== "complete" || s.associations.state !== "complete" || s.issues.state !== "complete"
    || unresolvedReferences > 0 || associations.some(r => r.outcome === "unknown")
    || issues.some(r => r.presence === "unknown" || (r.presence === "present" && r.status === "unknown"));
  return {
    scopeAlias: s.scopeAlias, replayAlias: s.replayAlias, capturedAt: s.capturedAt, basis: s.basis,
    references: { state: s.references.state, records: references },
    associations: { state: s.associations.state, records: associationRows },
    issues: { state: s.issues.state, records: issueRows },
    counts: {
      selectedReferences: references.length, linkedIssuePresent, linkedIssueAbsent, confirmedUnlinked,
      unresolvedReferences, determinateReferences, evidenceGaps,
      suppliedAssociations: associations.length, usedAssociations, unusedAssociations: associations.length - usedAssociations,
      suppliedIssueObservations: issues.length, usedIssueObservations, unusedIssueObservations: issues.length - usedIssueObservations,
    },
    coverage: { state: partial ? "partial" : "complete", determinateReferenceFraction: references.length ? determinateReferences / references.length : null },
    evidenceGapSharePercent: determinateReferences ? pct(evidenceGaps, determinateReferences) : null,
  };
}

export const ReplayIssueAssociationFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = ReplayIssueAssociationInput.safeParse({
    scopeAlias: f.scopeAlias, replayAlias: f.replayAlias, capturedAt: f.capturedAt, basis: f.basis,
    references: { state: f.references.state, errorAliases: f.references.records.map(r => r.errorAlias) },
    associations: {
      state: f.associations.state,
      records: f.associations.records.map(({ errorAlias, outcome, issueAlias }) => ({ errorAlias, outcome, issueAlias })),
    },
    issues: {
      state: f.issues.state,
      records: f.issues.records.map(({ issueAlias, presence, status }) => ({ issueAlias, presence, status })),
    },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain sorted evidence and exact associations, indexes, counts, coverage and share" });
  }
});

export function assessReplayIssueAssociation(
  raw: unknown, now: () => Date = () => new Date(),
): SnapshotReport<Findings> {
  const s = ReplayIssueAssociationInput.parse(raw);
  const findings = ReplayIssueAssociationFindings.parse(derive(s));
  if (findings.evidenceGapSharePercent === null) {
    return { kind: "not_scored", reason: "insufficient_evidence", findings };
  }
  const coverage = findings.coverage.determinateReferenceFraction!;
  const partial = findings.coverage.state === "partial";
  const associationsComplete = s.associations.state === "complete"
    && s.associations.records.every(r => r.outcome !== "unknown")
    && findings.references.records.every(r => r.associationIndex !== null);
  const issuesComplete = s.issues.state === "complete"
    && s.issues.records.every(r => r.presence !== "unknown" && (r.presence !== "present" || r.status !== "unknown"))
    && findings.references.records.every(r => r.reason !== "issue_not_supplied");
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, replay: s.replayAlias, captured_at: s.capturedAt, source: "supplied normalized replay association evidence" },
    decision: {
      verdict: partial ? "partial_replay_issue_association_evidence" : "observed_replay_issue_association_evidence",
      headline: findings.counts.evidenceGaps + " / " + findings.counts.determinateReferences + " determinate replay references are confirmed unlinked or linked to a confirmed-absent issue observation.",
      score: findings.evidenceGapSharePercent,
      score_semantics: "Confirmed-unlinked references plus references explicitly linked to confirmed-absent issue observations / determinate selected references (%). Evidence-gap share only; not an error, failure, resolution or incident rate.",
      confidence: coverage,
      counts: findings.counts,
      rationale: [
        "A determinate reference has an explicit confirmed-unlinked association, or an explicit linked association and a supplied present/confirmed-absent issue observation. Missing or unknown observations remain unresolved.",
        "Confidence is determinate / selected replay references, not calibrated certainty. Multiple references to one issue count separately; issue status and unused records do not change either denominator.",
        "Coverage state also discloses incomplete source collections and unknown supplied association, issue-presence or present-issue status metadata, even when reference coverage is one.",
      ],
    },
    sources: [
      { source: "supplied_replay_error_references", status: s.references.state === "complete" ? "ok" : "degraded", records: s.references.errorAliases.length },
      { source: "supplied_error_issue_associations", status: associationsComplete ? "ok" : "degraded", records: s.associations.records.length },
      { source: "supplied_issue_observations", status: issuesComplete ? "ok" : "degraded", records: s.issues.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_replay_issue_association_evidence", code: "partial_data",
      reason: "Incomplete source selections, unresolved selected references or unknown supplied association/issue metadata remain visible.",
      impact: "The share includes only determinate selected references. Missing evidence never proves no association or issue absence; independent metadata can remain partial with full reference coverage.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Association evidence only. No clean-session assertion, issue resolution outcome, severity escalation, incident cause, customer impact or operational blast radius is established.",
    skillPath: "packages/sentry/src/tools/tl_replay_evidence_harvest/MIGRATION.md",
    rules: [
      "Supply one selected replay, at most 16 distinct error-reference aliases, 16 explicit association observations and 16 issue observations. Caller-declared completeness concerns the supplied selection, not the Sentry organization.",
      "Error and issue aliases are separate namespaces. Identical text never establishes an association; the operator must supply an explicit scoped mapping. An omitted record never proves absence, even in a complete collection.",
      "Confirmed-unlinked and confirmed-absent are explicit observations in the declared scope at capture time. They do not establish deletion, remediation or global nonexistence. Null issue aliases are required for unknown or confirmed-unlinked associations.",
      "Empty, partial and unavailable collections remain distinct. No determinate references produces full unscored evidence, including unused associations and independent issue statuses. Empty references do not establish an error-free session.",
      "Supply non-sensitive aliases and normalized flags only; no raw event/issue/replay identifiers, PII, URLs, issue titles, stack traces, payloads or credentials. Alias syntax cannot verify anonymization or source provenance.",
      "No provider calls, file reads, account discovery, persistence, live integration validation, escalation or remediation is performed.",
    ],
    findings,
  }, now);
}
