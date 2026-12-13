// Synthetic local handoff projection. No PagerDuty API or live data.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Distinguish late publications from overdue unpublished updates.";
export const limitation = /schedule only/;
export const host = { scopeAlias: "shift-blue", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:pd-update-schedule";
const query = { scopeAlias: "shift-blue", capturedAt: "1700003600" };
const base = { ...host, basis: "supplied_software_status_update_schedule", selectionState: "complete" };
const first = { alias: "first", dueAt: 1700000010, state: "published", publishedAt: 1700000010 };
const next = { alias: "next", dueAt: 1700000020, state: "confirmed_not_published", publishedAt: null };

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "update_round", args, reads: [{ path, query,
    result: { snapshot: { ...base, rows: [first, next, { ...first, alias: "second", dueAt: 1700000005 }] }, note: "private-fixture" } }],
    expected: "schedule only, complete selection, on time 1, late 1, overdue 1, pending 0, unknown 0" },
  { name: "partial_round", args, reads: [{ path, query,
    result: { snapshot: { ...base, selectionState: "partial", rows: [first, { ...next, state: "unknown" }] } } }],
    expected: "schedule only, partial selection, on time 1, late 0, overdue 0, pending 0, unknown 1" },
  { name: "deadline_now", args, reads: [{ path, query,
    result: { snapshot: { ...base, rows: [{ ...next, dueAt: host.capturedAt }] } } }],
    expected: "schedule only, complete selection, on time 0, late 0, overdue 0, pending 1, unknown 0" },
  { name: "future_publication", args, reads: [{ path, query,
    result: { snapshot: { ...base, rows: [{ ...first, publishedAt: host.capturedAt + 1 }] } } }],
    expected: "schedule only, unknown (malformed)" },
  { name: "missing_projection", args, reads: [{ path, query,
    result: new ReadFailure("not_found") }],
    expected: "schedule only, unknown (not_found)" },
  { name: "timeout", args, reads: [{ path, query,
    result: new ReadFailure("timeout") }],
    expected: "schedule only, unknown (timeout)" },
];
