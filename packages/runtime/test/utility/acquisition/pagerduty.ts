// Synthetic PagerDuty incidents.read. One service, five incidents at most,
// window end is the host observation cutoff. Resolved lists are normally
// empty and are excluded. Current assignments cannot establish shift minutes.
// https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L43554-L43668
// https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L16380-L16385
// https://github.com/PagerDuty/api-schema/blob/main/reference/REST/openapiv3.json#L18299-L18321
import { type Read, ReadFailure } from "../replay.js";

export const host = { serviceId: "PSVC001", since: "2026-10-20T10:00:00Z", until: "2026-10-20T12:00:00Z" };
const args = { serviceId: "PSVC001" };
const query = { "service_ids[]": "PSVC001", since: host.since, until: host.until,
  time_zone: "UTC", limit: "5", offset: "0" };
const list = (result: unknown): Read => ({ path: "/incidents", query, result });
const page = { limit: 5, offset: 0, more: false, total: null };
const incident = (id: string, status: string) => ({
  id, type: "incident", status, created_at: host.since,
  service: { type: "service_reference", id: "PSVC001" },
});
const assignment = (id: string) => ({
  at: "2026-10-20T10:05:00Z", assignee: { id, type: "user_reference" },
});
const open = { ...incident("PINC001", "triggered"), assignments: [assignment("PREF001"), assignment("PREF002")] };
const empty = { ...incident("PINC002", "triggered"), assignments: [] };
const ack = { ...incident("PINC003", "acknowledged"), assignments: [assignment("PREF001")] };
const resolved = { ...incident("PINC004", "resolved"), assignments: [] };

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "mixed-open-assignment-lists", args, reads: [list({ ...page, incidents: [
    { ...open, title: "private-fixture" }, empty, ack, resolved,
  ] })], expected: "window: 3/3 open lists known, 2 assigned, 1 empty, 3 assignment rows, 1 resolved excluded, workload unknown" },
  { name: "assignment-list-omitted", args, reads: [list({ ...page, incidents: [
    open, incident("PINC005", "acknowledged"),
  ] })], expected: "window: 1/2 open lists known, 1 assigned, 0 empty, 2 assignment rows, 0 resolved excluded, workload unknown" },
  { name: "resolved-only", args, reads: [list({ ...page, incidents: [resolved] })],
    expected: "window: no open incidents, 1 resolved excluded, workload unknown" },
  { name: "first-page", args, reads: [list({ ...page, more: true, total: 8, incidents: [
    open, empty, ack, resolved, { ...empty, id: "PINC005" },
  ] })], expected: "first page only: 4/4 open lists known, 2 assigned, 2 empty, 3 assignment rows, 1 resolved excluded, workload unknown" },
  { name: "assignment-after-cutoff", args, reads: [list({ ...page, incidents: [
    { ...ack, assignments: [{ ...assignment("PREF001"), at: "2026-10-20T12:00:01Z" }] },
  ] })], expected: "assignments unavailable (invalid_assignment_time), workload unknown" },
  { name: "incident-timeout", args, reads: [list(new ReadFailure("timeout"))],
    expected: "assignments unavailable (timeout), workload unknown" },
];
