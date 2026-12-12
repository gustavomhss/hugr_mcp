// Synthetic host projection of a normalized offline snapshot. No Stripe endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare cancellation increases across paired starting cohorts.";
export const limitation = /Supplied cohorts only/;
export const host = {
  "scopeAlias": "demo",
  "comparisonKey": "renewals",
  "baselineStart": 1700000000,
  "baselineEnd": 1700086400,
  "recentStart": 1700086400,
  "recentEnd": 1700172800,
  "minimumPopulation": 50,
  "increaseThresholdBasisPoints": 200
};
const args = { comparisonKey: host.comparisonKey };
const path = "fixture:stripe/cancellation_spike_analysis";
const query = { scopeAlias: "demo", comparisonKey: "renewals" };
const baseline = { state: "complete", population: 100, affected: 1 };
const rising = { alias: "monthly", baseline, recent: { ...baseline, population: 200, affected: 6 } };
const flat = { alias: "annual", baseline, recent: baseline };
const data = { selectionState: "complete", rows: [rising, flat] };
const snapshot = { ...host, basis: "start_cohort_cancelled_fraction" };
function sample(fields: object, extra: object = {}): Read {
  return { path, query, result: { source: path, snapshot: { ...snapshot, ...fields }, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "threshold", args, reads: [sample(data, { note: "private-fixture" })],
    expected: "Supplied cohorts only: complete, increase >=200bp in 1/2 comparable, incomplete 0, small 0" },
  { name: "missing", args, reads: [sample({ selectionState: "partial", rows: [flat, { ...rising, recent: { state: "unavailable", population: null, affected: null } }] })],
    expected: "Supplied cohorts only: partial, increase >=200bp in 0/1 comparable, incomplete 1, small 0" },
  { name: "small", args, reads: [sample({ ...data, rows: [{ ...flat, recent: { ...baseline, population: 49 } }] })],
    expected: "Supplied cohorts only: complete, increase >=200bp in unknown (0 comparable), incomplete 0, small 1" },
  { name: "wrong_scope", args, reads: [sample({ ...data, scopeAlias: "other" })],
    expected: "Supplied cohorts only: unknown (scope_mismatch)" },
  { name: "source_failure", args, reads: [{ path, query, result: new ReadFailure("unavailable") }],
    expected: "Supplied cohorts only: unknown (unavailable)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Supplied cohorts only: unknown (timeout)" },
];
