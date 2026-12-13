import { host } from "../acquisition/sentry.js";

export const id = "sentry/issue_triage_and_forensics";

const args = { sampleSize: 3 };
const path = `/api/0/organizations/${host.organizationId}/issues/${host.issueId}/`;
const issue = (status: string) => ({
  path, result: { id: host.issueId, project: { id: host.projectId }, status },
});

function event(position: number, dateCreated: string, types: string[] | null) {
  const eventID = host.eventIds[position - 1]!;
  return {
    path: `${path}events/${eventID}/`,
    query: { start: host.start, end: host.end, collapse: "adjacentEvents" },
    result: { eventID, id: eventID, groupID: host.issueId, type: "error", dateCreated,
      entries: types?.map(type => ({ type })) ?? null },
  };
}

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "resolved_issue_with_one_exception",
    args,
    reads: [
      issue("resolved"),
      event(1, "2026-12-01T17:23:46Z", ["message", "breadcrumbs"]),
      event(2, "2026-12-01T02:14:28Z", ["request", "exception", "breadcrumbs"]),
      event(3, host.start, ["stacktrace"]),
    ],
    expected: "issue:resolved matched:3/3 exception_entries:1/3 unknown:none selected_events_only",
  },
  {
    name: "previous_day_and_incomplete_detail",
    args,
    reads: [
      issue("reprocessing"),
      event(1, "2026-11-30T23:59:59.850Z", ["exception"]),
      event(2, "2026-12-01T04:51:03Z", null),
      event(3, "2026-12-01T04:51:06Z", ["message", "request"]),
    ],
    expected: "issue:reprocessing matched:2/3 exception_entries:0/1 unknown:1=outside_window,2=entries_missing selected_events_only",
  },
];

export const question = "For issue 60 in project 50, what exception evidence do we have for Dec 1, 2026 UTC? Use only the first N host-selected events in supplied order (N = sampleSize). Count as M the selected events belonging to this issue with dateCreated on that day, including midnight at the start. Among those, K counts events with known entries arrays (even empty) and E counts events containing an exception entry. Write unknown instead of E/K if K is zero. For GAPS use none or comma-separated position=reason pairs in selection order without spaces (1-based, excluding the issue record). Use outside_window for other dates and entries_missing for missing or null entries on matched events. Reply exactly: issue:STATUS matched:M/N exception_entries:E/K unknown:GAPS selected_events_only";
