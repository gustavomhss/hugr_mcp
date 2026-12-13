// One local synthetic projection at a fixed capture time.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Summarize predeploy distinct issue counts and flag projects above the supplied threshold.";
export const limitation = /manifest only, no release approval/;
export const host = { releaseAlias: "r7", environmentAlias: "stage", capturedAt: 2000, reviewAbove: 5 };
const args = { releaseAlias: host.releaseAlias };
const path = "fixture:baseline";
const query = { releaseAlias: "r7", environmentAlias: "stage", capturedAt: "2000", reviewAbove: "5" };
const base = { ...host, basis: "distinct_unresolved_issues" };
const project = (alias: string, observedUnresolved: number | null, state = "complete") =>
  ({ alias, observedUnresolved, state });
const complete = { projects: [project("api", 5), project("web", 7)] };
function projection(data: object, note?: string): Read {
  return { path, query, result: { snapshot: { ...base, ...data }, ...(note ? { note } : {}) } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "comparison", args, reads: [projection(complete, "private-fixture")],
    expected: "manifest only, no release approval: 2/2 complete, total 12, above 5 observed 1" },
  { name: "partial", args, reads: [projection({ projects: [project("api", 8, "partial"), project("web", null, "not_found")] })],
    expected: "manifest only, no release approval: 0/2 complete, total unknown (at least 8), above 5 observed 1" },
  { name: "missing_counts", args, reads: [projection({ projects: [project("api", null, "unavailable")] })],
    expected: "manifest only, no release approval: 0/1 complete, total unknown, above 5 observed 0" },
  { name: "invalid_count", args, reads: [projection({ projects: [project("api", null)] })],
    expected: "manifest only, no release approval: unavailable:malformed" },
  { name: "wrong_scope", args, reads: [projection({ ...complete, releaseAlias: "other" })],
    expected: "manifest only, no release approval: unavailable:scope_mismatch" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "manifest only, no release approval: unavailable:timeout" },
];
