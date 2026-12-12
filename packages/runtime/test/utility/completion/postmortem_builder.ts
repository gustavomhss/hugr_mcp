// One local synthetic projection at a fixed capture time.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Compare supplied incident durations to the host threshold while preserving missing milestones.";
export const limitation = /selected incidents only/;
export const host = { scopeAlias: "store", capturedAt: 2000, reviewDurationAtLeastSeconds: 300 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:incidents";
const query = { scopeAlias: "store", capturedAt: "2000", reviewDurationAtLeastSeconds: "300" };
const base = { ...host, basis: "matching_software_incident_milestones" };
const incident = (alias: string, resolvedAt: number | null, acknowledgedAt: number | null = 1050) =>
  ({ alias, detectedAt: 1000, acknowledgedAt, mitigatedAt: 1100, resolvedAt });
const complete = { selectionState: "complete", rows: [incident("one", 1300), incident("two", 1150)] };
function projection(data: object, note?: string): Read {
  return { path, query, result: { snapshot: { ...base, ...data }, ...(note ? { note } : {}) } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "comparison", args, reads: [projection(complete, "private-fixture")],
    expected: "selected incidents only: complete selection, 1/2 comparable at least 300s, missing endpoints 0, inconsistent 0, incomplete milestones 0" },
  { name: "partial", args, reads: [projection({ selectionState: "partial", rows: [incident("one", 1350, null), incident("two", null)] })],
    expected: "selected incidents only: partial selection, 1/1 comparable at least 300s, missing endpoints 1, inconsistent 0, incomplete milestones 2" },
  { name: "chronology", args, reads: [projection({ selectionState: "complete", rows: [incident("late", 2100), incident("early", 1090)] })],
    expected: "selected incidents only: complete selection, no comparable durations, missing endpoints 0, inconsistent 2, incomplete milestones 0" },
  { name: "duplicate", args, reads: [projection({ ...complete, rows: [incident("one", 1200), incident("one", 1400)] })],
    expected: "selected incidents only: unavailable:malformed" },
  { name: "wrong_scope", args, reads: [projection({ ...complete, scopeAlias: "other" })],
    expected: "selected incidents only: unavailable:scope_mismatch" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "selected incidents only: unavailable:timeout" },
];
