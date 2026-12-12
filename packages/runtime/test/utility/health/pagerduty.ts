// Synthetic REST v2 incidents.read, one service and one page of up to ten
// incidents created in the host window. The host supplies the age reference.
// https://docs.pagerduty.com/developer/api/reference/rest/incidents/list-incidents
import { type Read, ReadFailure } from "../replay.js";

export const host = { serviceId: "PSRV001", since: "2026-10-01T10:00:00Z", until: "2026-10-01T12:00:00Z" };
const args = { serviceId: "PSRV001" };
const query = { "service_ids[]": "PSRV001", since: host.since, until: host.until,
  time_zone: "UTC", limit: "10", offset: "0" };
const first = { id: "PINC001", type: "incident", status: "acknowledged", title: "private-fixture",
  service: { id: "PSRV001", type: "service_reference", summary: "private-fixture" },
  created_at: "2026-10-01T10:45:00Z", resolved_at: null };
const page = { limit: 10, offset: 0, more: false, incidents: [first] };
const list = (result: unknown): Read => ({ path: "/incidents", query, result });

export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  { name: "mixed-open-and-resolved", args, reads: [list({ ...page, incidents: [
    { ...first, id: "PINC002", status: "resolved", created_at: host.since, resolved_at: "2026-10-01T10:22:10Z" },
    { ...first, id: "PINC003", status: "triggered", created_at: "2026-10-01T11:50:00Z" },
    first,
    { ...first, id: "PINC004", status: "resolved", resolved_at: "2026-10-01T10:55:00Z" },
  ] })], expected: "window: 1 triggered, 1 acknowledged, 2 resolved, oldest open 4500s, longest resolution 1330s (2/2 timed)" },
  { name: "missing-resolution-time", args, reads: [list({ ...page, incidents: [
    { ...first, status: "resolved" },
  ] })], expected: "window: 0 triggered, 0 acknowledged, 1 resolved, oldest open none, longest resolution unknown (0/1 timed)" },
  { name: "more-incidents", args, reads: [list({ ...page, more: true,
    incidents: Array.from({ length: 10 }, (_, i) => ({ ...first, id: "PINC01" + i })),
  })], expected: "first page only: 0 triggered, 10 acknowledged, 0 resolved, oldest open 4500s, longest resolution none (0/0 timed)" },
  { name: "empty-window", args, reads: [list({ ...page, incidents: [] })],
    expected: "no incidents returned for window" },
  { name: "wrong-service", args, reads: [list({ ...page, incidents: [
    { ...first, service: { ...first.service, id: "PSRV002" } },
  ] })], expected: "incidents unavailable (service_mismatch)" },
  { name: "timeout", args, reads: [list(new ReadFailure("timeout"))],
    expected: "incidents unavailable (timeout)" },
];
