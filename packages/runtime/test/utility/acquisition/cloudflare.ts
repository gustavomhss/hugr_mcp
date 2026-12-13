// Host-only fixture port for synthetic maintenance_event_notification history.
// The host projects id, policy_id and sent to aliases and UTC epoch seconds.
// Up to 12 recent notices, including older rows outside the review window.
// https://developers.cloudflare.com/api/alerting/history/methods/list/
// https://developers.cloudflare.com/api/alerting/policies/methods/get/
import { type Read, ReadFailure } from "../replay.js";

export const host = { feed: "service_a", policyId: "maintenance_a", start: 1770000000, end: 1770003600 };
const args = { policyId: host.policyId };
const path = "fixture:maintenance-history";
const query = { feed: host.feed, asOf: "1770003600", limit: "12" };
const selected = { id: "a", policyId: host.policyId, sent: host.start };
const other = { id: "b", policyId: "maintenance_b", sent: host.end };
const unknown = { id: "c", policyId: null, sent: host.end };
function history(rows: object[], patch: object = {}): Read {
  return { path, query, result: { feed: host.feed, asOf: host.end, type: "maintenance_event_notification",
    state: "complete", rows, ...patch } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "window-and-policy", args, reads: [history([
    { ...selected, id: "d", sent: host.end }, other, selected, { ...selected, id: "e", sent: host.start - 1 },
  ], { note: "private-fixture" })],
    expected: "Complete sample, 2 matched, 2 excluded, 0 unresolved. Policy match observed. Delivery unknown." },
  { name: "unresolved-references", args, reads: [history([other, unknown, { ...selected, sent: null }])],
    expected: "Complete sample, 0 matched, 1 excluded, 2 unresolved. Policy match unknown. Delivery unknown." },
  { name: "incomplete-selection", args, reads: [history([other], { state: "partial" })],
    expected: "Partial sample, 0 matched, 1 excluded, 0 unresolved. Policy match unknown. Delivery unknown." },
  { name: "empty-sample", args, reads: [history([])],
    expected: "Complete sample, 0 matched, 0 excluded, 0 unresolved. No match in sample. Delivery unknown." },
  { name: "wrong-feed", args, reads: [history([selected], { feed: "service_b" })],
    expected: "Maintenance history unavailable (scope_mismatch). Delivery unknown." },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Maintenance history unavailable (timeout). Delivery unknown." },
];
