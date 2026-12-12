import { describe, it, expect } from "vitest";
import { z } from "zod";
import { prepareQualifiedEnvelope } from "@hugr-datadog/shared/protocol";
import {
  TOOL, PreventRepositoryContextInput, PreventRepositoryContextFindings, assessPreventRepositoryContext,
} from "./snapshot.js";

type Input = z.infer<typeof PreventRepositoryContextInput>;
type Findings = z.infer<typeof PreventRepositoryContextFindings>;
const now = () => new Date("2026-01-01T00:00:00Z");
const base = (): Input => ({
  scopeAlias: "sample", ownerAlias: "owner", repositoryAlias: "repo", providerAlias: "github",
  capturedAt: 1000, basis: "supplied_prevent_repository_findings",
  repository: {
    state: "complete", outcome: "found", returnedOwnerAlias: "owner", returnedRepositoryAlias: "repo",
    reportedStatus: "active", scanEnabled: true, visibility: "public", lastSyncAt: 900,
  },
  findings: { state: "complete", ownerAlias: "owner", repositoryAlias: "repo", records: [
    { alias: "b", typeAlias: "typeB", severity: "critical", reportedStatus: "resolved", createdAt: 100, exposureAlias: "exposureB", commitAlias: "commitB", pathAlias: "pathB" },
    { alias: "a", typeAlias: "typeA", severity: "high", reportedStatus: "unresolved", createdAt: 200, exposureAlias: "exposureA", commitAlias: "commitA", pathAlias: "pathA" },
  ] },
  integrations: { state: "complete", records: [
    { alias: "b", providerAlias: "gitlab", reportedStatus: "inactive", createdAt: 100 },
    { alias: "a", providerAlias: "github", reportedStatus: "active", createdAt: 100 },
  ] },
});
const expected = (): Findings => ({
  scopeAlias: "sample", ownerAlias: "owner", repositoryAlias: "repo", providerAlias: "github",
  capturedAt: 1000, basis: "supplied_prevent_repository_findings",
  repository: {
    state: "complete", outcome: "found", returnedOwnerAlias: "owner", returnedRepositoryAlias: "repo",
    reportedStatus: "active", scanEnabled: true, visibility: "public", lastSyncAt: 900,
    identity: "matched", lastSyncOffsetSeconds: -100,
  },
  findings: { state: "complete", ownerAlias: "owner", repositoryAlias: "repo", records: [
    { alias: "a", typeAlias: "typeA", severity: "high", reportedStatus: "unresolved", createdAt: 200, exposureAlias: "exposureA", commitAlias: "commitA", pathAlias: "pathA", resolution: "unresolved", createdOffsetSeconds: -800 },
    { alias: "b", typeAlias: "typeB", severity: "critical", reportedStatus: "resolved", createdAt: 100, exposureAlias: "exposureB", commitAlias: "commitB", pathAlias: "pathB", resolution: "resolved", createdOffsetSeconds: -900 },
  ], scopeIdentity: "matched" },
  integrations: { state: "complete", records: [
    { alias: "a", providerAlias: "github", reportedStatus: "active", createdAt: 100, providerComparison: "matched", activity: "active", createdOffsetSeconds: -900 },
    { alias: "b", providerAlias: "gitlab", reportedStatus: "inactive", createdAt: 100, providerComparison: "different", activity: "inactive", createdOffsetSeconds: -900 },
  ] },
  summary: {
    findings: 2, knownResolutionFindings: 2, unresolvedFindings: 1, resolvedFindings: 1,
    unknownResolutionFindings: 0, comparableFindings: 2, knownUnresolvedDates: 1, earliestKnownUnresolvedCreatedAt: 200,
    severityCounts: { critical: 1, high: 1, medium: 0, low: 0, info: 0, other: 0, unknown: 0 },
    integrations: 2, matchingProviderIntegrations: 1, differentProviderIntegrations: 1, unknownProviderIntegrations: 0,
    matchingProviderActive: 1, matchingProviderInactive: 0, matchingProviderUnknownStatus: 0,
  },
  unresolvedSharePercent: 50, resolutionCoverage: 1, dataQuality: "complete",
});
const nonfound = (outcome: "confirmed_absent" | "unknown", state: Input["repository"]["state"] = "complete"): Input["repository"] => ({
  state, outcome, returnedOwnerAlias: null, returnedRepositoryAlias: null,
  reportedStatus: "unknown", scanEnabled: null, visibility: "unknown", lastSyncAt: null,
});
function scored(raw: unknown = base()) {
  const result = assessPreventRepositoryContext(raw, now);
  if (result.kind !== "validated_candidate") throw Error("Expected scored repository evidence");
  const checked = prepareQualifiedEnvelope(TOOL, result.envelope, PreventRepositoryContextFindings);
  if (!checked.ok) throw Error(checked.reason);
  return result.envelope;
}
function findings(raw: unknown) {
  const result = assessPreventRepositoryContext(raw, now);
  return result.kind === "validated_candidate" ? result.envelope.findings : result.findings;
}

