// Pure, bounded reconciliation of supplied Prevent repository observations.
// Reported resolution and severity remain evidence, never a risk verdict.
import { z } from "zod";
import {
  observationId, epochSeconds, sourceState, compare, pct, snapshotReport,
  type SnapshotReport,
} from "@hugr-datadog/shared/protocol/snapshot";

export const TOOL = "sentry_prevent_repository_context_snapshot";
const nullableAlias = observationId.nullable();
const outcome = z.enum(["found", "confirmed_absent", "unknown"]);
const identity = z.enum(["matched", "mismatch", "confirmed_absent", "unknown"]);
const scopeIdentity = z.enum(["matched", "mismatch", "unknown"]);
const severity = z.enum(["critical", "high", "medium", "low", "info", "other", "unknown"]);
const resolution = z.enum(["unresolved", "resolved", "unknown"]);
const activity = z.enum(["active", "inactive", "unknown"]);
const repository = z.strictObject({
  state: sourceState,
  outcome,
  returnedOwnerAlias: nullableAlias,
  returnedRepositoryAlias: nullableAlias,
  reportedStatus: z.enum(["active", "inactive", "pending", "other", "unknown"]),
  scanEnabled: z.boolean().nullable(),
  visibility: z.enum(["public", "private", "other", "unknown"]),
  lastSyncAt: epochSeconds.nullable(),
});
const finding = z.strictObject({
  alias: observationId,
  typeAlias: nullableAlias,
  severity,
  reportedStatus: z.enum(["unresolved", "resolved", "other", "unknown"]),
  createdAt: epochSeconds.nullable(),
  exposureAlias: nullableAlias,
  commitAlias: nullableAlias,
  pathAlias: nullableAlias,
});
const integration = z.strictObject({
  alias: observationId,
  providerAlias: nullableAlias,
  reportedStatus: z.enum(["active", "inactive", "other", "unknown"]),
  createdAt: epochSeconds.nullable(),
});
const contextShape = {
  scopeAlias: observationId,
  ownerAlias: observationId,
  repositoryAlias: observationId,
  providerAlias: observationId,
  capturedAt: epochSeconds,
  basis: z.literal("supplied_prevent_repository_findings"),
};
export const PreventRepositoryContextInput = z.strictObject({
  ...contextShape,
  repository,
  findings: z.strictObject({
    state: sourceState, ownerAlias: nullableAlias, repositoryAlias: nullableAlias,
    records: z.array(finding).max(8),
  }),
  integrations: z.strictObject({ state: sourceState, records: z.array(integration).max(8) }),
}).superRefine((s, ctx) => {
  for (const [family, source] of [["findings", s.findings], ["integrations", s.integrations]] as const) {
    if (source.state === "unavailable" && source.records.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Unavailable source cannot contain records" });
    }
    if (new Set(source.records.map(r => r.alias)).size !== source.records.length) {
      ctx.addIssue({ code: "custom", path: [family], message: "Duplicate alias in source namespace" });
    }
  }
  if (s.findings.state === "unavailable" && (s.findings.ownerAlias !== null || s.findings.repositoryAlias !== null)) {
    ctx.addIssue({ code: "custom", path: ["findings"], message: "Unavailable findings cannot assert a collection identity" });
  }
  const r = s.repository;
  if (r.state === "unavailable" && r.outcome !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["repository"], message: "Unavailable lookup must remain unknown" });
  }
  if ((r.outcome === "found" && (r.returnedOwnerAlias === null || r.returnedRepositoryAlias === null))
    || (r.outcome !== "found" && (r.returnedOwnerAlias !== null || r.returnedRepositoryAlias !== null
      || r.reportedStatus !== "unknown" || r.scanEnabled !== null || r.visibility !== "unknown" || r.lastSyncAt !== null))) {
    ctx.addIssue({ code: "custom", path: ["repository"], message: "Found lookup requires both identities; nonfound lookup cannot assert metadata" });
  }
});
type Input = z.infer<typeof PreventRepositoryContextInput>;
const count = z.number().int().min(0).max(8);
const offset = z.number().int().min(-4_102_444_799).max(4_102_444_799).nullable();
const repositoryFinding = repository.extend({ identity, lastSyncOffsetSeconds: offset });
const findingRow = finding.extend({ resolution, createdOffsetSeconds: offset });
const integrationRow = integration.extend({
  providerComparison: z.enum(["matched", "different", "unknown"]), activity, createdOffsetSeconds: offset,
});
const findingsShape = z.strictObject({
  ...contextShape,
  repository: repositoryFinding,
  findings: z.strictObject({
    state: sourceState, ownerAlias: nullableAlias, repositoryAlias: nullableAlias,
    records: z.array(findingRow).max(8), scopeIdentity,
  }),
  integrations: z.strictObject({ state: sourceState, records: z.array(integrationRow).max(8) }),
  summary: z.strictObject({
    findings: count,
    knownResolutionFindings: count,
    unresolvedFindings: count,
    resolvedFindings: count,
    unknownResolutionFindings: count,
    comparableFindings: count,
    knownUnresolvedDates: count,
    earliestKnownUnresolvedCreatedAt: epochSeconds.nullable(),
    severityCounts: z.strictObject({ critical: count, high: count, medium: count, low: count, info: count, other: count, unknown: count }),
    integrations: count,
    matchingProviderIntegrations: count,
    differentProviderIntegrations: count,
    unknownProviderIntegrations: count,
    matchingProviderActive: count,
    matchingProviderInactive: count,
    matchingProviderUnknownStatus: count,
  }),
  unresolvedSharePercent: z.number().min(0).max(100).nullable(),
  resolutionCoverage: z.number().min(0).max(1).nullable(),
  dataQuality: sourceState,
});
type Findings = z.infer<typeof findingsShape>;

