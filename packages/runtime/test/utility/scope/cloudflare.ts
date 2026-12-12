// Local synthetic fixture port for tl_platform_incident_triage/MIGRATION.md.
// The host counts distinct completed units per half-open window (Unix seconds).
// No Cloudflare API mapping. Provider context only, no execution events consumed:
// https://developers.cloudflare.com/workflows/observability/metrics-analytics/
import { type Read, ReadFailure } from "../replay.js";

export const host = { workload: "sample_jobs", boundary: 1770000000, seconds: 300, targetPerMinute: 10 };
const args = { workload: host.workload };
const query = { workload: host.workload, boundary: "1770000000", seconds: "300" };
const path = "fixture:workload-totals";
const previous = { start: 1769999700, end: 1770000000, covered: 300, completed: 60 };
const current = { start: 1770000000, end: 1770000300, covered: 300, completed: 45 };
function totals(...windows: object[]): Read {
  return { path, query, result: { workload: host.workload, windows, note: "private-fixture" } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "crossing-below-target", args, reads: [totals(current, previous)],
    expected: "Target 10/min, previous 12/min (met), current 9/min (below), change -15 units. Host totals only." },
  { name: "measured-zero", args, reads: [totals({ ...previous, completed: 0 }, { ...current, completed: 50 })],
    expected: "Target 10/min, previous 0/min (below), current 10/min (met), change +50 units. Host totals only." },
  { name: "partial-current", args, reads: [totals(previous, { ...current, covered: 180 })],
    expected: "Target 10/min, previous 12/min (met), current unknown (180/300s), change unknown. Host totals only." },
  { name: "missing-previous", args, reads: [totals(current)],
    expected: "Target 10/min, previous unknown (missing), current 9/min (below), change unknown. Host totals only." },
  { name: "mismatched-window", args, reads: [totals(previous, { ...current, start: 1770000001 })],
    expected: "Throughput unavailable (window_mismatch). Host totals only." },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Throughput unavailable (timeout). Host totals only." },
];
