// Synthetic local handoff projection. No PagerDuty API or live data.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Count selected candidate pairs reviewed in a handoff window.";
export const limitation = /review labels only/;
export const host = { scopeAlias: "shift-blue", windowStart: 1700000000, windowEnd: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:pd-pair-reviews";
const query = { scopeAlias: "shift-blue", windowStart: "1700000000", windowEnd: "1700003600" };
const base = { ...host, basis: "disjoint_distinct_candidate_pairs", selectionState: "complete" };
const day = { alias: "day", selectedPairs: 6, reviewedRelated: 3, reviewedSeparate: 2, unreviewed: 1 };
const night = { alias: "night", selectedPairs: 2, reviewedRelated: 0, reviewedSeparate: 2, unreviewed: 0 };

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "shift_handoff", args, reads: [{ path, query,
    result: { snapshot: { ...base, rows: [day, night] }, note: "private-fixture" } }],
    expected: "review labels only, complete selection, reviewed 7/8, related 3, separate 4, pending 1" },
  { name: "partial_queue", args, reads: [{ path, query,
    result: { snapshot: { ...base, selectionState: "partial", rows: [day] } } }],
    expected: "review labels only, partial selection, reviewed 5/6, related 3, separate 2, pending 1" },
  { name: "awaiting_review", args, reads: [{ path, query,
    result: { snapshot: { ...base, rows: [{ ...night, reviewedSeparate: 0, unreviewed: 2 }] } } }],
    expected: "review labels only, complete selection, reviewed 0/2, related 0, separate 0, pending 2" },
  { name: "broken_partition", args, reads: [{ path, query,
    result: { snapshot: { ...base, rows: [{ ...day, selectedPairs: 3 }] } } }],
    expected: "review labels only, unknown (malformed)" },
  { name: "missing_projection", args, reads: [{ path, query,
    result: new ReadFailure("not_found") }],
    expected: "review labels only, unknown (not_found)" },
  { name: "timeout", args, reads: [{ path, query,
    result: new ReadFailure("timeout") }],
    expected: "review labels only, unknown (timeout)" },
];