describe(TOOL, () => {
  it("retains complete handwritten findings and separates resolution from severity and integration context", () => {
    const e = scored();
    expect(e.findings).toEqual(expected());
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.degraded).toEqual([]);
    expect(e.next_actions).toEqual([]);
    expect(e.impact.blast_radius).toEqual({ operational_impact_known: false });
  });

  it("returns a real zero score for a known all-resolved selection", () => {
    const s = base(); s.findings.records.forEach(r => { r.reportedStatus = "resolved"; });
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 0, confidence: 1 });
    expect(e.findings.summary).toMatchObject({ knownResolutionFindings: 2, unresolvedFindings: 0, resolvedFindings: 2, knownUnresolvedDates: 0, earliestKnownUnresolvedCreatedAt: null });
    expect(e.findings.summary.severityCounts.critical).toBe(1);
  });

  it("returns 100 only for an entirely unresolved known-resolution selection", () => {
    const s = base(); s.findings.records.forEach(r => { r.reportedStatus = "unresolved"; });
    expect(scored(s).decision).toMatchObject({ score: 100, confidence: 1 });
    expect(findings(s).summary).toMatchObject({ knownUnresolvedDates: 2, earliestKnownUnresolvedCreatedAt: 100 });
  });

  it("does not treat other or unknown status as unresolved or dilute the known-resolution denominator", () => {
    const s = base();
    s.findings.records.push({ ...s.findings.records[0]!, alias: "c", reportedStatus: "other" }, { ...s.findings.records[0]!, alias: "d", reportedStatus: "unknown" });
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 50, confidence: 0.5 });
    expect(e.findings.summary).toMatchObject({ findings: 4, knownResolutionFindings: 2, unknownResolutionFindings: 2, comparableFindings: 2 });
    expect(e.findings.findings.records.map(r => r.resolution)).toEqual(["unresolved", "resolved", "unknown", "unknown"]);
    expect(e.findings.dataQuality).toBe("partial");
  });

  it.each(["repository", "findings", "integrations"] as const)("retains descriptive arithmetic with partial %s source", family => {
    const s = base(); s[family].state = "partial";
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.findings.dataQuality).toBe("partial");
    expect(e.findings.findings.records).toEqual(expected().findings.records);
  });

  it("retains a correctly scoped findings selection beside an explicitly absent repository lookup", () => {
    const s = base(); s.repository = nonfound("confirmed_absent");
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.findings.repository).toEqual({ ...s.repository, identity: "confirmed_absent", lastSyncOffsetSeconds: null });
    expect(e.findings.dataQuality).toBe("complete");
  });

  it.each(["returnedOwnerAlias", "returnedRepositoryAlias"] as const)("keeps a %s mismatch as independent context", key => {
    const s = base(); s.repository[key] = "different";
    const e = scored(s);
    expect(e.findings.repository.identity).toBe("mismatch");
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("retains known finding evidence when the repository lookup is unknown or unavailable", () => {
    for (const state of ["complete", "partial", "unavailable"] as const) {
      const s = base(); s.repository = nonfound("unknown", state);
      const e = scored(s);
      expect(e.findings.repository.identity).toBe("unknown");
      expect(e.findings.summary.comparableFindings).toBe(2);
      expect(e.findings.dataQuality).toBe("partial");
    }
  });

  it.each(["ownerAlias", "repositoryAlias"] as const)("does not score known statuses from a mismatched collection %s", key => {
    const s = base(); s.findings[key] = "different";
    const result = assessPreventRepositoryContext(s, now);
    expect(result.kind).toBe("not_scored");
    const f = findings(s);
    expect(f.findings.scopeIdentity).toBe("mismatch");
    expect(f.findings.records).toEqual(expected().findings.records);
    expect(f.summary).toEqual({ ...expected().summary, comparableFindings: 0 });
    expect(f.unresolvedSharePercent).toBeNull();
    expect(f.resolutionCoverage).toBe(0);
  });

  it.each(["ownerAlias", "repositoryAlias"] as const)("does not infer missing collection %s from the repository lookup", key => {
    const s = base(); s.findings[key] = null;
    expect(assessPreventRepositoryContext(s, now).kind).toBe("not_scored");
    expect(findings(s)).toMatchObject({ findings: { scopeIdentity: "unknown" }, unresolvedSharePercent: null, resolutionCoverage: 0, dataQuality: "partial" });
  });

  it("gives a known scope mismatch precedence over a missing other key, in either direction", () => {
    for (const [ownerAlias, repositoryAlias] of [["different", null], [null, "different"]] as const) {
      const s = base(); s.findings.ownerAlias = ownerAlias; s.findings.repositoryAlias = repositoryAlias;
      expect(findings(s).findings.scopeIdentity).toBe("mismatch");
    }
  });

  it("keeps other and unknown statuses as complete unscored evidence with zero numerical coverage", () => {
    const s = base(); s.findings.records[0]!.reportedStatus = "other"; s.findings.records[1]!.reportedStatus = "unknown";
    const r = assessPreventRepositoryContext(s, now);
    expect(r.kind).toBe("not_scored");
    expect(findings(s)).toMatchObject({ summary: { findings: 2, knownResolutionFindings: 0, unknownResolutionFindings: 2, comparableFindings: 0, knownUnresolvedDates: 0 }, unresolvedSharePercent: null, resolutionCoverage: 0 });
    expect(findings(s).integrations.records).toEqual(expected().integrations.records);
  });

  it("distinguishes complete empty, partial empty and unavailable findings without manufacturing a zero score", () => {
    for (const state of ["complete", "partial", "unavailable"] as const) {
      const s = base(); s.findings.state = state; s.findings.records = [];
      if (state === "unavailable") { s.findings.ownerAlias = null; s.findings.repositoryAlias = null; }
      expect(assessPreventRepositoryContext(s, now).kind).toBe("not_scored");
      const f = findings(s);
      expect(f.findings.state).toBe(state);
      expect(f.unresolvedSharePercent).toBeNull(); expect(f.resolutionCoverage).toBeNull();
      expect(f.dataQuality).toBe(state === "complete" ? "complete" : "partial");
      expect(f.integrations.records).toEqual(expected().integrations.records);
    }
  });

  it("reports unavailable quality only when all three sources are unavailable", () => {
    const s = base(); s.repository = nonfound("unknown", "unavailable");
    s.findings = { state: "unavailable", ownerAlias: null, repositoryAlias: null, records: [] };
    s.integrations = { state: "unavailable", records: [] };
    expect(findings(s)).toMatchObject({ dataQuality: "unavailable", unresolvedSharePercent: null, resolutionCoverage: null });
    s.integrations.state = "complete";
    expect(findings(s).dataQuality).toBe("partial");
  });

  it("compares provider aliases exactly while preserving unknown activity and unrelated integration rows", () => {
    const s = base(); s.integrations.records = [
      { alias: "e", providerAlias: null, reportedStatus: "active", createdAt: 100 },
      { alias: "d", providerAlias: "GitHub", reportedStatus: "active", createdAt: 100 },
      { alias: "c", providerAlias: "github", reportedStatus: "other", createdAt: 100 },
      { alias: "b", providerAlias: "github", reportedStatus: "inactive", createdAt: 100 },
      { alias: "a", providerAlias: "github", reportedStatus: "active", createdAt: 100 },
      { alias: "f", providerAlias: "github", reportedStatus: "unknown", createdAt: 100 },
    ];
    const f = findings(s);
    expect(f.integrations.records.map(r => r.providerComparison)).toEqual(["matched", "matched", "matched", "different", "unknown", "matched"]);
    expect(f.integrations.records.map(r => r.activity)).toEqual(["active", "inactive", "unknown", "active", "active", "unknown"]);
    expect(f.summary).toMatchObject({ integrations: 6, matchingProviderIntegrations: 4, differentProviderIntegrations: 1, unknownProviderIntegrations: 1, matchingProviderActive: 1, matchingProviderInactive: 1, matchingProviderUnknownStatus: 2 });
    expect(f.unresolvedSharePercent).toBe(50);
  });

  it("retains known false scan settings and other repository labels without inferring scanning readiness", () => {
    const s = base(); s.repository.scanEnabled = false; s.repository.reportedStatus = "other"; s.repository.visibility = "other";
    s.findings.records[0]!.severity = "other";
    const e = scored(s);
    expect(e.findings.repository).toMatchObject({ scanEnabled: false, reportedStatus: "other", visibility: "other" });
    expect(e.findings.summary.severityCounts).toEqual({ critical: 0, high: 1, medium: 0, low: 0, info: 0, other: 1, unknown: 0 });
    expect(e.findings.dataQuality).toBe("complete");
    expect(e.next_actions).toEqual([]);
  });

  it.each(["typeAlias", "createdAt", "exposureAlias", "commitAlias", "pathAlias"] as const)("retains unknown finding %s without erasing a known resolution", key => {
    const s = base(); s.findings.records[0]![key] = null;
    const e = scored(s);
    expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(e.findings.findings.records[1]![key]).toBeNull();
    expect(e.findings.dataQuality).toBe("partial");
  });

  it("preserves all seven severity buckets independently of resolution and scope", () => {
    const s = base();
    s.findings.records = (["critical", "high", "medium", "low", "info", "other", "unknown"] as const).map((severity, i) => ({ ...s.findings.records[0]!, alias: "f" + i, severity }));
    s.findings.ownerAlias = "different";
    const f = findings(s);
    expect(f.summary.severityCounts).toEqual({ critical: 1, high: 1, medium: 1, low: 1, info: 1, other: 1, unknown: 1 });
    expect(f.summary).toMatchObject({ resolvedFindings: 7, comparableFindings: 0 });
    expect(f.unresolvedSharePercent).toBeNull();
  });

  it("keeps unknown context metadata on unused integration rows and repository fields", () => {
    const mutations: Array<(s: Input) => void> = [
      s => { s.repository.reportedStatus = "unknown"; }, s => { s.repository.scanEnabled = null; },
      s => { s.repository.visibility = "unknown"; }, s => { s.repository.lastSyncAt = null; },
      s => { s.integrations.records[0]!.providerAlias = null; }, s => { s.integrations.records[0]!.createdAt = null; },
      s => { s.integrations.records[0]!.reportedStatus = "other"; }, s => { s.integrations.records[0]!.reportedStatus = "unknown"; },
    ];
    for (const mutate of mutations) {
      const s = base(); mutate(s); const e = scored(s);
      expect(e.findings.dataQuality).toBe("partial");
      expect(e.decision).toMatchObject({ score: 50, confidence: 1 });
    }
  });

  it("preserves signed future offsets and does not silently exclude future unresolved dates", () => {
    const s = base(); s.findings.records[1]!.createdAt = 1200;
    s.repository.lastSyncAt = 1100; s.integrations.records[0]!.createdAt = 1000;
    s.integrations.records[1]!.createdAt = 1300;
    const f = findings(s);
    expect(f.repository.lastSyncOffsetSeconds).toBe(100);
    expect(f.findings.records.map(r => r.createdOffsetSeconds)).toEqual([200, -900]);
    expect(f.integrations.records.map(r => r.createdOffsetSeconds)).toEqual([300, 0]);
    expect(f.summary.earliestKnownUnresolvedCreatedAt).toBe(1200);
    expect(f.unresolvedSharePercent).toBe(50); expect(f.dataQuality).toBe("partial");
  });

  it("computes the earliest known date only over explicitly unresolved supplied rows", () => {
    const s = base(); s.findings.records = [
      { ...s.findings.records[0]!, alias: "a", reportedStatus: "unresolved", createdAt: 300 },
      { ...s.findings.records[0]!, alias: "b", reportedStatus: "unresolved", createdAt: null },
      { ...s.findings.records[0]!, alias: "c", reportedStatus: "resolved", createdAt: 100 },
      { ...s.findings.records[0]!, alias: "d", reportedStatus: "other", createdAt: 50 },
    ];
    const e = scored(s);
    expect(e.findings.summary).toMatchObject({ knownUnresolvedDates: 1, earliestKnownUnresolvedCreatedAt: 300, unresolvedFindings: 2, resolvedFindings: 1, unknownResolutionFindings: 1 });
    expect(e.decision).toMatchObject({ score: 66.67, confidence: 0.75 });
    s.findings.records[0]!.createdAt = null;
    expect(findings(s).summary.earliestKnownUnresolvedCreatedAt).toBeNull();
  });

  it("does not allow case changes in collection identities to fill the focal denominator", () => {
    const s = base(); s.findings.ownerAlias = "Owner";
    expect(findings(s).findings.scopeIdentity).toBe("mismatch");
    expect(assessPreventRepositoryContext(s, now).kind).toBe("not_scored");
  });

  it("is deterministic, ASCII ordered and independent of report time without input mutation", () => {
    const s = base(); const before = JSON.stringify(s); const first = scored(s);
    const reordered = structuredClone(s); reordered.findings.records.reverse(); reordered.integrations.records.reverse();
    expect(scored(reordered)).toEqual(first); expect(JSON.stringify(s)).toBe(before);
    const later = assessPreventRepositoryContext(s, () => new Date("2028-01-01T00:00:00Z"));
    if (later.kind !== "validated_candidate") throw Error("Expected scored");
    expect(later.envelope.findings).toEqual(first.findings); expect(later.envelope.decision).toEqual(first.decision);
    expect(later.envelope.generated_at).not.toBe(first.generated_at);
    s.findings.records = ["a", "_", "Z", "A", "0", "-"].map(alias => ({ ...s.findings.records[0]!, alias }));
    expect(findings(s).findings.records.map(r => r.alias)).toEqual(["-", "0", "A", "Z", "_", "a"]);
  });

  it("rejects excess rows and duplicate aliases per namespace but accepts cross-source aliases", () => {
    expect(PreventRepositoryContextInput.safeParse(base()).success).toBe(true);
    for (const family of ["findings", "integrations"] as const) {
      const s = base();
      const source = s[family];
      const duplicate = { ...s, [family]: { ...source, records: [source.records[0], source.records[0]] } };
      const excessive = { ...s, [family]: { ...source, records: Array.from({ length: 9 }, (_, i) => ({ ...source.records[0], alias: "r" + i })) } };
      expect(PreventRepositoryContextInput.safeParse(duplicate).success).toBe(false);
      expect(PreventRepositoryContextInput.safeParse(excessive).success).toBe(false);
    }
  });

  it("rejects observations attached to unavailable sources and asserted scope on unavailable findings", () => {
    for (const family of ["findings", "integrations"] as const) {
      const s = base(); s[family].state = "unavailable";
      expect(PreventRepositoryContextInput.safeParse(s).success).toBe(false);
    }
    for (const scope of [{ ownerAlias: "owner", repositoryAlias: null }, { ownerAlias: null, repositoryAlias: "repo" }]) {
      const s = base(); s.findings = { state: "unavailable", ...scope, records: [] };
      expect(PreventRepositoryContextInput.safeParse(s).success).toBe(false);
    }
    for (const outcome of ["found", "confirmed_absent"] as const) {
      const s = base(); s.repository = outcome === "found" ? { ...s.repository, state: "unavailable" } : nonfound(outcome, "unavailable");
      expect(PreventRepositoryContextInput.safeParse(s).success).toBe(false);
    }
  });

  it("requires both returned identities for found lookups and null/unknown placeholders for other outcomes", () => {
    for (const field of ["returnedOwnerAlias", "returnedRepositoryAlias"] as const) {
      const s = base(); s.repository[field] = null;
      expect(PreventRepositoryContextInput.safeParse(s).success).toBe(false);
    }
    const assertions = { returnedOwnerAlias: "owner", returnedRepositoryAlias: "repo", reportedStatus: "active", scanEnabled: false, visibility: "private", lastSyncAt: 1 };
    for (const outcome of ["confirmed_absent", "unknown"] as const) {
      for (const [field, value] of Object.entries(assertions)) {
        const s = base();
        expect(PreventRepositoryContextInput.safeParse({ ...s, repository: { ...nonfound(outcome), [field]: value } }).success).toBe(false);
      }
    }
  });

  it("rejects malformed aliases, epochs, enums, booleans and unsupported basis", () => {
    for (const value of ["", "x".repeat(49), "path/raw", "a b", "é", "a\n", 1, null]) {
      expect(PreventRepositoryContextInput.safeParse({ ...base(), ownerAlias: value }).success).toBe(false);
    }
    for (const value of [0, -1, 4_102_444_801, 1.5, NaN, Infinity, "1000", null]) {
      expect(PreventRepositoryContextInput.safeParse({ ...base(), capturedAt: value }).success).toBe(false);
    }
    for (const invalid of [
      { ...base(), basis: "whole_account_security" },
      { ...base(), repository: { ...base().repository, scanEnabled: "false" } },
      { ...base(), repository: { ...base().repository, lastSyncAt: 0 } },
      { ...base(), findings: { ...base().findings, records: [{ ...base().findings.records[0], createdAt: 4_102_444_801 }] } },
      { ...base(), findings: { ...base().findings, records: [{ ...base().findings.records[0], severity: "severe" }] } },
      { ...base(), findings: { ...base().findings, records: [{ ...base().findings.records[0], reportedStatus: "active" }] } },
      { ...base(), integrations: { ...base().integrations, records: [{ ...base().integrations.records[0], createdAt: -1 }] } },
    ]) expect(PreventRepositoryContextInput.safeParse(invalid).success).toBe(false);
  });

  it("requires all fields and rejects unsupported raw payload fields at every object boundary", () => {
    const s = base();
    const { capturedAt: _capturedAt, ...missing } = s;
    expect(PreventRepositoryContextInput.safeParse(missing).success).toBe(false);
    for (const field of ["secret", "token", "raw", "filePath", "commitSha", "payload"]) {
      const extra = { [field]: "unsupported" };
      for (const invalid of [
        { ...s, ...extra }, { ...s, repository: { ...s.repository, ...extra } },
        { ...s, findings: { ...s.findings, ...extra } }, { ...s, integrations: { ...s.integrations, ...extra } },
        { ...s, findings: { ...s.findings, records: [{ ...s.findings.records[0], ...extra }] } },
        { ...s, integrations: { ...s.integrations, records: [{ ...s.integrations.records[0], ...extra }] } },
      ]) expect(PreventRepositoryContextInput.safeParse(invalid).success).toBe(false);
    }
  });

  it("rejects forged derived identities, resolution, activity, ordering, offsets, counts and quality", () => {
    const mutations: Array<(f: Findings) => void> = [
      f => { f.repository.identity = "mismatch"; }, f => { f.repository.lastSyncOffsetSeconds = 100; },
      f => { f.findings.scopeIdentity = "unknown"; }, f => { f.findings.records[0]!.resolution = "resolved"; },
      f => { f.findings.records[0]!.createdOffsetSeconds = 800; }, f => { f.findings.records.reverse(); },
      f => { f.integrations.records[0]!.providerComparison = "different"; }, f => { f.integrations.records[0]!.activity = "inactive"; },
      f => { f.integrations.records[0]!.createdOffsetSeconds = 900; }, f => { f.integrations.records.reverse(); },
      f => { f.summary.earliestKnownUnresolvedCreatedAt = 100; }, f => { f.unresolvedSharePercent = 0; },
      f => { f.resolutionCoverage = 0.5; }, f => { f.dataQuality = "partial"; },
    ];
    const keys = ["findings", "knownResolutionFindings", "unresolvedFindings", "resolvedFindings", "unknownResolutionFindings", "comparableFindings", "knownUnresolvedDates", "integrations", "matchingProviderIntegrations", "differentProviderIntegrations", "unknownProviderIntegrations", "matchingProviderActive", "matchingProviderInactive", "matchingProviderUnknownStatus"] as const;
    for (const key of keys) mutations.push(f => { f.summary[key] += 1; });
    for (const key of ["critical", "high", "medium", "low", "info", "other", "unknown"] as const) mutations.push(f => { f.summary.severityCounts[key] += 1; });
    for (const mutate of mutations) { const f = expected(); mutate(f); expect(PreventRepositoryContextFindings.safeParse(f).success).toBe(false); }
    expect(PreventRepositoryContextFindings.safeParse(expected()).success).toBe(true);
    expect(PreventRepositoryContextFindings.safeParse({ ...expected(), hidden: true }).success).toBe(false);
  });

  it("retains maximum-cardinality dense, sparse, mixed and complete unscored evidence under the canonical cap", () => {
    const alias = (prefix: string, n = 0) => (prefix + n).padEnd(48, "x");
    const s: Input = {
      scopeAlias: alias("s"), ownerAlias: alias("o"), repositoryAlias: alias("r"), providerAlias: alias("p"), capturedAt: 4_102_444_800,
      basis: "supplied_prevent_repository_findings",
      repository: { state: "complete", outcome: "found", returnedOwnerAlias: alias("o"), returnedRepositoryAlias: alias("r"), reportedStatus: "inactive", scanEnabled: false, visibility: "private", lastSyncAt: 1 },
      findings: { state: "complete", ownerAlias: alias("o"), repositoryAlias: alias("r"), records: Array.from({ length: 8 }, (_, i) => ({
        alias: alias("f", i), typeAlias: alias("t", i), severity: i % 2 ? "critical" : "medium", reportedStatus: i % 2 ? "resolved" : "unresolved",
        createdAt: i % 2 ? 4_102_444_800 : 1, exposureAlias: alias("e", i), commitAlias: alias("c", i), pathAlias: alias("h", i),
      })) },
      integrations: { state: "complete", records: Array.from({ length: 8 }, (_, i) => ({
        alias: alias("i", i), providerAlias: i % 2 ? alias("p") : alias("q", i), reportedStatus: i % 2 ? "inactive" : "active", createdAt: 1,
      })) },
    };
    const dense = scored(s);
    const sparseInput = structuredClone(s);
    sparseInput.findings.records.forEach((r, i) => {
      r.typeAlias = null; r.severity = "unknown"; r.createdAt = null; r.exposureAlias = null; r.commitAlias = null; r.pathAlias = null;
      r.reportedStatus = i ? "unknown" : "unresolved";
    });
    sparseInput.integrations.records.forEach(r => { r.providerAlias = null; r.reportedStatus = "unknown"; r.createdAt = null; });
    const sparse = scored(sparseInput);
    const mixedInput = structuredClone(s); mixedInput.capturedAt = 1; mixedInput.repository.returnedOwnerAlias = alias("z");
    mixedInput.findings.state = "partial"; mixedInput.integrations.state = "partial";
    mixedInput.findings.records.forEach((r, i) => { if (i % 3 === 0) r.reportedStatus = "other"; if (i % 3 === 1) r.createdAt = null; });
    mixedInput.integrations.records.forEach((r, i) => { r.providerAlias = i % 2 ? alias("p") : null; if (i % 2) r.reportedStatus = "other"; });
    const mixed = scored(mixedInput);
    const unknownInput = structuredClone(s); unknownInput.findings.ownerAlias = alias("z");
    const unscored = assessPreventRepositoryContext(unknownInput, now);
    if (unscored.kind !== "not_scored") throw Error("Expected full unscored record");
    const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
    const sizes = [dense, sparse, mixed].map(e => {
      const checked = prepareQualifiedEnvelope(TOOL, e, PreventRepositoryContextFindings);
      if (!checked.ok) throw Error(checked.reason);
      expect(e.findings.findings.records).toHaveLength(8); expect(e.findings.integrations.records).toHaveLength(8);
      return checked.utf8Bytes;
    });
    expect(dense.decision).toMatchObject({ score: 50, confidence: 1 });
    expect(sparse.decision).toMatchObject({ score: 100, confidence: 0.125 });
    expect(mixed.decision).toMatchObject({ score: 40, confidence: 0.625 });
    expect(unscored.findings.summary).toMatchObject({ findings: 8, knownResolutionFindings: 8, unresolvedFindings: 4, resolvedFindings: 4, comparableFindings: 0, integrations: 8 });
    expect(unscored.findings.findings.records).toEqual(dense.findings.findings.records);
    expect(unscored.findings.integrations.records).toEqual(dense.findings.integrations.records);
    const unscoredBytes = bytes({ protocol: "hugr/unscored/1", tool: TOOL, error: "insufficient_evidence", findings: unscored.findings });
    for (const n of [...sizes, unscoredBytes]) expect(n).toBeLessThan(20_000);
    expect(dense.findings.repository.lastSyncOffsetSeconds).toBe(-4_102_444_799);
    expect(mixed.findings.findings.records[3]!.createdOffsetSeconds).toBe(4_102_444_799);
    console.info("HUGR_PREVENT_REPOSITORY_CONTEXT_BOUND " + JSON.stringify({
      tool: TOOL, findings: 8, integrations: 8, aliasLength: 48, inputBytes: bytes(s),
      denseBytes: sizes[0], sparseBytes: sizes[1], mixedBytes: sizes[2], unscoredBytes,
      providerCalls: 0, providerCallBasis: "source_review_only",
    }));
  });
});
