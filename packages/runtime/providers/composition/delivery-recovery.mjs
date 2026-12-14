import { compareCohortRates } from "./operators.mjs";
import { z } from "zod";
import { collectors } from "../tasks/stripe.mjs";

const stripe = collectors["stripe/webhook_delivery_lag_vs_edge"];
const obj = z.strictObject;
const count = z.int().nonnegative();
const time = count.max(4102444799);
const known = value => !/^(unknown|missing|unavailable|unmapped|none|null|undefined|inconclusive|unspecified)$/i.test(value);
const alias = z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,23}$/).refine(known);
const key = z.union([alias, z.string().regex(/^evt_[a-zA-Z0-9_]{1,120}$/)]);
const ratio = z.number().min(0).max(1).nullable();
const scope = { account: alias, queue: alias };
const inputs = {
  delivery: obj({
    ...scope, options: stripe.config.refine(o => known(o.destination) &&
      (o.attempts ?? []).every(a => a.destination !== o.destination || known(a.delivery))),
    starts: z.array(obj({ delivery: key, started: time })).max(1000).optional(),
    attemptIds: z.array(alias).max(1000).optional(),
  }),
  consumer: obj({
    ...scope, live: z.boolean(), destination: alias, from: time, completeThrough: time, complete: z.boolean(),
    events: z.array(obj({
      destination: alias, delivery: key, job: alias, at: time, stage: z.enum(["queued", "ack"]),
    })).max(4000),
  }),
};

const stage = z.enum(["noAttempt", "failedOnly", "acceptedNoQueue", "queuedNoAck", "acknowledged", "unknown"]);
const totals = obj(Object.fromEntries(stage.options.map(name => [name, count])));
const point = obj({ row: count, elapsed: count }).nullable();
const witness = obj({
  startRow: count.nullable(), attemptRow: count.nullable(), firstAttempt: point, firstSuccess: point,
  firstFailure: point, firstQueued: point, queued: point, ack: point, atDeadline: stage, atFollowUp: stage,
});
const cohort = obj({
  deliveries: count, attempts: count, retryRecoveries: count, tiedOutcomes: count,
  completed: count, delayed: count, delayedShare: ratio, unresolved: count,
  deadlineMisses: count.nullable(), missedShare: ratio,
  acknowledgedByDeadline: count, acknowledgedByFollowUp: count, ackMissedShare: ratio,
  ackWithoutHttpSuccess: count, multipleJobs: count, unknownConsumer: count,
  atDeadline: totals, atFollowUp: totals, deadlineMissesAtFollowUp: totals.nullable(),
  examples: z.array(witness).max(6), omitted: count,
});
const trend = obj({
  direction: z.enum(["worse", "better", "unchanged", "unknown"]),
  deltaPercentagePoints: z.number().min(-100).max(100).nullable(),
});
const gap = z.enum(["scope_mismatch", "partial_delivery", "partial_consumer", "short_consumer_window",
  "empty_baseline", "empty_recent", "unmatched_events", "invalid_job_history", "missing_attempt_ids"]);
const output = obj({
  outcome: z.enum(["observed", "not_observed", "inconclusive"]),
  window: obj({ baselineStart: time, recentStart: time, end: time, delayThreshold: time, followUp: time }),
  metrics: obj({
    baseline: cohort, recent: cohort, httpMisses: trend, conditionalDelay: trend, ackMisses: trend,
    conflictingDirections: z.boolean().nullable(),
  }),
  coverage: obj({
    explicitStarts: z.boolean(), matchedScope: z.boolean(), deduplicatedAttempts: count, deduplicatedEvents: count,
    excludedOtherDestination: count, outsideWindows: count, afterFollowUp: count,
    excludedConsumerEvents: count, unmatchedEvents: count, afterFollowUpEvents: count, invalidJobs: count,
    unmatchedRows: z.array(count).max(6), invalidRows: z.array(count).max(6),
  }),
  gaps: z.array(gap).max(gap.options.length),
  limitations: z.array(z.string().max(240)).max(5),
});

