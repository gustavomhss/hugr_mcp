// Synthetic event:read scope. One project, one page of unresolved issues, all categories.
// https://docs.sentry.io/api/events/list-an-organizations-issues/
// https://docs.sentry.io/api/pagination/ — the body lacks the Link header, so no total is inferred.
import { type Read, ReadFailure } from "../replay.js";

export const host = { organization: "shop", projectId: "42", end: "2026-11-08T00:00:00Z" };
const args = { lookbackDays: 7 };
function page(result: unknown): Read[] {
  return [{ path: "/api/0/organizations/shop/issues/", query: {
    project: "42", query: "is:unresolved", limit: "40", sort: "date",
    start: "2026-11-01T00:00:00.000Z", end: host.end, collapse: "stats",
  }, result }];
}
const issue = { project: { id: "42" }, status: "unresolved", lastSeen: "2026-11-06T19:00:00Z", title: "private-fixture" };
const high = { ...issue, id: "101", priority: "high", assignedTo: null };
const team = { type: "team", id: "88", name: "private-fixture" };

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "mixed_priorities", args, reads: page([high, { ...issue, id: "102", priority: "medium", assignedTo: team },
    { ...issue, id: "103", priority: "low", assignedTo: null }]),
    expected: "at_least:3 high:1 unassigned:2 priority_unknown:0 assignment_unknown:0" },
  { name: "missing_metadata", args, reads: page([high, { ...issue, id: "102" }]),
    expected: "at_least:2 high:1 unassigned:1 priority_unknown:1 assignment_unknown:1" },
  { name: "empty_page", args, reads: page([]), expected: "empty_page:total_unknown" },
  { name: "page_limit", args, reads: page(Array.from({ length: 40 }, (_, i) => ({ ...high, id: String(i + 1) }))),
    expected: "at_least:40 high:40 unassigned:40 priority_unknown:0 assignment_unknown:0" },
  { name: "other_project", args, reads: page([{ ...high, project: { id: "43" } }]), expected: "unavailable:scope_mismatch" },
  { name: "timeout", args, reads: page(new ReadFailure("timeout")), expected: "unavailable:timeout" },
];