function repositoryIdentity(s: Input): z.infer<typeof identity> {
  const r = s.repository;
  if (r.outcome !== "found") return r.outcome === "confirmed_absent" ? "confirmed_absent" : "unknown";
  return r.returnedOwnerAlias === s.ownerAlias && r.returnedRepositoryAlias === s.repositoryAlias ? "matched" : "mismatch";
}
function collectionIdentity(s: Input): z.infer<typeof scopeIdentity> {
  const f = s.findings;
  if ((f.ownerAlias !== null && f.ownerAlias !== s.ownerAlias)
    || (f.repositoryAlias !== null && f.repositoryAlias !== s.repositoryAlias)) return "mismatch";
  return f.ownerAlias !== null && f.repositoryAlias !== null ? "matched" : "unknown";
}
function repositoryGap(s: Input): boolean {
  const r = s.repository;
  return r.state !== "complete" || r.outcome === "unknown"
    || (r.outcome === "found" && (repositoryIdentity(s) !== "matched" || r.reportedStatus === "unknown"
      || r.scanEnabled === null || r.visibility === "unknown" || r.lastSyncAt === null || r.lastSyncAt > s.capturedAt));
}
function findingGap(s: Input): boolean {
  return s.findings.state !== "complete" || collectionIdentity(s) !== "matched" || s.findings.records.some(r =>
    r.typeAlias === null || r.severity === "unknown" || r.reportedStatus === "other" || r.reportedStatus === "unknown"
    || r.createdAt === null || r.createdAt > s.capturedAt || r.exposureAlias === null || r.commitAlias === null || r.pathAlias === null);
}
function integrationGap(s: Input): boolean {
  return s.integrations.state !== "complete" || s.integrations.records.some(r => r.providerAlias === null
    || r.reportedStatus === "other" || r.reportedStatus === "unknown" || r.createdAt === null || r.createdAt > s.capturedAt);
}
function derive(s: Input): Findings {
  const rows = [...s.findings.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({
    ...r,
    resolution: r.reportedStatus === "unresolved" || r.reportedStatus === "resolved" ? r.reportedStatus : "unknown" as const,
    createdOffsetSeconds: r.createdAt === null ? null : r.createdAt - s.capturedAt,
  }));
  const integrations = [...s.integrations.records].sort((a, b) => compare(a.alias, b.alias)).map(r => ({
    ...r,
    providerComparison: r.providerAlias === null ? "unknown" as const : r.providerAlias === s.providerAlias ? "matched" as const : "different" as const,
    activity: r.reportedStatus === "active" || r.reportedStatus === "inactive" ? r.reportedStatus : "unknown" as const,
    createdOffsetSeconds: r.createdAt === null ? null : r.createdAt - s.capturedAt,
  }));
  const unresolvedFindings = rows.filter(r => r.resolution === "unresolved").length;
  const resolvedFindings = rows.filter(r => r.resolution === "resolved").length;
  const knownResolutionFindings = unresolvedFindings + resolvedFindings;
  const scoped = collectionIdentity(s);
  const comparableFindings = scoped === "matched" ? knownResolutionFindings : 0;
  const unresolvedDates = rows.filter(r => r.resolution === "unresolved" && r.createdAt !== null).map(r => r.createdAt!);
  const severityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0, other: 0, unknown: 0 };
  for (const r of rows) severityCounts[r.severity]++;
  const matched = integrations.filter(r => r.providerComparison === "matched");
  return {
    scopeAlias: s.scopeAlias, ownerAlias: s.ownerAlias, repositoryAlias: s.repositoryAlias,
    providerAlias: s.providerAlias, capturedAt: s.capturedAt, basis: s.basis,
    repository: {
      ...s.repository, identity: repositoryIdentity(s),
      lastSyncOffsetSeconds: s.repository.lastSyncAt === null ? null : s.repository.lastSyncAt - s.capturedAt,
    },
    findings: { state: s.findings.state, ownerAlias: s.findings.ownerAlias, repositoryAlias: s.findings.repositoryAlias, records: rows, scopeIdentity: scoped },
    integrations: { state: s.integrations.state, records: integrations },
    summary: {
      findings: rows.length, knownResolutionFindings, unresolvedFindings, resolvedFindings,
      unknownResolutionFindings: rows.length - knownResolutionFindings, comparableFindings,
      knownUnresolvedDates: unresolvedDates.length,
      earliestKnownUnresolvedCreatedAt: unresolvedDates.length ? Math.min(...unresolvedDates) : null,
      severityCounts,
      integrations: integrations.length,
      matchingProviderIntegrations: matched.length,
      differentProviderIntegrations: integrations.filter(r => r.providerComparison === "different").length,
      unknownProviderIntegrations: integrations.filter(r => r.providerComparison === "unknown").length,
      matchingProviderActive: matched.filter(r => r.activity === "active").length,
      matchingProviderInactive: matched.filter(r => r.activity === "inactive").length,
      matchingProviderUnknownStatus: matched.filter(r => r.activity === "unknown").length,
    },
    unresolvedSharePercent: comparableFindings ? pct(unresolvedFindings, comparableFindings) : null,
    resolutionCoverage: rows.length ? comparableFindings / rows.length : null,
    dataQuality: s.repository.state === "unavailable" && s.findings.state === "unavailable" && s.integrations.state === "unavailable"
      ? "unavailable" : repositoryGap(s) || findingGap(s) || integrationGap(s) ? "partial" : "complete",
  };
}