function requireEvidence(ok) {
  if (!ok) throw Error("inconsistent_delivery_evidence");
}
const byTime = (a, b) => a.elapsed - b.elapsed || a.row - b.row;
const rate = (n, d) => d ? n / d : null;

// Keep the entire population. Stripe's firstAttempts is a bounded example list.
// A start with only post-horizon attempts still belongs to its original cohort.
function histories({ options, starts, attemptIds }, window, coverage) {
  const rows = options.attempts ?? options.httpLog;
  requireEvidence(!attemptIds || rows.length === attemptIds.length);
  const all = new Map(), seen = new Map();
  function add(delivery, started, startRow) {
    all.set(delivery, { started, startRow, attemptRow: null, attempts: [], jobs: new Map(), invalid: false });
  }
  for (const [row, s] of (starts ?? []).entries()) {
    requireEvidence(!all.has(s.delivery) && s.started >= window.baselineStart && s.started < window.end);
    add(s.delivery, s.started, row);
  }
  for (const [row, a] of rows.entries()) {
    if (a.destination !== options.destination) continue;
    const delivery = a.delivery ?? a.event, started = a.started ?? a.created;
    const signature = JSON.stringify([delivery, started, a.at, a.success ?? a.status]);
    const id = attemptIds?.[row] ?? signature;
    const duplicate = seen.has(id);
    requireEvidence(!duplicate || seen.get(id) === signature);
    seen.set(id, signature);
    const record = all.get(delivery);
    requireEvidence(!record || record.started === started);
    if (started < window.baselineStart || started >= window.end) continue;
    requireEvidence(!starts || record);
    if (!record) add(delivery, started, null);
    const d = all.get(delivery);
    d.attemptRow ??= row;
    const elapsed = a.at - started;
    if (elapsed > window.followUp) continue;
    if (duplicate) {
      coverage.deduplicatedAttempts++;
      continue;
    }
    d.attempts.push({ row, elapsed, success: a.success ?? (a.status >= 200 && a.status < 300) });
  }
  return all;
}

// Acknowledgments must reference the same queue job as their enqueue.
// Never synthesize a sequence by pairing rows from different retries.
function attachConsumer(all, consumer, window, coverage) {
  const owners = new Map(), bad = new Set();
  requireEvidence(consumer.from <= consumer.completeThrough);
  for (const [row, e] of consumer.events.entries()) {
    requireEvidence(e.at >= consumer.from && e.at <= consumer.completeThrough);
    if (!coverage.matchedScope || e.destination !== consumer.destination) {
      coverage.excludedConsumerEvents++;
      continue;
    }
    const d = all.get(e.delivery);
    if (!d) {
      coverage.unmatchedEvents++;
      if (coverage.unmatchedRows.length < 6) coverage.unmatchedRows.push(row);
      continue;
    }
    const elapsed = e.at - d.started;
    if (elapsed > window.followUp) {
      coverage.afterFollowUpEvents++;
      continue;
    }
    const owner = owners.get(e.job);
    if (owner && owner !== d) {
      owner.invalid = true;
      bad.add(e.job);
    }
    owners.set(e.job, d);
    if (!d.jobs.has(e.job)) d.jobs.set(e.job, { firstRow: row });
    const job = d.jobs.get(e.job);
    if (elapsed < 0 || job[e.stage] && job[e.stage].elapsed !== elapsed) bad.add(e.job);
    else if (job[e.stage]) coverage.deduplicatedEvents++;
    else job[e.stage] = { row, elapsed };
  }
  for (const d of all.values()) {
    for (const [key, { queued, ack, firstRow }] of d.jobs) {
      if (!queued || (ack && ack.elapsed < queued.elapsed)) bad.add(key);
      if (bad.has(key)) {
        d.invalid = true;
        if (coverage.invalidRows.length < 6) coverage.invalidRows.push(firstRow);
      }
    }
  }
  coverage.invalidJobs = bad.size;
}

