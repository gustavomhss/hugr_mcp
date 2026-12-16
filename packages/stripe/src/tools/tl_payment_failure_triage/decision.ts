import { z } from "zod";

export const description = "Compare charge outcomes by PaymentIntent created in [windowStart, windowEnd) through cutoff. Commercial recovery requires independent order links for all selected intents. Check retry timing and repeated successes without inferring settlement or loss.";
const time = z.number().int().min(0).max(253402300799);
const alias = z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/);

export const input = z.strictObject({
  windowStart: time.describe("Inclusive order creation start in Unix seconds"),
  windowEnd: time.describe("Exclusive order creation end in Unix seconds"),
  cutoff: time.describe("Inclusive event cutoff in Unix seconds, at or after windowEnd"),
}).refine(q => q.windowStart < q.windowEnd && q.windowEnd <= q.cutoff, "Invalid order window or cutoff");

const event = z.strictObject({
  event: alias, attempt: alias, order: alias.nullable(), at: time,
  state: z.enum(["failed", "succeeded", "pending"]),
});
export const source = z.strictObject({
  coveredFrom: time, coveredThrough: time,
  ordersComplete: z.boolean(), eventsComplete: z.boolean(),
  orders: z.array(z.strictObject({ order: alias, createdAt: time, commercialOrder: alias.nullable().optional() })).max(24),
  events: z.array(event).max(64),
}).refine(s => s.coveredFrom <= s.coveredThrough, "Reversed source coverage");

const count = z.number().int().min(0).max(64);
const summary = z.strictObject({
  order: alias,
  outcome: z.enum(["recovered", "failedOnly", "succeededWithoutPriorFailure",
    "pending", "noAttempts", "ambiguousSequence", "conflict", "partial", "unlinked"]),
  failed: count, succeeded: count, pending: count,
  failureTimes: z.array(time).max(64).optional(),
});
const cohort = z.strictObject({
  recovered: count, failedOnly: count, succeededWithoutPriorFailure: count, inconclusive: count,
  orders: z.array(summary).max(24),
});
export const answer = z.strictObject({
  coverage: z.enum(["complete", "partial", "unlinked", "conflict"]),
  duplicateEvents: count, unlinkedAttempts: count, conflictingAttempts: count,
  failedAttempts: count, resolvedAttempts: count, pendingAttempts: count,
  recovered: count, failedOnly: count, succeededWithoutPriorFailure: count, inconclusive: count,
  orders: z.array(summary.extend({ commercialOrder: alias.optional() })).max(24),
  intentCount: count.optional(), commercial: cohort.nullable().optional(),
  retryReview: z.strictObject({
    unit: z.enum(["intent", "commercialOrder"]),
    repeatedSuccesses: z.array(alias).max(24),
    recovered: z.array(z.strictObject({
      order: alias, firstFailureAt: time, firstSuccessAt: time, elapsedSeconds: time,
      failedOnlyIntents: z.array(alias).max(24),
    })).max(24),
  }).optional(),
});

type Event = z.infer<typeof event>;
type Result = z.infer<typeof answer>;
type Row = z.infer<typeof summary>;

function classify(events: Event[], coverage: Result["coverage"]): Row["outcome"] {
  if (coverage !== "complete") return coverage;
  if (!events.length) return "noAttempts";
  if (events.some(e => e.state === "pending")) return "pending";
  const firstFailure = Math.min(...events.filter(e => e.state === "failed").map(e => e.at));
  const firstSuccess = Math.min(...events.filter(e => e.state === "succeeded").map(e => e.at));
  if (firstSuccess === Infinity) return "failedOnly";
  if (firstFailure === firstSuccess) return "ambiguousSequence";
  return firstFailure < firstSuccess ? "recovered" : "succeededWithoutPriorFailure";
}

function summarize(selected: Set<string>, linked: Event[], coverage: Result["coverage"]) {
  const orders = [...selected].sort().map<Row>(order => {
    const events = linked.filter(e => e.order === order);
    const outcome = classify(events, coverage);
    const failed = events.filter(e => e.state === "failed");
    return {
      order, outcome, failed: failed.length,
      ...(outcome === "failedOnly" ? { failureTimes: failed.map(e => e.at).sort((a, b) => a - b) } : {}),
      succeeded: events.filter(e => e.state === "succeeded").length,
      pending: events.filter(e => e.state === "pending").length,
    };
  });
  const recovered = orders.filter(r => r.outcome === "recovered").length;
  const failedOnly = orders.filter(r => r.outcome === "failedOnly").length;
  const succeededWithoutPriorFailure = orders.filter(r => r.outcome === "succeededWithoutPriorFailure").length;
  return {
    orders, recovered, failedOnly, succeededWithoutPriorFailure,
    inconclusive: orders.length - recovered - failedOnly - succeededWithoutPriorFailure,
  };
}

