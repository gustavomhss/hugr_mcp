// Synthetic host projection, attested selection and aliases. No provider API.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Summarize confirmed absences among comparable expected recipients of one feature.";
export const limitation = /Selected recipients only/;
export const host = { scopeAlias: "entitlement-cohorts", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:stripe/entitlement-cohorts";
const query = args;
const base = { ...host, basis: "disjoint_unique_expected_recipients", selectionState: "complete" };
const north = { alias: "north", expectedRecipients: 10, present: 8, confirmedAbsent: 2, unknown: 0 };
const south = { alias: "south", expectedRecipients: 4, present: 2, confirmedAbsent: 1, unknown: 1 };
function projection(snapshot: unknown, extra = {}): Read {
  return { path, query, result: { snapshot, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "weighted", args, reads: [
    projection({ ...base, cohorts: [north, south] }, { note: "private-fixture" })],
    expected: "Selected recipients only. complete selection, 3/13 confirmed absent, 1 unknown of 14" },
  { name: "partial", args, reads: [
    projection({ ...base, selectionState: "partial", cohorts: [south] })],
    expected: "Selected recipients only. partial selection, 1/3 confirmed absent, 1 unknown of 4" },
  { name: "unresolved", args, reads: [
    projection({ ...base, cohorts: [{ ...north, present: 0, confirmedAbsent: 0, unknown: 10 }] })],
    expected: "Selected recipients only. complete selection, absence share unknown, 10 unknown of 10" },
  { name: "invalid_partition", args, reads: [
    projection({ ...base, cohorts: [{ ...north, present: 9 }] })],
    expected: "Selected recipients only. unavailable (malformed)" },
  { name: "wrong_capture", args, reads: [
    projection({ ...base, capturedAt: 1700003601, cohorts: [north] })],
    expected: "Selected recipients only. unavailable (scope_mismatch)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Selected recipients only. unavailable (timeout)" },
];
