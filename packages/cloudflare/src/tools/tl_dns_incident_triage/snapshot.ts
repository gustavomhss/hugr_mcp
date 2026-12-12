// Exact owner/type selection evidence only. No DNS probing, provider access,
// DNSSEC validation, incident cause or executable remediation.
import { z } from "zod";
import { compare, pct, snapshotReport, type SnapshotReport } from "@hugr-datadog/shared/protocol/snapshot";
import {
  DnsRecordSelectionEvidenceInput, DnsRecordSelectionEvidenceFindingsBase, queryFinding,
  type DnsRecordSelectionEvidenceInputValue as Input,
  type DnsRecordSelectionEvidenceFindingsValue as Findings,
} from "./snapshot.schemas.js";

export { DnsRecordSelectionEvidenceInput };
export const TOOL = "cf_dns_record_selection_evidence_snapshot";

function relation(q: Input["queries"][number], r: Input["records"][number]) {
  if ((r.ownerRef.state === "known" && r.ownerRef.alias !== q.ownerAlias)
    || (r.recordType !== "unknown" && r.recordType !== q.recordType)) return "excluded";
  return r.ownerRef.state === "known" && r.recordType !== "unknown" ? "matched" : "unresolved";
}
const zoneUnknown = (s: Input) => s.zone.status === "unknown" || s.zone.paused === null;
const secondaryUnknown = (s: Input) => s.secondary.state === "unknown"
  || (s.secondary.state === "configured" && (s.secondary.peerCount === null || s.secondary.checkedAt === null));

function derive(s: Input): Findings {
  const orderedRecords = [...s.records].sort((a, b) => compare(a.alias, b.alias));
  const queries: z.infer<typeof queryFinding>[] = [...s.queries].sort((a, b) => compare(a.alias, b.alias)).map(q => {
    const matchingRecordIndexes: number[] = [], unresolvedRecordIndexes: number[] = [];
    orderedRecords.forEach((r, i) => {
      const result = relation(q, r);
      if (result === "matched") matchingRecordIndexes.push(i);
      if (result === "unresolved") unresolvedRecordIndexes.push(i);
    });
    let classification: z.infer<typeof queryFinding>["classification"], reason: z.infer<typeof queryFinding>["reason"];
    if (matchingRecordIndexes.length > 0) {
      classification = "observed_present"; reason = "matching_records";
    } else if (s.recordsState === "complete" && unresolvedRecordIndexes.length === 0) {
      classification = "no_match_in_complete_selection"; reason = "complete_selection_without_match";
    } else {
      classification = "unknown";
      reason = s.recordsState === "unavailable" ? "record_source_unavailable"
        : s.recordsState !== "complete" && unresolvedRecordIndexes.length > 0 ? "incomplete_selection_and_unresolved_keys"
        : s.recordsState !== "complete" ? "incomplete_record_selection" : "unresolved_record_keys";
    }
    return { ...q, matchingRecordIndexes, unresolvedRecordIndexes, classification, reason };
  });
  const records = orderedRecords.map((r, i) => ({
    ...r,
    matchingQueryIndexes: queries.flatMap((q, j) => q.matchingRecordIndexes.includes(i) ? [j] : []),
    unresolvedQueryIndexes: queries.flatMap((q, j) => q.unresolvedRecordIndexes.includes(i) ? [j] : []),
  }));
  const presentQueries = queries.filter(q => q.classification === "observed_present").length;
  const noMatchQueries = queries.filter(q => q.classification === "no_match_in_complete_selection").length;
  const determinateQueries = presentQueries + noMatchQueries;
  const matchedRecords = records.filter(r => r.matchingQueryIndexes.length > 0).length;
  const unresolvedRecords = records.filter(r => r.unresolvedQueryIndexes.length > 0).length;
  const counts = {
    selectedQueries: queries.length, presentQueries, noMatchQueries,
    unknownQueries: queries.length - determinateQueries, determinateQueries,
    suppliedRecords: records.length, matchedRecords, unresolvedRecords,
    unusedRecords: records.length - matchedRecords - unresolvedRecords,
    unknownOwnerReferences: records.filter(r => r.ownerRef.state === "unknown").length,
    unknownRecordTypes: records.filter(r => r.recordType === "unknown").length,
    unknownProxiedFlags: records.filter(r => r.proxied === null).length,
    unknownModifiedTimes: records.filter(r => r.modifiedAt === null).length,
  };
  const partial = [s.selectionState, s.recordsState, s.zoneState, s.dnssecState, s.secondaryState].some(state => state !== "complete")
    || counts.unknownQueries > 0 || counts.unknownOwnerReferences > 0 || counts.unknownRecordTypes > 0
    || counts.unknownProxiedFlags > 0 || counts.unknownModifiedTimes > 0
    || zoneUnknown(s) || s.dnssecStatus === "unknown" || secondaryUnknown(s);
  return {
    ...s, queries, records, counts,
    coverage: { state: partial ? "partial" : "complete", queryResolutionFraction: queries.length > 0 ? determinateQueries / queries.length : null },
    noMatchSharePercent: determinateQueries > 0 ? pct(noMatchQueries, determinateQueries) : null,
  };
}

