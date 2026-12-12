// Synthetic event:read, one issue and a requested prefix of up to four host-selected error events.
// https://docs.sentry.io/api/events/retrieve-an-issue/
// https://docs.sentry.io/api/events/retrieve-an-issue-event/
// The scoped reader binds the organization. Details must echo groupID and eventID.
// Require agreement if id is also supplied. Conflicting IDs (even as in the docs example)
// stay unresolved. Only supplied exception entry markers within [start,end) count.
import { type Read, ReadFailure } from "../replay.js";

const a = "a".repeat(32), b = "b".repeat(32), c = "c".repeat(32);
export const host = {
  organizationId: "40", projectId: "50", issueId: "60", eventIds: [a, b, c],
  start: "2026-12-01T00:00:00Z", end: "2026-12-02T00:00:00Z",
};
const args = { sampleSize: 3 };
const path = "/api/0/organizations/40/issues/60/";
const issue = { id: "60", project: { id: "50" }, status: "unresolved" };
const first = { path, result: issue };
function detail(eventID: string, patch: object = {}): Read {
  return {
    path: path + "events/" + eventID + "/",
    query: { start: host.start, end: host.end, collapse: "adjacentEvents" },
    result: { eventID, id: eventID, groupID: "60", type: "error", dateCreated: "2026-12-01T11:00:10.123456Z",
      entries: [{ type: "exception" }], ...patch },
  };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "mixed_exception_entries", args, reads: [{ path, result: { ...issue, note: "private-fixture" } },
    detail(a), detail(b, { entries: [] }), detail(c)],
    expected: "issue:unresolved matched:3/3 exception_entries:2/3 unknown:none selected_events_only" },
  { name: "missing_entries", args: { sampleSize: 2 }, reads: [first, detail(a), detail(b, { entries: null })],
    expected: "issue:unresolved matched:2/2 exception_entries:1/1 unknown:2=entries_missing selected_events_only" },
  { name: "foreign_project", args, reads: [{ path, result: { ...issue, project: { id: "51" } } }],
    expected: "issue:unavailable(scope_mismatch) details:unknown selected_events_only" },
  { name: "foreign_group", args, reads: [first, detail(a), detail(b, { groupID: "61" })],
    expected: "issue:unresolved matched:1/3 exception_entries:1/1 unknown:2=scope_mismatch,3=skipped selected_events_only" },
  { name: "end_excluded", args: { sampleSize: 1 }, reads: [first, detail(a, { dateCreated: host.end })],
    expected: "issue:unresolved matched:0/1 exception_entries:unknown unknown:1=outside_window selected_events_only" },
  { name: "detail_timeout", args, reads: [first, { ...detail(a), result: new ReadFailure("timeout") }, detail(b), detail(c)],
    expected: "issue:unresolved matched:2/3 exception_entries:2/2 unknown:1=timeout selected_events_only" },
];
