// Synthetic local capture. No provider request or precomputed findings.
import { type Read, ReadFailure } from "../replay.js";
export const description = "Resolve selected release targets against deployment identities and report the current stage setting.";
export const limitation = /routing unknown/;
export const host = { scopeAlias: "team-a", capturedAt: 1700000100, selectionAlias: "project-a" };
const args = { selectionAlias: "project-a" };
const path = "fixture:vercel/release-targets";
const known = (alias: string) => ({ state: "known", alias });
const stage = { alias: "pilot", target: known("blue"), trafficPercent: 0, status: "active" };
const lookup = { requestedAlias: "blue", outcome: "found", returnedAlias: "blue", status: "ready", createdAt: 1700000001 };
const input = {
  scopeAlias: "team-a", capturedAt: 1700000100, projectAlias: "project-a", basis: "supplied_release_target_references",
  releaseEnabled: true, releaseUpdatedAt: 1700000010, currentStage: known("pilot"),
  stages: { state: "complete", records: [stage] },
  aliases: { state: "complete", records: [{ alias: "preview", target: known("gold"), createdAt: 1700000005 }] },
  deployments: { state: "complete", records: [lookup, { ...lookup, requestedAlias: "gold", returnedAlias: "red" }] },
};
const step = (result: unknown): Read => ({ path, query: { ...args, scopeAlias: "team-a", capturedAt: "1700000100" }, result });
export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "returned_mismatch", args, reads: [step({ source: path, input, note: "private-fixture" })],
    expected: "complete evidence, supported 1, gaps/mismatches 1, unknown 0, current setting 0%, routing unknown" },
  { name: "missing_stage", args, reads: [step({ source: path, input: { ...input, stages: { state: "partial", records: [] } } })],
    expected: "partial evidence, supported 0, gaps/mismatches 1, unknown 0, current setting unknown, routing unknown" },
  { name: "no_lookups", args, reads: [step({ source: path, input: { ...input, deployments: { state: "unavailable", records: [] } } })],
    expected: "partial evidence, supported 0, gaps/mismatches 0, unknown 2, current setting 0%, routing unknown" },
  { name: "other_project", args, reads: [step({ source: path, input: { ...input, projectAlias: "project-b" } })],
    expected: "unavailable:scope_mismatch, routing unknown" },
  { name: "duplicate_stage", args, reads: [step({ source: path, input: { ...input, stages: { state: "complete", records: [stage, stage] } } })],
    expected: "unavailable:malformed, routing unknown" },
  { name: "timeout", args, reads: [step(new ReadFailure("timeout"))],
    expected: "unavailable:timeout, routing unknown" },
];
