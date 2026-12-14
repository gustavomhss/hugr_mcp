import assert from "node:assert/strict";
import test from "node:test";
import { analysis } from "./composition/delivery-recovery.mjs";
import { tasks } from "./tasks/stripe.examples.mjs";
import demo from "../examples/delivery-recovery.json" with { type: "json" };

function fixture() {
  return structuredClone(Object.fromEntries(Object.entries(demo.bindings).map(([k, ref]) => [k, demo.sources[ref]])));
}
async function run(input) {
  const checked = Object.fromEntries(Object.entries(analysis.inputs).map(([k, schema]) => [k, schema.parse(input[k])]));
  const result = await analysis.evaluate(checked);
  const json = JSON.stringify(result);
  assert.ok(Buffer.byteLength(json) < 14000);
  assert.deepEqual(analysis.output.parse(JSON.parse(json)), result);
  for (const cohort of [result.metrics.baseline, result.metrics.recent]) {
    for (const stages of [cohort.atDeadline, cohort.atFollowUp]) {
      assert.equal(Object.values(stages).reduce((a, b) => a + b), cohort.deliveries);
    }
    if (cohort.deadlineMisses !== null) {
      assert.equal(cohort.deadlineMisses, cohort.delayed + cohort.unresolved);
      assert.equal(Object.values(cohort.deadlineMissesAtFollowUp).reduce((a, b) => a + b), cohort.deadlineMisses);
    }
    assert.equal(cohort.examples.length + cohort.omitted, cohort.deliveries);
  }
  return result;
}

test("the same 10% to 8% conditional delay can mask either deterioration or recovery", async () => {
  for (const alternative of [false, true]) {
    const { delivery, consumer } = fixture();
    delete delivery.attemptIds;
    const o = delivery.options = structuredClone(tasks["stripe/webhook_delivery_lag_vs_edge"].options);
    if (alternative) {
      let i = 0;
      for (const a of o.attempts) if (a.started < o.baselineStart + o.duration) {
        a.success = i < 40;
        a.at = a.started + (i++ < 4 ? 15 : 5);
      }
    }
    Object.assign(consumer, { from: o.baselineStart, completeThrough: o.completeThrough, events: [] });
    const { outcome, metrics: m } = await run({ delivery, consumer });
    assert.equal(outcome, alternative ? "not_observed" : "observed");
    assert.deepEqual([m.baseline.delayedShare, m.recent.delayedShare], [0.1, 0.08]);
    assert.deepEqual([m.baseline.missedShare, m.recent.missedShare], [alternative ? 0.64 : 0.1, 0.54]);
    assert.deepEqual([m.baseline.unresolved, m.recent.unresolved], [alternative ? 60 : 0, 50]);
    assert.equal(m.httpMisses.direction, alternative ? "better" : "worse");
    assert.equal(m.httpMisses.deltaPercentagePoints, alternative ? -10 : 44);
    assert.equal(m.conflictingDirections, !alternative);
    assert.equal(m.recent.deadlineMissesAtFollowUp.failedOnly, 50);
    assert.equal(m.recent.deadlineMissesAtFollowUp.acceptedNoQueue, 4);
  }
});

test("stage witnesses distinguish queue stalls, retry recovery and no observed success", async () => {
  const input = fixture();
  const result = await run(input);
  const { baseline, recent, ackMisses } = result.metrics;
  assert.equal(result.outcome, "observed");
  assert.deepEqual(result.gaps, []);
  assert.equal(baseline.retryRecoveries, 1);
  assert.deepEqual(baseline.examples[0].firstFailure, { row: 0, elapsed: 2 });
  assert.deepEqual(baseline.examples[0].firstSuccess, { row: 1, elapsed: 15 });
  assert.equal(baseline.examples[0].atDeadline, "failedOnly");
  assert.equal(baseline.examples[0].atFollowUp, "acknowledged");
  assert.deepEqual(recent.deadlineMissesAtFollowUp, {
    noAttempt: 0, failedOnly: 1, acceptedNoQueue: 0, queuedNoAck: 1, acknowledged: 0, unknown: 0,
  });
  assert.deepEqual(recent.examples[0].queued, { row: 8, elapsed: 8 });
  assert.equal(recent.acknowledgedByDeadline, 1);
  assert.equal(ackMisses.direction, "worse");
  assert.doesNotMatch(JSON.stringify(result), /checkout|orders|shop|B1|J1|R2/);
  assert.deepEqual(await run(input), result);
});