function trace(d, window, consumer, matchedScope, complete) {
  const attempts = d.attempts.sort(byTime);
  const first = attempts[0], ok = attempts.find(a => a.success), fail = attempts.find(a => !a.success);
  const jobs = d.invalid ? [] : [...d.jobs.values()];
  const completed = jobs.filter(j => j.ack).sort((a, b) => byTime(a.ack, b.ack));
  const firstJob = jobs.sort((a, b) => byTime(a.queued, b.queued))[0];
  const ack = completed[0]?.ack;
  const covered = matchedScope && !d.invalid && consumer.complete && consumer.from <= d.started &&
    consumer.completeThrough >= d.started + window.followUp;
  const onTime = (p, t) => p && p.elapsed <= t;
  function stageAt(t) {
    if (onTime(ack, t)) return "acknowledged";
    if (!covered) return "unknown";
    if (onTime(firstJob?.queued, t)) return "queuedNoAck";
    if (onTime(ok, t)) return "acceptedNoQueue";
    if (!complete) return "unknown";
    return onTime(first, t) ? "failedOnly" : "noAttempt";
  }
  const point = a => a ? { row: a.row, elapsed: a.elapsed } : null;
  return {
    attempts: attempts.length, covered, multipleJobs: jobs.length > 1,
    tied: attempts.some((a, i) => i && attempts[i-1].elapsed === a.elapsed && attempts[i-1].success !== a.success),
    witness: {
      startRow: d.startRow, attemptRow: d.attemptRow, firstAttempt: point(first), firstFailure: point(fail),
      firstSuccess: point(ok), firstQueued: point(firstJob?.queued),
      queued: point((completed[0] ?? firstJob)?.queued), ack: point(ack),
      atDeadline: stageAt(window.delayThreshold), atFollowUp: stageAt(window.followUp),
    },
  };
}

function summarize(rows, deadline, complete) {
  const tally = (items, when) => {
    const out = Object.fromEntries(stage.options.map(name => [name, 0]));
    for (const item of items) out[item.witness[when]]++;
    return out;
  };
  const deliveries = rows.length;
  const successes = rows.filter(r => r.witness.firstSuccess);
  const delayed = successes.filter(r => r.witness.firstSuccess.elapsed > deadline).length;
  const missed = rows.filter(r => !r.witness.firstSuccess || r.witness.firstSuccess.elapsed > deadline);
  const atDeadline = tally(rows, "atDeadline"), atFollowUp = tally(rows, "atFollowUp");
  const unknownConsumer = rows.filter(r => !r.covered).length;
  // Sample one witness per last observed stage, prioritizing missed deliveries.
  const examples = new Map();
  for (const { witness } of [...missed, ...rows]) {
    if (!examples.has(witness.atFollowUp)) examples.set(witness.atFollowUp, witness);
  }
  return {
    deliveries, attempts: rows.reduce((n, r) => n + r.attempts, 0),
    retryRecoveries: successes.filter(({ witness: w }) => w.firstFailure?.elapsed < w.firstSuccess.elapsed).length,
    tiedOutcomes: rows.filter(r => r.tied).length,
    completed: successes.length, delayed, delayedShare: rate(delayed, successes.length),
    unresolved: deliveries - successes.length,
    deadlineMisses: complete ? missed.length : null, missedShare: complete ? rate(missed.length, deliveries) : null,
    acknowledgedByDeadline: atDeadline.acknowledged, acknowledgedByFollowUp: atFollowUp.acknowledged,
    ackMissedShare: complete && !unknownConsumer ? rate(deliveries - atDeadline.acknowledged, deliveries) : null,
    ackWithoutHttpSuccess: rows.filter(r => r.witness.ack && !r.witness.firstSuccess).length,
    multipleJobs: rows.filter(r => r.multipleJobs).length, unknownConsumer, atDeadline, atFollowUp,
    deadlineMissesAtFollowUp: complete ? tally(missed, "atFollowUp") : null,
    examples: [...examples.values()], omitted: deliveries - examples.size,
  };
}