export function analyze(query: z.infer<typeof input>, data: z.infer<typeof source>): Result {
  const { windowStart, windowEnd, cutoff } = input.parse(query);
  const s = source.parse(data);
  const created = new Map<string, number>();
  const selected = new Set<string>();
  const ambiguous = new Set<string>();
  for (const { order, createdAt } of s.orders) {
    if (createdAt > cutoff) continue;
    if (created.has(order) && created.get(order) !== createdAt) ambiguous.add(order);
    created.set(order, createdAt);
    if (createdAt >= windowStart && createdAt < windowEnd) selected.add(order);
  }

  // Compare all fields before folding repeated deliveries. A reused event ID
  // contaminates every attempt sharing it, independent of delivery order.
  const seen = new Map<string, Event>();
  const attempts = new Map<string, Event[]>();
  const conflicts = new Set<string>();
  const distinct = new Set<string>();
  let duplicateEvents = 0;
  for (const e of s.events) {
    if (e.at > cutoff || e.at < s.coveredFrom || e.at > s.coveredThrough) continue;
    const key = JSON.stringify([e.event, e.attempt, e.order, e.at, e.state]);
    if (distinct.has(key)) { duplicateEvents++; continue; }
    distinct.add(key);
    const previous = seen.get(e.event);
    if (previous) {
      conflicts.add(previous.attempt);
      conflicts.add(e.attempt);
    }
    seen.set(e.event, e);
    const group = attempts.get(e.attempt) ?? [];
    group.push(e);
    attempts.set(e.attempt, group);
  }

  const linked: Event[] = [];
  let unlinkedAttempts = 0;
  for (const [attempt, group] of attempts) {
    if (conflicts.has(attempt)) continue;
    group.sort((a, b) => a.at - b.at);
    const first = group[0]!;
    const terminal = group.find(e => e.state !== "pending");
    const order = first.order;
    if (group.some(e => e.order !== order || (terminal && e.state !== terminal.state &&
        (e.state !== "pending" || e.at > terminal.at)))) {
      conflicts.add(attempt);
      continue;
    }
    if (order === null || !created.has(order)) { unlinkedAttempts++; continue; }
    if (ambiguous.has(order) || first.at < created.get(order)!) {
      conflicts.add(attempt);
      continue;
    }
    if (selected.has(order)) linked.push(terminal ?? first);
  }

  // With unknown ownership, even an apparently failed-only order may have
  // recovered. Retain observed counts but withhold cohort conclusions.
  const coverage = conflicts.size || ambiguous.size ? "conflict"
    : unlinkedAttempts ? "unlinked"
    : !s.ordersComplete || !s.eventsComplete || s.coveredFrom > windowStart ||
      s.coveredThrough < cutoff
      ? "partial" : "complete";
  const intents = summarize(selected, linked, coverage);
  // One missing or conflicting link could hide a retry for any order.
  // Preserve the intent outcomes even when the commercial rollup is unavailable.
  const links = new Map<string, string | null>();
  for (const { order, commercialOrder } of s.orders) {
    if (!selected.has(order)) continue;
    const value = commercialOrder ?? null;
    links.set(order, links.has(order) && links.get(order) !== value ? null : value);
  }
  const commercial = coverage === "complete" && links.size && [...links.values()].every(Boolean)
    ? summarize(new Set([...links.values()].map(id => id!)),
      linked.map(e => ({ ...e, order: links.get(e.order!)! })), coverage)
    : null;
  // Review only unambiguous recoveries. A failed intent can look actionable in
  // isolation even though another intent recovered the same commercial order.
  const units = (commercial ?? intents).orders;
  const retryReview: Result["retryReview"] = coverage !== "complete" ? undefined : {
    unit: commercial ? "commercialOrder" : "intent",
    repeatedSuccesses: units.filter(row => row.succeeded > 1).map(row => row.order),
    recovered: units.filter(row => row.outcome === "recovered").map(({ order }) => {
      const matches = (intent: string) => (commercial ? links.get(intent) : intent) === order;
      const events = linked.filter(e => matches(e.order!));
      const firstFailureAt = Math.min(...events.filter(e => e.state === "failed").map(e => e.at));
      const firstSuccessAt = Math.min(...events.filter(e => e.state === "succeeded").map(e => e.at));
      const failedOnlyIntents = intents.orders
        .filter(i => i.outcome === "failedOnly" && matches(i.order)).map(i => i.order);
      return { order, firstFailureAt, firstSuccessAt, elapsedSeconds: firstSuccessAt - firstFailureAt, failedOnlyIntents };
    }),
  };
  const pendingAttempts = linked.filter(e => e.state === "pending").length;
  return {
    coverage, duplicateEvents, unlinkedAttempts, conflictingAttempts: conflicts.size,
    failedAttempts: linked.filter(e => e.state === "failed").length,
    resolvedAttempts: linked.length - pendingAttempts, pendingAttempts,
    ...intents, ...(retryReview && { retryReview }),
    orders: intents.orders.map(row => {
      const commercialOrder = links.get(row.order);
      return commercialOrder ? { ...row, commercialOrder } : row;
    }),
    ...(s.orders.some(r => r.commercialOrder !== undefined) ? { intentCount: selected.size, commercial } : {}),
  };
}
