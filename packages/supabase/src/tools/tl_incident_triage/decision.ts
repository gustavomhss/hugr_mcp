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
const windowIssue = z.enum(["no_traffic", "invalid_status", "mixed_versions", "invalid_version"]);
const gap = z.strictObject({ fn: alias, start: time, end: time, issue: windowIssue });
export const source = z.strictObject({
  project: alias, releases: z.array(z.strictObject({ id: alias, at: time })).max(12),
  start: time, end: time, coverage,
  gaps: z.array(gap).max(24).optional(),
  buckets: z.array(bucket).max(48).describe("Disjoint per-function count intervals [start,end) in Unix seconds. Include explicit zeroes."),
}).refine(({ start, end, buckets, coverage, gaps = [] }) => {
  if (start >= end || buckets.length + gaps.length > 48) return false;
  if (coverage === "unavailable" && (buckets.length || gaps.length)) return false;
  if (!buckets.every(r => start <= r.start && r.start < r.end && r.end <= end && r.errors <= r.executions)) return false;
  const at = (start + end) / 2;
  return gaps.every((g, i) =>
    ((g.start === start && g.end === at) || (g.start === at && g.end === end)) &&
    !gaps.slice(0, i).some(r => r.fn === g.fn && r.start === g.start) &&
    !buckets.some(r => r.fn === g.fn && r.end > g.start && r.start < g.end));
}, "Invalid function export");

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
  issue: z.enum(["overlap", "gap", "no_baseline", "incomplete", ...windowIssue.options]).nullable(),
  beforeIssue: windowIssue.optional(), afterIssue: windowIssue.optional(),
});
export const answer = z.strictObject({
  decision: z.enum(["increase", "no_increase", "unknown"]),
  issue: z.enum(["scope", "release", "windows", "incomplete", "empty"]).nullable(),
  leaders: z.array(alias).max(24), rows: z.array(row).max(48),
  errorBridge: z.strictObject({
    observedChange: z.int().min(-48_000_000).max(48_000_000),
    volumeEffect: signed.unwrap(), mixEffect: signed.unwrap(), rateEffect: signed.unwrap(),
    pooledRate: z.enum(["higher", "equal", "lower"]),
    sufficientAlone: z.array(alias).max(24),
    minimumRateRestorations: z.array(alias).max(24).nullable(),
  }).nullable().optional(),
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

// Decompose errors at fixed old rates, first scaling volume, then changing the
// function mix. Compare the resulting fractions before rounding any amounts.
function errorBridge(rows: Answer["rows"]): Answer["errorBridge"] {
  if (rows.some(r => r.issue)) return null;
  let beforeN = 0, beforeE = 0, afterN = 0, afterE = 0;
  for (const { before, after } of rows) {
    beforeN += before!.executions;
    beforeE += before!.errors;
    afterN += after!.executions;
    afterE += after!.errors;
  }
  // At most 24 denominators (one for each disjoint pair).
  const scale = rows.reduce((n, r) => n * BigInt(r.before!.executions), BigInt(beforeN));
  const amounts = rows.map(({ fn, before, after }) => ({
    fn, excess: BigInt(after!.errors * before!.executions - before!.errors * after!.executions)
      * (scale / BigInt(before!.executions)),
  })).sort((a, b) => a.excess === b.excess ? 0 : a.excess > b.excess ? -1 : 1);
  const volume = BigInt(beforeE * (afterN - beforeN)) * (scale / BigInt(beforeN));
  const abovePriorRate = BigInt(afterE - beforeE) * scale - volume;
  const rate = amounts.reduce((n, r) => n + r.excess, 0n);
  const display = (n: bigint) => round(Number(n) / Number(scale));
  const sufficientAlone = amounts.filter(r => abovePriorRate > 0n && r.excess >= abovePriorRate).map(r => r.fn);
  const restored: string[] = [];
  let remaining = abovePriorRate;
  for (const { fn, excess } of amounts) {
    if (remaining <= 0n || excess <= 0n) break;
    restored.push(fn);
    remaining -= excess;
  }
  return {
    observedChange: afterE - beforeE, volumeEffect: display(volume),
    mixEffect: display(abovePriorRate - rate), rateEffect: display(rate),
    pooledRate: abovePriorRate > 0n ? "higher" : abovePriorRate < 0n ? "lower" : "equal",
    sufficientAlone, minimumRateRestorations: remaining > 0n ? null : restored,
  };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Answer {
  const q = input.parse(query), s = source.parse(data);
  const stop = (issue: Answer["issue"]): Answer => ({ decision: "unknown", issue, leaders: [], rows: [] });
  if (s.project !== q.project) return stop("scope");
  const selected = s.releases.filter(r => r.id === q.release);
  const at = selected[0]?.at;
  if (selected.length !== 1 || at === undefined) return stop("release");
  if (at - s.start !== s.end - at) return stop("windows");
  if (!s.buckets.length && !s.gaps?.length) return stop(s.coverage === "complete" ? "empty" : "incomplete");

  let best = 0n, denominator = 1n;
  const leaders: string[] = [];
  const functions = new Set([...s.buckets, ...(s.gaps ?? [])].map(r => r.fn));
  const rows = [...functions].sort().map<z.infer<typeof row>>(fn => {
    const parts = s.buckets.filter(r => r.fn === fn).sort((a, b) => a.start - b.start || a.end - b.end);
    const beforeIssue = s.gaps?.find(g => g.fn === fn && g.end === at)?.issue;
    const afterIssue = s.gaps?.find(g => g.fn === fn && g.start === at)?.issue;
    if (beforeIssue || afterIssue) {
      const only = parts.length === 1 ? parts[0] : undefined;
      return { fn, before: only?.start === s.start && only.end === at ? totals(parts) : null,
        after: only?.start === at && only.end === s.end ? totals(parts) : null,
        volumeChange: null, rateChangePoints: null, excessErrors: null,
        issue: beforeIssue === "no_traffic" ? "no_baseline" : beforeIssue ?? afterIssue!,
        ...(beforeIssue && { beforeIssue }), ...(afterIssue && { afterIssue }) };
    }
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
    errorBridge: errorBridge(rows), issue: complete ? null : "incomplete", leaders: complete ? leaders : [], rows });
}
