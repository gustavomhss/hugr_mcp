import { z } from "zod";

export const description = "For orders created in [windowStart, windowEnd), count observed failed versus resolved attempts and distinguish recovery from failures only through cutoff. Pending or unreliable evidence stays inconclusive. No settlement or loss inference.";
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
  orders: z.array(z.strictObject({ order: alias, createdAt: time })).max(24),
  events: z.array(event).max(64),
}).refine(s => s.coveredFrom <= s.coveredThrough, "Reversed source coverage");

const count = z.number().int().min(0).max(64);
const summary = z.strictObject({
  order: alias,
  outcome: z.enum(["recovered", "failedOnly", "succeededWithoutPriorFailure",
    "pending", "noAttempts", "ambiguousSequence", "conflict", "partial", "unlinked"]),
  failed: count, succeeded: count, pending: count,
});
export const answer = z.strictObject({
  coverage: z.enum(["complete", "partial", "unlinked", "conflict"]),
  duplicateEvents: count, unlinkedAttempts: count, conflictingAttempts: count,
  failedAttempts: count, resolvedAttempts: count, pendingAttempts: count,
  recovered: count, failedOnly: count, succeededWithoutPriorFailure: count, inconclusive: count,
  orders: z.array(summary).max(24),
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
  const orders = [...selected].sort().map<Row>(order => {
    const events = linked.filter(e => e.order === order);
    return {
      order, outcome: classify(events, coverage),
      failed: events.filter(e => e.state === "failed").length,
      succeeded: events.filter(e => e.state === "succeeded").length,
      pending: events.filter(e => e.state === "pending").length,
    };
  });
  const recovered = orders.filter(r => r.outcome === "recovered").length;
  const failedOnly = orders.filter(r => r.outcome === "failedOnly").length;
  const succeededWithoutPriorFailure = orders.filter(r => r.outcome === "succeededWithoutPriorFailure").length;
  const pendingAttempts = linked.filter(e => e.state === "pending").length;
  return {
    coverage, duplicateEvents, unlinkedAttempts, conflictingAttempts: conflicts.size,
    failedAttempts: linked.filter(e => e.state === "failed").length,
    resolvedAttempts: linked.length - pendingAttempts, pendingAttempts,
    recovered, failedOnly, succeededWithoutPriorFailure,
    inconclusive: orders.length - recovered - failedOnly - succeededWithoutPriorFailure,
    orders,
  };
}
