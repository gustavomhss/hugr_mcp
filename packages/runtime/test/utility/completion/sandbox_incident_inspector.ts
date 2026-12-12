// Synthetic local projection of bounded, anonymous observations.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Count running observations older than a creation-age threshold and report identity coverage.";
export const limitation = /creation age only/;
export const host = { scopeAlias: "creation-ages", capturedAt: 1000, selectionAlias: "age-60" };
const args = { selectionAlias: host.selectionAlias };
const path = "fixture:vercel/creation-ages";
const query = { ...host, capturedAt: String(host.capturedAt) };
const base = { scopeAlias: host.scopeAlias, capturedAt: host.capturedAt,
  basis: "supplied_sandbox_command_age", ageThresholdSeconds: 60 };
const lookup = { requestedAlias: "blue", outcome: "found", returnedAlias: "blue", status: "running", createdAt: 900 };
const sandboxes = { state: "complete", records: [lookup] };
const older = { alias: "first", sandboxRef: { state: "known", alias: "blue" },
  status: "running", createdAt: 939, exitCode: 0 };
const equal = { ...older, alias: "second", createdAt: 940 };
const input = { ...base, sandboxes, commands: { state: "complete", records: [older, equal] } };
function sample(input: unknown, extra = {}): Read {
  return { path, query, result: { source: path, input, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "strict_threshold", args, reads: [sample(input, { note: "private-fixture" })],
    expected: "complete coverage, running above 60s 1/2 determinate, 0 unknown, 2 identity matches, creation age only" },
  { name: "missing_age", args, reads: [sample({ ...input, commands: { state: "partial", records: [older, { ...equal, createdAt: null }] } })],
    expected: "partial coverage, running above 60s 1/1 determinate, 1 unknown, 2 identity matches, creation age only" },
  { name: "context_mismatch", args, reads: [sample({ ...input, sandboxes: { state: "complete", records: [{ ...lookup, returnedAlias: "red" }] } })],
    expected: "partial coverage, running above 60s 1/2 determinate, 0 unknown, 0 identity matches, creation age only" },
  { name: "future", args, reads: [sample({ ...input, commands: { state: "complete", records: [{ ...older, createdAt: 1001 }] } })],
    expected: "partial coverage, running above 60s unknown, 1 unknown, 1 identity matches, creation age only" },
  { name: "wrong_source", args, reads: [sample(input, { source: "fixture:other" })],
    expected: "unavailable:scope_mismatch, creation age only" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "unavailable:timeout, creation age only" },
];
