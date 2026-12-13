import { z } from "zod";

export const description = "Did cancellations among starting subscriptions increase by the threshold? Compares equal disjoint [start,end) windows. One lifetime and plan per ID. Starts at the boundary enter before cancellations at that instant. No causal claim.";
const id = z.string().min(1).max(16).regex(/^[A-Za-z0-9_-]+$/);
const time = z.number().int().min(0).max(4_102_444_799);
const coverage = z.enum(["complete", "partial", "unavailable"]);
export const input = z.strictObject({
  plan: id.describe("Plan alias"),
  baselineStart: time.describe("First window start in Unix seconds"),
  recentStart: time.describe("Second window start in Unix seconds"),
  duration: z.number().int().min(1).max(31_622_400).describe("Length of each window in seconds"),
  minimumPopulation: z.number().int().min(1).max(128).describe("Minimum starting subscriptions per window"),
  thresholdBps: z.number().int().min(1).max(10000).describe("Required increase in basis points"),
});
export const source = z.strictObject({
  account: id, through: time.describe("History complete through this Unix second when coverage is complete"),
  subscriptions: z.strictObject({
    coverage, rows: z.array(z.strictObject({ id, plan: id, startedAt: time })).max(128),
  }),
  terminations: z.strictObject({
    coverage, rows: z.array(z.strictObject({
      event: id, subscription: id, at: time, reason: z.enum(["cancelled", "expired", "unknown"]),
    })).max(256),
  }).describe("Effective terminations across the exported subscriptions, excluding scheduled requests"),
});
const ids = z.array(id).max(128);
const count = z.number().int().min(0).max(128);
const cohort = z.strictObject({
  members: ids, cancelled: ids, excludedEntrants: ids, population: count, cancellations: count,
  percent: z.number().min(0).max(100).nullable(),
});
export const answer = z.strictObject({
  decision: z.enum(["threshold_met", "below_threshold", "too_small", "unknown"]),
  issues: z.array(z.enum(["invalid_windows", "incomplete", "conflicting_history", "unlinked_event", "unknown_reason"])).max(5),
  baseline: cohort.nullable(), recent: cohort.nullable(),
  deltaBps: z.number().min(-10000).max(10000).nullable(),
});

type Data = z.infer<typeof source>;
type Issue = z.infer<typeof answer>["issues"][number];
export function analyze(query: z.infer<typeof input>, data: Data): z.infer<typeof answer> {
  const q = input.parse(query);
  const { subscriptions, terminations, through } = source.parse(data);
  const end = q.recentStart + q.duration;
  const issues = new Set<Issue>();
  const unknown = () => answer.parse({
    decision: "unknown", issues: [...issues].sort(), baseline: null, recent: null, deltaBps: null,
  });
  if (q.baselineStart + q.duration > q.recentStart || end > 4_102_444_800) {
    issues.add("invalid_windows");
    return unknown();
  }
  if (subscriptions.coverage !== "complete" || terminations.coverage !== "complete" || through < end - 1)
    issues.add("incomplete");

  const starts = new Map<string, Data["subscriptions"]["rows"][number]>();
  for (const row of subscriptions.rows) {
    if (row.startedAt >= end) continue;
    const prev = starts.get(row.id);
    if (prev && (prev.plan !== row.plan || prev.startedAt !== row.startedAt)) issues.add("conflicting_history");
    starts.set(row.id, row);
  }
  type Termination = Data["terminations"]["rows"][number];
  const byEvent = new Map<string, Termination>(), bySubscription = new Map<string, Termination>();
  for (const row of terminations.rows) {
    if (row.at >= end) continue;
    const prev = byEvent.get(row.event), priorEnd = bySubscription.get(row.subscription);
    if ((prev && (prev.subscription !== row.subscription || prev.at !== row.at || prev.reason !== row.reason)) ||
      (priorEnd && (priorEnd.at !== row.at || priorEnd.reason !== row.reason))) issues.add("conflicting_history");
    byEvent.set(row.event, row);
    bySubscription.set(row.subscription, row);
    const start = starts.get(row.subscription);
    if (!start) issues.add("unlinked_event");
    else if (row.at < start.startedAt) issues.add("conflicting_history");
  }
  if (issues.size) return unknown();
  function window(start: number) {
    const members: string[] = [], cancelled: string[] = [], excludedEntrants: string[] = [];
    for (const sub of starts.values()) {
      if (sub.plan !== q.plan || sub.startedAt >= start + q.duration) continue;
      const stop = bySubscription.get(sub.id);
      if (stop && stop.at < start) continue;
      if (sub.startedAt > start) {
        excludedEntrants.push(sub.id);
        continue;
      }
      members.push(sub.id);
      if (stop && stop.at < start + q.duration) {
        if (stop.reason === "cancelled") cancelled.push(sub.id);
        if (stop.reason === "unknown") issues.add("unknown_reason");
      }
    }
    return {
      members: members.sort(), cancelled: cancelled.sort(), excludedEntrants: excludedEntrants.sort(),
      population: members.length, cancellations: cancelled.length,
      percent: members.length ? 100 * cancelled.length / members.length : null,
    };
  }
  const baseline = window(q.baselineStart), recent = window(q.recentStart);
  if (issues.size) return unknown();
  if (Math.min(baseline.population, recent.population) < q.minimumPopulation)
    return answer.parse({ decision: "too_small", issues: [], baseline, recent, deltaBps: null });
  // At most 128 * 128 * 10000, so integer comparison is exact even for repeating fractions.
  const numerator = 10000 * (recent.cancellations * baseline.population - baseline.cancellations * recent.population);
  const denominator = baseline.population * recent.population;
  return answer.parse({
    decision: numerator >= q.thresholdBps * denominator ? "threshold_met" : "below_threshold",
    issues: [], baseline, recent, deltaBps: numerator / denominator,
  });
}