export const PreventRepositoryContextFindings = findingsShape.superRefine((f, ctx) => {
  const parsed = PreventRepositoryContextInput.safeParse({
    scopeAlias: f.scopeAlias, ownerAlias: f.ownerAlias, repositoryAlias: f.repositoryAlias,
    providerAlias: f.providerAlias, capturedAt: f.capturedAt, basis: f.basis,
    repository: {
      state: f.repository.state, outcome: f.repository.outcome, returnedOwnerAlias: f.repository.returnedOwnerAlias,
      returnedRepositoryAlias: f.repository.returnedRepositoryAlias, reportedStatus: f.repository.reportedStatus,
      scanEnabled: f.repository.scanEnabled, visibility: f.repository.visibility, lastSyncAt: f.repository.lastSyncAt,
    },
    findings: {
      state: f.findings.state, ownerAlias: f.findings.ownerAlias, repositoryAlias: f.findings.repositoryAlias,
      records: f.findings.records.map(({ alias, typeAlias, severity, reportedStatus, createdAt, exposureAlias, commitAlias, pathAlias }) =>
        ({ alias, typeAlias, severity, reportedStatus, createdAt, exposureAlias, commitAlias, pathAlias })),
    },
    integrations: {
      state: f.integrations.state,
      records: f.integrations.records.map(({ alias, providerAlias, reportedStatus, createdAt }) => ({ alias, providerAlias, reportedStatus, createdAt })),
    },
  });
  if (!parsed.success || JSON.stringify(f) !== JSON.stringify(derive(parsed.data))) {
    ctx.addIssue({ code: "custom", message: "Findings must retain canonical observations and exact identities, classifications, offsets, counts, coverage and share" });
  }
});

