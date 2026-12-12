// Two synthetic host projections at a fixed capture. No provider endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Summarize a supplied migration plan's applied prefix and confirmed gaps.";
export const limitation = /Execution order unknown/;
export const host = { scopeAlias: "sample", capturedAt: 180 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:schema_deploy_gate";
const query = { ...args, capturedAt: "180" };
const a = { alias: "z", state: "applied" }, b = { alias: "b", state: "confirmed_not_applied" };
const c = { alias: "a", state: "applied" };
const applicationPath = "fixture:migration_applications";
function plan(aliases = ["z", "b", "a"], extra: object = {}): Read {
  return { path, query, result: { ...host, source: path, aliases, selectionState: "complete", ...extra } };
}
function applications(rows: object[], extra: object = {}): Read {
  return { path: applicationPath, query,
    result: { ...host, source: applicationPath, rows, coverage: "complete", ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "comparison", args, reads: [plan(["z", "b", "a"], { note: "private-fixture" }), applications([c, a, b])],
    expected: "Execution order unknown. complete selection, applied 2/3, prefix 1, gaps 1, applied after gap 1, unknown 0" },
  { name: "partial", args, reads: [plan(), applications([c, a], { coverage: "partial" })],
    expected: "Execution order unknown. partial selection, applied 2/3, prefix 1, gaps 0, applied after gap 0, unknown 1" },
  { name: "missing", args, reads: [plan(["z"]), applications([])],
    expected: "Execution order unknown. complete selection, applied 0/1, prefix 0, gaps 0, applied after gap 0, unknown 1" },
  { name: "wrong_capture", args, reads: [plan(), applications([a, b, c], { capturedAt: 181 })],
    expected: "Execution order unknown. scope_mismatch" },
  { name: "missing_source", args, reads: [{ path, query, result: new ReadFailure("not_found") }],
    expected: "Execution order unknown. not_found" },
  { name: "timeout", args, reads: [plan(), { path: applicationPath, query, result: new ReadFailure("timeout") }],
    expected: "Execution order unknown. timeout" },
];
