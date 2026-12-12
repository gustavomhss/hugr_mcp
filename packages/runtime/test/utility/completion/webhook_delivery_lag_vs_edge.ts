// Local synthetic host projection. No provider endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Count observed completed deliveries above a specified duration boundary.";
export const limitation = /Known completed bands only/;
export const host = { scopeAlias: "dispatch", windowStart: 1700000000, windowEnd: 1700003600,
  reviewAboveSeconds: 5 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:stripe/webhook_delivery_lag_vs_edge";
const query = { ...args };
const bands = [{ upperInclusiveSeconds: 2, count: 9 }, { upperInclusiveSeconds: 5, count: 6 },
  { upperInclusiveSeconds: 10, count: 3 }];
const sample = { ...host, basis: "supplied_disjoint_completed_delivery_duration_bands",
  selectionState: "complete", bands, overflowCount: 2 };
function projection(snapshot: object, extra = {}): Read {
  return { path, query, result: { source: path, snapshot, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "overflow", args, reads: [projection(sample, { note: "private-fixture" })],
    expected: "Known completed bands only: complete, 5/20 above 5s, unknown bands 0" },
  { name: "partial", args, reads: [projection({ ...sample, selectionState: "partial", overflowCount: null })],
    expected: "Known completed bands only: partial, 3/18 above 5s, unknown bands 1" },
  { name: "empty", args, reads: [projection({ ...sample, overflowCount: 0, bands: bands.map(b => ({ ...b, count: 0 })) })],
    expected: "Known completed bands only: complete, share unknown (0 observed), unknown bands 0" },
  { name: "wrong_scope", args, reads: [projection({ ...sample, windowStart: 1699999999 })],
    expected: "Known completed bands only: unknown (scope_mismatch)" },
  { name: "unavailable", args, reads: [{ path, query, result: new ReadFailure("unavailable") }],
    expected: "Known completed bands only: unknown (unavailable)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Known completed bands only: unknown (timeout)" },
];