export function assessPreventRepositoryContext(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = PreventRepositoryContextInput.parse(raw);
  const findings = PreventRepositoryContextFindings.parse(derive(s));
  if (findings.unresolvedSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const partial = findings.dataQuality !== "complete";
  const coverage = findings.resolutionCoverage!;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, owner: s.ownerAlias, repository: s.repositoryAlias, provider: s.providerAlias,
      captured_at: s.capturedAt, source: "supplied normalized Prevent repository evidence" },
    decision: {
      verdict: partial ? "partial_prevent_repository_evidence" : "observed_prevent_repository_evidence",
      headline: findings.summary.unresolvedFindings + " / " + findings.summary.comparableFindings + " comparable supplied findings have an explicitly unresolved status.",
      score: findings.unresolvedSharePercent,
      score_semantics: "Unresolved / known-resolution supplied findings in an identity-matched repository selection (%). A descriptive resolution share, not severity, exploitability, exposure, compromise or blast radius.",
      confidence: coverage,
      counts: {
        findings: findings.summary.findings, unresolved: findings.summary.unresolvedFindings,
        resolved: findings.summary.resolvedFindings, unknown_resolution: findings.summary.unknownResolutionFindings,
        comparable: findings.summary.comparableFindings, integrations: findings.summary.integrations,
      },
      rationale: [
        "Only explicit unresolved and resolved labels enter the share. Other or unknown status is never treated as unresolved; severity has separate descriptive buckets.",
        "The collection owner and repository must both match the focal aliases. Known mismatches cannot be repaired by integration state or an independent repository lookup.",
        "Confidence is comparable / supplied finding rows, not calibrated certainty. Complete numerical coverage can coexist with incomplete or contradictory independent context.",
      ],
    },
    sources: [
      { source: "supplied_repository_lookup", status: repositoryGap(s) ? "degraded" : "ok", records: s.repository.state === "unavailable" ? 0 : 1 },
      { source: "supplied_repository_findings", status: findingGap(s) ? "degraded" : "ok", records: s.findings.records.length },
      { source: "supplied_vcs_integrations", status: integrationGap(s) ? "degraded" : "ok", records: s.integrations.records.length },
    ],
    degraded: partial ? [{
      source: "supplied_prevent_repository_evidence", code: "partial_data",
      reason: "Incomplete sources, unknown or mismatched identities, unknown applicable metadata or future times remain visible.",
      impact: "The share describes only known-resolution supplied findings for the focal repository; independent context cannot establish security or scanning effectiveness.",
      confidence_penalty: 1 - coverage,
    }] : [],
    affected: [],
    impact: "Resolution and context evidence only. No secret validity, compromise, exploitability, exposure, blast radius, onboarding readiness, scan effectiveness or financial impact is established.",
    skillPath: "packages/sentry/src/tools/tl_prevent_security_context/MIGRATION.md",
    rules: [
      "Supply one focal owner/repository/provider and at most eight findings plus eight integration observations. Source aliases are unique only within their own collection.",
      "Supply authorized, consistently normalized evidence. Completeness describes the supplied selection and does not verify paging, permissions or whole-repository history.",
      "Finding scope equality is exact and case-sensitive. Every known owner or repository mismatch is decisive; a matching remaining key never repairs it.",
      "Repository lookup identity, reported status, scanEnabled and visibility remain independent evidence. Absent or mismatched lookup context never deletes a separately scoped findings selection.",
      "Integration provider and activity are compared without inferring repository access, scan readiness or the absence of an integration outside the supplied selection.",
      "All rows and descriptive buckets survive an unscored result. Missing, empty, unavailable and mismatched evidence remain distinguishable; no zero score is fabricated.",
      "Known timestamps retain signed capture offsets. The earliest known unresolved date covers only supplied unresolved rows with known dates; future values remain evidence, not a freshness verdict.",
      "Use normalized non-sensitive aliases only. No secret values, raw source paths, commit payloads or credentials. Alias syntax alone cannot authenticate provenance or anonymization.",
      "No provider request, credential loading, file read, discovery, persistence, secret scan, code execution, rotation or remediation occurs.",
    ],
    findings,
  }, now);
}
