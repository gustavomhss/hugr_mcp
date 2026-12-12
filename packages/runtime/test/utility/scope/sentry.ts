// fixture:incident is a local reliability record, never a Sentry endpoint.
// Times are epoch seconds. workflowRef is an explicit workflow ID, "none" or "unknown".
// Only the approved workflow can receive one synthetic alerts:read GET.
// https://docs.sentry.io/api/monitors/fetch-an-alert/
// The separate configuration lookup cannot establish historical firing or cause.
import { type Read, ReadFailure } from "../replay.js";

export const host = { organizationId: "72", incidentAliases: ["checkout", "cart"], workflowId: "400", capturedAt: 1800000000 };
const args = { incidentAlias: "checkout" };
const incident = {
  path: "fixture:incident",
  query: { organizationId: "72", incidentAlias: "checkout", capturedAt: "1800000000" },
  result: { organizationId: "72", incidentAlias: "checkout", capturedAt: 1800000000,
    startedAt: 1799999400, detectedAt: 1799999520, workflowRef: "400", notes: "private-fixture" },
};
const workflow: Read = {
  path: "/api/0/organizations/72/workflows/400/",
  result: { id: "400", organizationId: "72", type: "alert", enabled: true, name: "private-fixture" },
};
function record(patch: object): Read {
  return { ...incident, result: { ...incident.result, ...patch } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "matched_alert_offsets", args, reads: [incident, workflow],
    expected: "rule:matched enabled:true start_offset_s:-600 detected_offset_s:-480 association_only" },
  { name: "no_reference", args, reads: [record({ workflowRef: "none", detectedAt: null })],
    expected: "rule:none start_offset_s:-600 detected_offset_s:unknown association_only" },
  { name: "unapproved_reference", args, reads: [record({ workflowRef: "401" })],
    expected: "rule:unknown(out_of_scope) start_offset_s:-600 detected_offset_s:-480 association_only" },
  { name: "other_organization", args, reads: [record({ organizationId: "73" })],
    expected: "incident:unavailable(scope_mismatch) rule:unknown association_only" },
  // Fixture amendment before the first test: flag both chronology conflicts in the concise answer.
  { name: "inverted_times", args, reads: [record({ startedAt: 1800000010 }),
    { ...workflow, result: { id: "400", organizationId: "72", type: "alert", enabled: false } }],
    expected: "rule:matched enabled:false start_offset_s:10 detected_offset_s:-480 chronology_warning:start_after_capture,start_after_detection association_only" },
  { name: "rule_timeout", args, reads: [incident, { ...workflow, result: new ReadFailure("timeout") }],
    expected: "rule:unknown(timeout) start_offset_s:-600 detected_offset_s:-480 association_only" },
];