export const DnsRecordSelectionEvidenceFindings = DnsRecordSelectionEvidenceFindingsBase.superRefine((f, ctx) => {
  const { queries, records, counts: _counts, coverage: _coverage, noMatchSharePercent: _share, ...base } = f;
  const parsed = DnsRecordSelectionEvidenceInput.safeParse({
    ...base,
    queries: queries.map(({ matchingRecordIndexes: _matched, unresolvedRecordIndexes: _unresolved,
      classification: _classification, reason: _reason, ...q }) => q),
    records: records.map(({ matchingQueryIndexes: _matched, unresolvedQueryIndexes: _unresolved, ...r }) => r),
  });
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: "Findings contain inconsistent source observations" });
    return;
  }
  const expected = derive(parsed.data);
  for (const key of ["queries", "records", "counts", "coverage", "noMatchSharePercent"] as const) {
    if (JSON.stringify(f[key]) !== JSON.stringify(expected[key])) ctx.addIssue({ code: "custom", path: [key], message: "Derived evidence must match retained observations" });
  }
});

export function assessDnsRecordSelectionEvidence(raw: unknown, now: () => Date = () => new Date()): SnapshotReport<Findings> {
  const s = DnsRecordSelectionEvidenceInput.parse(raw);
  const findings = DnsRecordSelectionEvidenceFindings.parse(derive(s));
  if (findings.noMatchSharePercent === null) return { kind: "not_scored", reason: "insufficient_evidence", findings };
  const confidence = findings.coverage.queryResolutionFraction!;
  const partial = findings.coverage.state === "partial";
  const recordMetadataUnknown = findings.counts.unknownOwnerReferences + findings.counts.unknownRecordTypes
    + findings.counts.unknownProxiedFlags + findings.counts.unknownModifiedTimes > 0;
  return snapshotReport({
    tool: TOOL,
    scope: { scope: s.scopeAlias, zone: s.zoneAlias, captured_at: s.capturedAt, source: "supplied owner/type selection evidence" },
    decision: {
      verdict: partial ? "partial_dns_selection_evidence" : "observed_dns_selection_evidence",
      headline: findings.counts.noMatchQueries + " / " + findings.counts.determinateQueries + " determinate selected owner/type queries have no match in the supplied complete record selection.",
      score: findings.noMatchSharePercent,
      score_semantics: "Queries with no match in a complete supplied record selection / determinate selected queries (%). A bounded selection fraction, not DNS resolution failure, configuration correctness, DNSSEC validity, risk or incident cause.",
      confidence, counts: findings.counts,
      rationale: [
        "An exact known owner alias and selected record type establish observed presence, independently of metadata and incomplete context. Multiple record witnesses count once per selected query.",
        "One known incompatible owner or type excludes a row even if the other component is unknown. Otherwise unknown keys remain explicit possible matches and block only the corresponding negative selections.",
        "No-match findings require a complete supplied record selection and no compatible unresolved rows. Context flags, record counts, timestamps and unused observations never add to the query denominator or establish an operational cause.",
      ],
    },
    sources: [
      { source: "supplied_dns_queries", status: s.selectionState === "complete" ? "ok" : "degraded", records: s.queries.length },
      { source: "supplied_dns_records", status: s.recordsState === "complete" && !recordMetadataUnknown ? "ok" : "degraded", records: s.records.length },
      { source: "supplied_zone_context", status: s.zoneState === "complete" && !zoneUnknown(s) ? "ok" : "degraded", records: s.zoneState === "unavailable" ? 0 : 1 },
      { source: "supplied_dnssec_context", status: s.dnssecState === "complete" && s.dnssecStatus !== "unknown" ? "ok" : "degraded", records: s.dnssecState === "unavailable" ? 0 : 1 },
      { source: "supplied_secondary_context", status: s.secondaryState === "complete" && !secondaryUnknown(s) ? "ok" : "degraded", records: s.secondaryState === "unavailable" ? 0 : 1 },
    ],
    degraded: partial ? [{
      source: s.basis, code: "partial_data", reason: "Incomplete source selections, unresolved keys or unknown metadata remain visible, including unused rows.",
      impact: "Only determinate selected owner/type observations contribute to the share. Independent unknown context can coexist with full query coverage.",
      confidence_penalty: 1 - confidence,
    }] : [],
    affected: [],
    impact: "Supplied record-selection evidence only; no resolution outage, deletion, propagation failure, DNSSEC chain validity, firewall interference, synchronization cause or affected resource is established.",
    skillPath: "packages/cloudflare/src/tools/tl_dns_incident_triage/MIGRATION.md",
    rules: [
      "Supply at most 8 unique owner/type queries and 12 records in one caller-normalized zone scope. Completeness covers the supplied selection only; no provenance, authoritative inventory or paging completion is verified.",
      "Use stable non-sensitive aliases. Matching is case-sensitive alias equality and one of eight explicit record types; other is a known excluded type, while unknown remains distinct. No DNS names, record contents, addresses, keys or credentials are accepted as dedicated fields.",
      "Zone status, paused flags, reported DNSSEC status and configured/not_configured/unknown secondary observations remain independent. Known error, disabled, paused or zero-peer observations are not diagnoses; unavailable context cannot masquerade as explicit absence.",
      "Retain all matched, unresolved and unused records and both witness directions. Timestamps and proxy flags are separate observations; no freshness, temporal alignment, query success or causal equivalence follows from them.",
      "No network probe, domain lookup, provider client, DNSSEC verification, credential access, file read, persistence, executable action or remediation is performed.",
    ], findings,
  }, now);
}
