// Strict local normalized observations; these are not live provider API schemas.
import { z } from "zod";
import { observationId, epochSeconds, sourceState } from "@hugr-datadog/shared/protocol/snapshot";

const selectedType = z.enum(["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SRV", "CAA"]);
const recordType = z.enum(["A", "AAAA", "CNAME", "MX", "TXT", "NS", "SRV", "CAA", "other", "unknown"]);
const ownerRef = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("known"), alias: observationId }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const query = z.strictObject({ alias: observationId, ownerAlias: observationId, recordType: selectedType });
const record = z.strictObject({
  alias: observationId, ownerRef, recordType, proxied: z.boolean().nullable(), modifiedAt: epochSeconds.nullable(),
});
const zone = z.strictObject({
  status: z.enum(["active", "pending", "initializing", "moved", "deleted", "deactivated", "other", "unknown"]),
  paused: z.boolean().nullable(),
});
const secondary = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("configured"), peerCount: z.number().int().min(0).max(1_000_000_000).nullable(), checkedAt: epochSeconds.nullable() }),
  z.strictObject({ state: z.literal("not_configured") }),
  z.strictObject({ state: z.literal("unknown") }),
]);
const context = {
  scopeAlias: observationId, zoneAlias: observationId, capturedAt: epochSeconds,
  basis: z.literal("supplied_dns_record_selection_evidence"),
  selectionState: sourceState, recordsState: sourceState,
  zoneState: sourceState, zone,
  dnssecState: sourceState, dnssecStatus: z.enum(["active", "disabled", "pending", "error", "other", "unknown"]),
  secondaryState: sourceState, secondary,
};

export const DnsRecordSelectionEvidenceInput = z.strictObject({
  ...context, queries: z.array(query).max(8), records: z.array(record).max(12),
}).superRefine((s, ctx) => {
  for (const [path, state, identities] of [
    ["queries", s.selectionState, s.queries.map(r => r.alias)],
    ["records", s.recordsState, s.records.map(r => r.alias)],
  ] as const) {
    if (new Set(identities).size !== identities.length) ctx.addIssue({ code: "custom", path: [path], message: "Duplicate observation alias" });
    if (state === "unavailable" && identities.length > 0) ctx.addIssue({ code: "custom", path: [path], message: "Unavailable source must be empty" });
  }
  if (new Set(s.queries.map(r => r.ownerAlias + ":" + r.recordType)).size !== s.queries.length) {
    ctx.addIssue({ code: "custom", path: ["queries"], message: "Duplicate selected owner/type tuple" });
  }
  if (s.zoneState === "unavailable" && (s.zone.status !== "unknown" || s.zone.paused !== null)) {
    ctx.addIssue({ code: "custom", path: ["zone"], message: "Unavailable zone context must be unknown" });
  }
  if (s.dnssecState === "unavailable" && s.dnssecStatus !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["dnssecStatus"], message: "Unavailable DNSSEC context must be unknown" });
  }
  if (s.secondaryState === "unavailable" && s.secondary.state !== "unknown") {
    ctx.addIssue({ code: "custom", path: ["secondary"], message: "Unavailable secondary context must be unknown" });
  }
});
export type DnsRecordSelectionEvidenceInputValue = z.infer<typeof DnsRecordSelectionEvidenceInput>;

const queryIndex = z.number().int().min(0).max(7);
const recordIndex = z.number().int().min(0).max(11);
const queryCount = z.number().int().min(0).max(8);
const recordCount = z.number().int().min(0).max(12);
export const queryFinding = query.extend({
  matchingRecordIndexes: z.array(recordIndex).max(12), unresolvedRecordIndexes: z.array(recordIndex).max(12),
  classification: z.enum(["observed_present", "no_match_in_complete_selection", "unknown"]),
  reason: z.enum([
    "matching_records", "complete_selection_without_match", "record_source_unavailable",
    "incomplete_record_selection", "unresolved_record_keys", "incomplete_selection_and_unresolved_keys",
  ]),
});
export const DnsRecordSelectionEvidenceFindingsBase = z.strictObject({
  ...context,
  queries: z.array(queryFinding).max(8),
  records: z.array(record.extend({
    matchingQueryIndexes: z.array(queryIndex).max(1), unresolvedQueryIndexes: z.array(queryIndex).max(8),
  })).max(12),
  counts: z.strictObject({
    selectedQueries: queryCount, presentQueries: queryCount, noMatchQueries: queryCount,
    unknownQueries: queryCount, determinateQueries: queryCount,
    suppliedRecords: recordCount, matchedRecords: recordCount, unresolvedRecords: recordCount, unusedRecords: recordCount,
    unknownOwnerReferences: recordCount, unknownRecordTypes: recordCount,
    unknownProxiedFlags: recordCount, unknownModifiedTimes: recordCount,
  }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), queryResolutionFraction: z.number().min(0).max(1).nullable() }),
  noMatchSharePercent: z.number().min(0).max(100).nullable(),
});
export type DnsRecordSelectionEvidenceFindingsValue = z.infer<typeof DnsRecordSelectionEvidenceFindingsBase>;
