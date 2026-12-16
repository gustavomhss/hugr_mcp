import { z } from "zod";

export const description = "Did cancellations among starting subscriptions increase by the threshold? Shows how many cancellations would flip the decision at fixed populations. Compares equal disjoint [start,end) windows. One lifetime per ID with a fixed plan or independent price history. Starts at the boundary enter before cancellations at that instant. No causal claim.";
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
  priceHistory: z.strictObject({
    through: time, coverage,
    rows: z.array(z.strictObject({ subscription: id, plan: id, from: time, until: time.nullable() })).max(512),
  }).optional(),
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
  migrations: z.strictObject({ intoPlan: z.int().nonnegative(), outOfPlan: z.int().nonnegative() }).optional(),
  sensitivity: z.strictObject({
    recentNeeded: count.nullable(), fewerToFallBelow: count.nullable(), moreToReach: count.nullable(),
    bothStarts: count, cancelledFromBoth: count, cancelledFromRecentOnly: count,
    stillMetWithoutRecentOnlyCancellations: z.boolean(),
  }).optional(),
  baseline: cohort.nullable(), recent: cohort.nullable(),
  deltaBps: z.number().min(-10000).max(10000).nullable(),
});

type Data = z.infer<typeof source>;
type Issue = z.infer<typeof answer>["issues"][number];
export function analyze(query: z.infer<typeof input>, data: Data): z.infer<typeof answer> {
  const q = input.parse(query);
  const { subscriptions, terminations, through, priceHistory } = source.parse(data);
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
  type Period = NonNullable<Data["priceHistory"]>["rows"][number];
  const periods = new Map<string, Period[]>();
  const migrations = { intoPlan: 0, outOfPlan: 0 };
  if (priceHistory) {
    if (priceHistory.coverage !== "complete" || priceHistory.through < end - 1 || priceHistory.through > through)
      issues.add("incomplete");
    for (const row of priceHistory.rows) {
      if (!subscriptions.rows.some(s => s.id === row.subscription)) issues.add("unlinked_event");
      if (row.from > priceHistory.through || (row.until !== null &&
        (row.until <= row.from || row.until > priceHistory.through))) issues.add("conflicting_history");
      const list = periods.get(row.subscription) ?? [];
      list.push(row);
      periods.set(row.subscription, list);
    }
    for (const sub of starts.values()) {
      const spans = (periods.get(sub.id) ?? []).sort((a, b) => a.from - b.from);
      const stop = terminations.rows.find(r => r.subscription === sub.id && r.at <= priceHistory.through);
      if (!spans.length || spans[0]?.from !== sub.startedAt) issues.add("incomplete");
      const last = spans.at(-1);
      if (last && last.until !== null && last.until !== stop?.at) issues.add("incomplete");
      if (last && ((stop && last.from > stop.at) || (priceHistory.through === through && last.plan !== sub.plan)))
        issues.add("conflicting_history");
      for (let i = 1; i < spans.length; i++) {
        const prev = spans[i - 1]!, curr = spans[i]!;
        if (prev.until === null || prev.until > curr.from) issues.add("conflicting_history");
        else if (prev.until < curr.from) issues.add("incomplete");
        if (curr.plan === prev.plan || curr.from < q.baselineStart || curr.from >= end) continue;
        if (curr.plan === q.plan) migrations.intoPlan++;
        if (prev.plan === q.plan) migrations.outOfPlan++;
      }
    }
  }
  if (issues.size) return unknown();
  const context = priceHistory ? { migrations } : {};
  function window(start: number) {
    const members: string[] = [], cancelled: string[] = [], excludedEntrants: string[] = [];
    for (const sub of starts.values()) {
      if (sub.startedAt >= start + q.duration) continue;
      const at = Math.max(start, sub.startedAt);
      const plan = priceHistory ? periods.get(sub.id)?.filter(row => row.from <= at).at(-1)?.plan : sub.plan;
      if (plan !== q.plan) continue;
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
    return answer.parse({ decision: "too_small", issues: [], ...context, baseline, recent, deltaBps: null });
  // At most 128 * 128 * 10000, so integer comparison is exact even for repeating fractions.
  const numerator = 10000 * (recent.cancellations * baseline.population - baseline.cancellations * recent.population);
  const denominator = baseline.population * recent.population;
  const met = numerator >= q.thresholdBps * denominator;
  // Solve the same integer inequality for the smallest recent cancellation count.
  const needed = Math.ceil((q.thresholdBps * denominator + 10000 * baseline.cancellations * recent.population)
    / (10000 * baseline.population));
  const earlier = new Set(baseline.members);
  const cancelledFromBoth = recent.cancelled.filter(id => earlier.has(id)).length;
  const reachable = needed <= recent.population;
  const sensitivity = { recentNeeded: reachable ? needed : null,
    fewerToFallBelow: met ? recent.cancellations - needed + 1 : null,
    moreToReach: !met && reachable ? needed - recent.cancellations : null,
    bothStarts: recent.members.filter(id => earlier.has(id)).length, cancelledFromBoth,
    cancelledFromRecentOnly: recent.cancellations - cancelledFromBoth,
    stillMetWithoutRecentOnlyCancellations: cancelledFromBoth >= needed };
  return answer.parse({
    sensitivity, decision: met ? "threshold_met" : "below_threshold",
    issues: [], ...context, baseline, recent, deltaBps: numerator / denominator,
  });
}