test("equal timestamps do not establish a retry order, duplicates and late successes do not inflate counts", async () => {
  const { delivery, consumer } = fixture();
  const rows = delivery.options.attempts;
  rows[0].at = rows[1].at;
  rows[4].at = rows[4].started + 10;
  rows.push({ ...rows[1] }, { ...rows[5], success: true, at: 320 }, { ...rows[6], success: true, at: 341 });
  delivery.attemptIds.push("A2", "A8", "A9");
  consumer.events.push({ ...consumer.events[8] }, { ...consumer.events[8], stage: "ack", at: 321 });
  const result = await run({ delivery, consumer });
  assert.equal(result.coverage.deduplicatedAttempts, 1);
  assert.equal(result.coverage.deduplicatedEvents, 1);
  assert.equal(result.coverage.afterFollowUp, 1);
  assert.equal(result.coverage.afterFollowUpEvents, 1);
  const { baseline, recent } = result.metrics;
  assert.equal(baseline.tiedOutcomes, 1);
  assert.equal(baseline.retryRecoveries, 0);
  assert.equal(baseline.attempts, 4);
  assert.equal(recent.retryRecoveries, 1);
  assert.equal(recent.delayed, 1);
  assert.equal(recent.completed, 2);
  assert.equal(recent.unresolved, 1);
  assert.equal(recent.acknowledgedByFollowUp, 1);
  rows.reverse();
  delivery.attemptIds.reverse();
  consumer.events.reverse();
  const reordered = await run({ delivery, consumer });
  assert.deepEqual(reordered.metrics.httpMisses, result.metrics.httpMisses);
  assert.deepEqual(reordered.metrics.recent.atFollowUp, recent.atFollowUp);
  assert.equal(reordered.metrics.baseline.retryRecoveries, 0);
});

test("explicit starts include unattempted and post-horizon-only deliveries, with half-open cohort boundaries", async () => {
  const { delivery, consumer } = fixture();
  delete delivery.attemptIds;
  delivery.options.attempts = [
    { destination: "checkout", delivery: "Before", started: 99, at: 101, success: true },
    { destination: "checkout", delivery: "Base", started: 199, at: 209, success: true },
    { destination: "checkout", delivery: "Recent", started: 200, at: 301, success: true },
    { destination: "checkout", delivery: "After", started: 300, at: 300, success: true },
  ];
  delivery.starts = [{ delivery: "Base", started: 199 }, { delivery: "Recent", started: 200 }, { delivery: "Absent", started: 299 }];
  consumer.events = [];
  const { coverage, metrics: m } = await run({ delivery, consumer });
  assert.equal(coverage.outsideWindows, 2);
  assert.equal(coverage.afterFollowUp, 1);
  assert.equal(m.baseline.missedShare, 0);
  assert.equal(m.recent.missedShare, 1);
  assert.equal(m.recent.delayedShare, null);
  assert.equal(m.recent.atFollowUp.noAttempt, 2);
  assert.equal(m.recent.examples[0].startRow, 1);
  assert.equal(m.recent.examples[0].attemptRow, 2);
  assert.equal(m.recent.examples[0].firstAttempt, null);
  delivery.starts.shift();
  await assert.rejects(run({ delivery, consumer }), /inconsistent_delivery_evidence/);
});

test("job-specific ack may precede HTTP success and cannot close another job", async () => {
  const input = fixture();
  const events = input.consumer.events, enqueue = events[8];
  events.push({ ...enqueue, job: "J6", at: 229 }, { ...enqueue, job: "J6", at: 229, stage: "ack" });
  const { metrics: { recent } } = await run(input);
  assert.equal(recent.ackWithoutHttpSuccess, 1);
  assert.equal(recent.multipleJobs, 1);
  const ack = recent.examples.find(w => w.ack);
  assert.deepEqual([ack.firstQueued.row, ack.queued.row, ack.ack.row], [8, 9, 10]);
  assert.equal(recent.acknowledgedByDeadline, 2);
  assert.equal(recent.deadlineMisses, 2);
});

test("bad job chronology, cross-delivery collisions and orphan acks suppress consumer comparisons", async () => {
  for (const edit of [
    { stage: "ack", at: 227 }, { stage: "ack", job: "J99" },
    { at: 219 }, { delivery: "R1" }, { at: 229 },
  ]) {
    const input = fixture();
    input.consumer.events.push({ ...input.consumer.events[8], ...edit });
    const { metrics: m, coverage, gaps } = await run(input);
    assert.ok(gaps.includes("invalid_job_history"));
    assert.equal(coverage.invalidJobs, 1);
    assert.equal(coverage.invalidRows.length > 0, true);
    assert.equal(m.ackMisses.direction, "unknown");
    assert.equal(m.recent.ackMissedShare, null);
    assert.ok(m.recent.atFollowUp.unknown > 0);
    assert.equal(m.httpMisses.direction, "worse");
  }
});

test("scope mismatches disable correlation, unrelated destinations and unmatched events stay excluded", async () => {
  for (const edit of [{ account: "other" }, { destination: "other" }, { live: true }, { queue: "other" }]) {
    const input = fixture();
    Object.assign(input.consumer, edit);
    const { metrics: m, coverage, outcome, gaps } = await run(input);
    assert.equal(outcome, "inconclusive");
    assert.ok(gaps.includes("scope_mismatch"));
    assert.equal(coverage.excludedConsumerEvents, 9);
    assert.equal(m.recent.acknowledgedByFollowUp, 0);
    assert.equal(m.recent.atFollowUp.unknown, 3);
  }
  const input = fixture();
  for (const event of input.consumer.events) event.destination = "other";
  input.consumer.events.push({ ...input.consumer.events[8], destination: "checkout", delivery: "Orphan" });
  const result = await run(input);
  assert.deepEqual(result.coverage.unmatchedRows, [9]);
  assert.equal(result.metrics.recent.atFollowUp.queuedNoAck, 0);
  assert.equal(result.metrics.recent.atFollowUp.acknowledged, 0);
});

