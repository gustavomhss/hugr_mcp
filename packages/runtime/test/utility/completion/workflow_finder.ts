// One local synthetic projection at a fixed capture time.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare paired rehearsal outcomes under matching criteria and identify both directions of change.";
export const limitation = /rehearsals only, no readiness claim/;
export const host = { comparisonKey: "v1", scopeAlias: "trial", capturedAt: 2000 };
const args = { comparisonKey: host.comparisonKey };
const path = "fixture:rehearsals";
const query = { comparisonKey: "v1", scopeAlias: "trial", capturedAt: "2000" };
const base = { ...host, basis: "supplied_matching_ordinary_rehearsal_criteria" };
const pair = (alias: string, first: string, repeat: string) => ({ alias, first, repeat });
const pass = "observed_pass", fail = "observed_fail";
const complete = { selectionState: "complete", rows: [
  pair("a", pass, fail), pair("b", fail, pass), pair("c", fail, fail), pair("d", pass, pass),
] };
function projection(data: object, note?: string): Read {
  return { path, query, result: { snapshot: { ...base, ...data }, ...(note ? { note } : {}) } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "comparison", args, reads: [projection(complete, "private-fixture")],
    expected: "rehearsals only, no readiness claim: complete selection, stable pass 1, stable fail 1, pass to fail 1, fail to pass 1, incomparable 0" },
  { name: "partial", args, reads: [projection({ selectionState: "partial", rows: [pair("a", pass, fail), pair("b", fail, "unknown")] })],
    expected: "rehearsals only, no readiness claim: partial selection, stable pass 0, stable fail 0, pass to fail 1, fail to pass 0, incomparable 1" },
  { name: "unexecuted", args, reads: [projection({ selectionState: "complete", rows: [pair("a", "not_executed", "inconclusive")] })],
    expected: "rehearsals only, no readiness claim: complete selection, stable pass 0, stable fail 0, pass to fail 0, fail to pass 0, incomparable 1" },
  { name: "duplicate", args, reads: [projection({ ...complete, rows: [pair("a", pass, fail), pair("a", pass, pass)] })],
    expected: "rehearsals only, no readiness claim: unavailable:malformed" },
  { name: "wrong_scope", args, reads: [projection({ ...complete, comparisonKey: "other" })],
    expected: "rehearsals only, no readiness claim: unavailable:scope_mismatch" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "rehearsals only, no readiness claim: unavailable:timeout" },
];
