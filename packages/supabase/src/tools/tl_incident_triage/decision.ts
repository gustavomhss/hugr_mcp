import { z } from "zod";

const alias = z.string().min(1).max(32).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);

export const description = "Which functions had more errors than expected at their previous rate after a release? Equal adjacent windows, disjoint function buckets and observed versions only. No causal attribution.";
export const input = z.strictObject({
  project: alias.describe("Authorized project alias"),
  release: alias.describe("Publication alias in that project"),
});
const n = z.number().int().min(0).max(1_000_000);
const bucket = z.strictObject({ fn: alias, version: alias, start: time, end: time, executions: n, errors: n });
export const source = z.strictObject({
  project: alias, releases: z.array(z.strictObject({ id: alias, at: time })).max(12),
  start: time, end: time, coverage,
  buckets: z.array(bucket).max(48).describe("Disjoint per-function count intervals [start,end) in Unix seconds. Include explicit zeroes."),
}).refine(s => s.start < s.end && s.buckets.every(r => s.start <= r.start && r.start < r.end &&
  r.end <= s.end && r.errors <= r.executions) && (s.coverage !== "unavailable" || !s.buckets.length), "Invalid function export");

const count = z.number().int().min(0).max(48_000_000);
const side = z.strictObject({
  versions: z.array(alias).max(48), executions: count, errors: count,
  ratePercent: z.number().min(0).max(100).nullable(),
});
const signed = z.number().min(-48_000_000).max(48_000_000).nullable();
const row = z.strictObject({
  fn: alias, before: side.nullable(), after: side.nullable(),
  volumeChange: signed, rateChangePoints: z.number().min(-100).max(100).nullable(),
  excessErrors: signed.describe("Observed minus expected at prior rate, rounded to six decimal places"),
  issue: z.enum(["overlap", "gap", "no_baseline", "no_traffic", "incomplete"]).nullable(),
});
export const answer = z.strictObject({
  decision: z.enum(["increase", "no_increase", "unknown"]),
  issue: z.enum(["scope", "release", "windows", "incomplete", "empty"]).nullable(),
  leaders: z.array(alias).max(24), rows: z.array(row).max(48),
});
type Answer = z.infer<typeof answer>;
type Bucket = z.infer<typeof bucket>;
const round = (value: number) => Math.round(value * 1e6) / 1e6 || 0;
function totals(rows: Bucket[]) {
  const executions = rows.reduce((sum, r) => sum + r.executions, 0);
  const errors = rows.reduce((sum, r) => sum + r.errors, 0);
  return { versions: [...new Set(rows.map(r => r.version))].sort(), executions, errors,
    ratePercent: executions ? round(100 * errors / executions) : null };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Answer {
  const q = input.parse(query), s = source.parse(data);
  const stop = (issue: Answer["issue"]): Answer => ({ decision: "unknown", issue, leaders: [], rows: [] });
  if (s.project !== q.project) return stop("scope");
  const selected = s.releases.filter(r => r.id === q.release);
  const at = selected[0]?.at;
  if (selected.length !== 1 || at === undefined) return stop("release");
  if (at - s.start !== s.end - at) return stop("windows");
  if (!s.buckets.length) return stop(s.coverage === "complete" ? "empty" : "incomplete");

  let best = 0n, denominator = 1n;
  const leaders: string[] = [];
  const rows = [...new Set(s.buckets.map(r => r.fn))].sort().map<z.infer<typeof row>>(fn => {
    const parts = s.buckets.filter(r => r.fn === fn).sort((a, b) => a.start - b.start || a.end - b.end);
    const overlap = parts.some((r, i) => i > 0 && parts[i - 1]!.end > r.start);
    const gap = parts[0]!.start !== s.start || parts.at(-1)!.end !== s.end ||
      parts.some((r, i) => (i > 0 && parts[i - 1]!.end !== r.start) || (r.start < at && r.end > at));
    if (overlap || gap) return { fn, before: null, after: null, volumeChange: null,
      rateChangePoints: null, excessErrors: null, issue: overlap ? "overlap" : "gap" };
    const before = totals(parts.filter(r => r.end <= at)), after = totals(parts.filter(r => r.start >= at));
    const volumeChange = after.executions - before.executions;
    if (!before.executions || !after.executions || s.coverage !== "complete") {
      return { fn, before, after, volumeChange, rateChangePoints: null, excessErrors: null,
        issue: !before.executions ? "no_baseline" : !after.executions ? "no_traffic" : "incomplete" };
    }
    // Products fit safe integers. Compare rational excess before rounding the display.
    const numerator = after.errors * before.executions - before.errors * after.executions;
    const diff = BigInt(numerator) * denominator - best * BigInt(before.executions);
    if (diff > 0n) {
      best = BigInt(numerator);
      denominator = BigInt(before.executions);
      leaders.length = 0;
    }
    if (numerator > 0 && diff >= 0n) leaders.push(fn);
    return { fn, before, after, volumeChange, issue: null, excessErrors: round(numerator / before.executions),
      rateChangePoints: round(100 * (after.errors / after.executions - before.errors / before.executions)) };
  });
  const complete = rows.every(r => !r.issue);
  return answer.parse({ decision: !complete ? "unknown" : leaders.length ? "increase" : "no_increase",
    issue: complete ? null : "incomplete", leaders: complete ? leaders : [], rows });
}