test("partial logs and empty cohorts cannot turn lack of evidence into recovery", async () => {
  const input = fixture();
  input.consumer.complete = false;
  const independent = await run(input);
  assert.equal(independent.outcome, "observed");
  assert.equal(independent.metrics.ackMisses.direction, "unknown");
  assert.equal(independent.metrics.recent.atFollowUp.unknown, 2);
  input.consumer.complete = true;
  input.consumer.completeThrough = 339;
  const short = await run(input);
  assert.ok(short.gaps.includes("short_consumer_window"));
  assert.equal(short.metrics.recent.unknownConsumer, 1);
  assert.equal(short.metrics.ackMisses.direction, "unknown");
  input.delivery.options.complete = false;
  const partial = await run(input);
  assert.equal(partial.outcome, "inconclusive");
  assert.equal(partial.metrics.recent.deadlineMisses, null);
  assert.equal(partial.metrics.recent.missedShare, null);
  assert.equal(partial.metrics.recent.unresolved, 2);
  input.delivery.options.complete = true;
  input.delivery.options.attempts = [];
  input.delivery.attemptIds = [];
  const empty = await run(input);
  assert.equal(empty.outcome, "inconclusive");
  assert.ok(empty.gaps.includes("empty_baseline") && empty.gaps.includes("empty_recent"));
  assert.equal(empty.metrics.recent.missedShare, null);
});

test("HTTP log options retain event identity for joining but do not disclose native IDs", async () => {
  const { delivery, consumer } = fixture();
  delete delivery.attemptIds;
  delete delivery.options.attempts;
  delete delivery.options.baselineStart;
  delivery.options.httpLog = [
    { destination: "checkout", event: "evt_private1", created: 100, at: 110, status: 204, livemode: false },
    { destination: "checkout", event: "evt_private2", created: 200, at: 205, status: 500, livemode: false },
    { destination: "checkout", event: "evt_private2", created: 200, at: 210, status: 200, livemode: false },
  ];
  consumer.events = consumer.events.slice(6, 8).map(e => ({ ...e, delivery: "evt_private2" }));
  const report = await run({ delivery, consumer });
  assert.equal(report.outcome, "not_observed");
  assert.equal(report.metrics.httpMisses.direction, "unchanged");
  assert.equal(report.metrics.recent.retryRecoveries, 1);
  assert.equal(report.metrics.recent.acknowledgedByDeadline, 1);
  assert.doesNotMatch(JSON.stringify(report), /evt_private/);
  delivery.options.httpLog[1].livemode = true;
  await assert.rejects(run({ delivery, consumer }), /stripe_inconsistent_evidence/);
});

test("inconsistent evidence, unsupported fields and oversized sources fail closed", async () => {
  for (const corrupt of [
    i => i.delivery.attemptIds.pop(),
    i => i.delivery.attemptIds[1] = "A1",
    i => i.delivery.options.attempts[1].delivery = "Unknown",
    i => i.delivery.account = i.consumer.account = "missing",
    i => i.consumer.events[0].job = "none",
    i => i.consumer.events[0].job = "Missing",
    i => i.delivery.options.attempts[1].started++,
    i => i.delivery.options.completeThrough--,
    i => i.delivery.options.followUp = 10,
    i => i.consumer.events[0].at = 99,
    i => i.consumer.events[0].payload = "secret",
    i => i.consumer.events = Array(4001).fill(i.consumer.events[0]),
    i => i.delivery.options.attempts = Array(1001).fill(i.delivery.options.attempts[0]),
  ]) {
    const input = fixture();
    corrupt(input);
    await assert.rejects(run(input));
  }
});

test("bounded output covers every admitted delivery beyond the collector sample", async () => {
  const input = fixture();
  delete input.delivery.attemptIds;
  input.delivery.options.attempts = Array.from({ length: 1000 }, (_, i) => {
    const started = i < 500 ? 100 : 200;
    return { destination: "checkout", delivery: "D" + i, started, at: started + 1, success: i !== 999 };
  });
  input.consumer.events = input.delivery.options.attempts.flatMap(({ destination, delivery, started }, i) =>
    ["a", "b"].flatMap(prefix => ["queued", "ack"].map(stage => ({
      destination, delivery, job: prefix + i, stage, at: started + 2,
    }))));
  const result = await run(input);
  assert.equal(result.metrics.recent.deadlineMisses, 1);
  assert.equal(result.metrics.recent.multipleJobs, 500);
  assert.equal(result.metrics.recent.acknowledgedByDeadline, 500);
  assert.equal(result.metrics.recent.examples[0].attemptRow, 999);
  assert.equal(result.metrics.recent.examples[0].ack.row, 3997);
  assert.equal(result.metrics.recent.omitted, 499);
});
