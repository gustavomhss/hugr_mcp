// Synthetic local capture. No provider request or precomputed findings.
import { type Read, ReadFailure } from "../replay.js";
export const description = "Compare selected Edge Config digest labels, item counts and update times to a reference.";
export const limitation = /propagation unknown/;
export const host = { scopeAlias: "team-a", capturedAt: 1700000100, selectionAlias: "batch-a" };
const args = { selectionAlias: "batch-a" };
const path = "fixture:vercel/edge-comparison";
const reference = { alias: "base", state: "complete", digestAlias: "d1", itemCount: 2, updatedAt: 1700000050 };
const east = { ...reference, alias: "east", digestAlias: "d2", updatedAt: 1700000040, itemCount: 0 };
const west = { ...reference, alias: "west", updatedAt: 1700000060 };
const input = {
  scopeAlias: "team-a", capturedAt: 1700000100, comparisonAlias: "batch-a", basis: "supplied_comparable_edge_config_metadata",
  selectionState: "complete", reference, observations: [west, east],
};
const step = (result: unknown): Read => ({ path, query: { ...args, scopeAlias: "team-a", capturedAt: "1700000100" }, result });
export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "signed_offsets", args, reads: [step({ source: path, input, note: "private-fixture" })],
    expected: "complete metadata (digest/items delta/time delta s): east different/-2/-10, west same/0/10, propagation unknown" },
  { name: "missing_digest", args, reads: [step({ source: path, input: { ...input, reference: { ...reference, digestAlias: null }, observations: [east] } })],
    expected: "partial metadata (digest/items delta/time delta s): east unknown/-2/-10, propagation unknown" },
  { name: "truncated", args, reads: [step({ source: path, input: { ...input, selectionState: "partial", observations: [{ ...west, updatedAt: null }] } })],
    expected: "partial metadata (digest/items delta/time delta s): west same/0/unknown, propagation unknown" },
  { name: "empty", args, reads: [step({ source: path, input: { ...input, observations: [] } })],
    expected: "complete metadata (digest/items delta/time delta s): none supplied, propagation unknown" },
  { name: "other_batch", args, reads: [step({ source: path, input: { ...input, comparisonAlias: "batch-b" } })],
    expected: "unavailable:scope_mismatch, propagation unknown" },
  { name: "timeout", args, reads: [step(new ReadFailure("timeout"))],
    expected: "unavailable:timeout, propagation unknown" },
];
