// Synthetic local projection of bounded, anonymous observations.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Join expected event aliases to reported membership in synthetic subscription manifests.";
export const limitation = /supplied sets only/;
export const host = { scopeAlias: "manifest-overlap", capturedAt: 1000, selectionAlias: "manifest-overlap" };
const args = { selectionAlias: host.selectionAlias };
const path = "fixture:vercel/expected-events";
const observed = "fixture:vercel/observed-subscriptions";
const query = { ...host, capturedAt: String(host.capturedAt) };
function sample(path: string, rows: unknown[], extra = {}): Read {
  return { path, query, result: { source: path, ...host, selectionState: "complete", rows, ...extra } };
}
const first = { alias: "one", events: ["a", "b", "c", "d", "e"] };
const second = { alias: "two", events: ["h", "i", "j"] };
function present(...events: string[]) {
  return events.map(alias => ({ alias, status: "present" }));
}
const one = { alias: "one", state: "complete", events: [
  ...present("f", "c", "a", "g", "b"), { alias: "d", status: "confirmed_absent" },
  { alias: "e", status: "confirmed_absent" },
] };
const two = { alias: "two", state: "complete", events: present("i", "h", "j", "k") };

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "disjoint_cohorts", args, reads: [sample(path, [first, second], { note: "private-fixture" }), sample(observed, [two, one])],
    expected: "complete selection, 2/2 comparable, 6 shared, 2 missing, 3 unexpected, 5/11 mismatched, supplied sets only" },
  { name: "missing_overlap", args, reads: [sample(path, [first, second]),
    sample(observed, [one, { ...two, events: present("h", "i") }], { selectionState: "partial" })],
    expected: "partial selection, 1/2 comparable, 3 shared, 2 missing, 2 unexpected, 4/7 mismatched, supplied sets only" },
  { name: "empty", args, reads: [sample(path, [{ ...first, events: [] }]), sample(observed, [{ ...one, events: [] }])],
    expected: "complete selection, 1/1 comparable, 0 shared, 0 missing, 0 unexpected, mismatch rate unknown, supplied sets only" },
  { name: "unavailable", args, reads: [sample(path, [first]), sample(observed, [{ ...one, state: "unavailable", events: [] }])],
    expected: "complete selection, 0/1 comparable, overlap unknown, supplied sets only" },
  { name: "wrong_source", args, reads: [sample(path, [first], { source: "fixture:other" })],
    expected: "unavailable:scope_mismatch, supplied sets only" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "unavailable:timeout, supplied sets only" },
];