async function evaluate({ delivery, consumer }) {
  const o = delivery.options;
  const source = stripe.answer.parse(await stripe.collect(o, { now: o.completeThrough }));
  const { baselineStart, duration, delayThreshold, followUp } = source;
  const window = { baselineStart, recentStart: baselineStart + duration, end: baselineStart + 2 * duration, delayThreshold, followUp };
  const matchedScope = delivery.account === consumer.account && delivery.queue === consumer.queue &&
    o.live === consumer.live && o.destination === consumer.destination;
  const coverage = {
    explicitStarts: !!delivery.starts, matchedScope, deduplicatedAttempts: 0, deduplicatedEvents: 0,
    excludedOtherDestination: source.excludedOtherDestination, outsideWindows: source.excludedOutside,
    afterFollowUp: source.excludedAfterFollowUp, excludedConsumerEvents: 0, unmatchedEvents: 0,
    afterFollowUpEvents: 0, invalidJobs: 0, unmatchedRows: [], invalidRows: [],
  };
  const all = histories(delivery, window, coverage);
  attachConsumer(all, consumer, window, coverage);
  function period(recent) {
    const rows = [...all.values()].filter(d => (d.started >= window.recentStart) === recent);
    const summary = summarize(rows.map(d => trace(d, window, consumer, matchedScope, o.complete)), delayThreshold, o.complete);
    const expected = recent ? source.recent : source.baseline;
    requireEvidence(expected.completed === summary.completed && expected.delayed === summary.delayed &&
      expected.deliveries === rows.filter(d => d.attemptRow !== null).length);
    return summary;
  }
  const baseline = period(false), recent = period(true);
  const httpMisses = compareCohortRates(baseline, recent, s => s.deadlineMisses, "deliveries");
  const conditionalDelay = compareCohortRates(baseline, recent, s => o.complete ? s.delayed : null, "completed");
  const ackMisses = compareCohortRates(baseline, recent,
    s => s.ackMissedShare === null ? null : s.deliveries - s.acknowledgedByDeadline, "deliveries");
  const gaps = [];
  if (!matchedScope) gaps.push("scope_mismatch");
  if (!o.complete) gaps.push("partial_delivery");
  if (!consumer.complete) gaps.push("partial_consumer");
  if (consumer.from > baselineStart || consumer.completeThrough < window.end + followUp) gaps.push("short_consumer_window");
  if (!baseline.deliveries) gaps.push("empty_baseline");
  if (!recent.deliveries) gaps.push("empty_recent");
  if (coverage.unmatchedEvents) gaps.push("unmatched_events");
  if (coverage.invalidJobs) gaps.push("invalid_job_history");
  if (!delivery.attemptIds) gaps.push("missing_attempt_ids");
  return {
    outcome: !matchedScope || httpMisses.direction === "unknown" ? "inconclusive" :
      httpMisses.direction === "worse" ? "observed" : "not_observed",
    window, metrics: {
      baseline, recent, httpMisses, conditionalDelay, ackMisses,
      conflictingDirections: [httpMisses.direction, conditionalDelay.direction].includes("unknown") ? null :
        httpMisses.direction !== conditionalDelay.direction,
    }, coverage, gaps,
    limitations: [
      "Outcome tests increased HTTP deadline misses among all represented starts. Acknowledgment is a separate measurement.",
      "Coverage and clocks are host assertions. Without a starts ledger, deliveries absent from the entire attempt history are invisible.",
      "Without attempt IDs, identical observations collapse. Equal timestamps cannot establish retry order.",
      "The last observed stage does not establish causation. Acknowledgment may precede the HTTP response or occur despite a failed response.",
    ],
  };
}

export const analysis = {
  id: "delivery_recovery",
  question: "Did the share of deliveries missing the HTTP deadline rise, and how far did each cohort progress?",
  scope: "One account, mode, destination and consumer queue. Compare all starts in adjacent windows at equal follow-up.",
  inputs, output, evaluate,
};
