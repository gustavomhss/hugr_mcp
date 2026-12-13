import { type Read, ReadFailure } from "../replay.js";

// https://supabase.com/docs/reference/api/v1-get-project-function-combined-stats
// The API does not specify result item fields or a pair of fixed windows.
// Local fixture only. One summary per alias per half-open interval (epoch seconds).
// Coverage counts known error/invocation pairs in the selected set, not traffic.
export const host = { scopeAlias: "demo", functions: ["mail", "sync"], seconds: 3600, endAt: 1_800_000_000 };
const args = { endAt: 1_800_000_000 };
const path = "fixture:function-error-windows";
const query = { scopeAlias: "demo", functions: "mail,sync", seconds: "3600", endAt: "1800000000" };
const previous = {
  startAt: 1_799_992_800, endAt: 1_799_996_400, state: "complete",
  records: [{ alias: "sync", executions: 20, errors: 2 }, { alias: "mail", executions: 80, errors: 1 }],
};
const current = {
  startAt: 1_799_996_400, endAt: 1_800_000_000, state: "complete",
  records: [{ alias: "mail", executions: 50, errors: 5 }, { alias: "sync", executions: 150, errors: 11 }],
};
const windows = { scopeAlias: "demo", previous, current };
function entry(patch: object): Read {
  return { path, query, result: { windows: { ...windows, current: { ...current, ...patch } } } };
}
export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "weighted-error-increase", args,
    reads: [{ path, query, result: { windows, note: "private-fixture" } }],
    expected: "Synthetic counts only. Errors/invocations: previous 3/100 (2/2 pairs), current 16/200 (2/2 pairs), delta=+5 pp",
  },
  {
    name: "partial-function-selection", args, reads: [entry({
      state: "partial", records: [{ alias: "mail", executions: 50, errors: 5 }],
    })],
    expected: "Synthetic counts only. Errors/invocations: previous 3/100 (2/2 pairs), current 5/50 (1/2 pairs, partial), delta=unknown",
  },
  {
    name: "unknown-error-count", args, reads: [entry({
      records: [{ alias: "mail", executions: 50, errors: null }, { alias: "sync", executions: 150, errors: 11 }],
    })],
    expected: "Synthetic counts only. Errors/invocations: previous 3/100 (2/2 pairs), current 11/150 (1/2 pairs), delta=unknown",
  },
  {
    name: "zero-traffic", args, reads: [entry({
      records: [{ alias: "mail", executions: 0, errors: 0 }, { alias: "sync", executions: 0, errors: 0 }],
    })],
    expected: "Synthetic counts only. Errors/invocations: previous 3/100 (2/2 pairs), current 0/0 (2/2 pairs), delta=unknown",
  },
  {
    name: "overlapping-windows", args, reads: [entry({ startAt: 1_799_996_399 })],
    expected: "Synthetic counts only. Comparison unavailable: scope_mismatch",
  },
  {
    name: "counts-timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Synthetic counts only. Comparison unavailable: timeout",
  },
];
