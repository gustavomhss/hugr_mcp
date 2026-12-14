import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { z } from "zod";
import { analysis } from "./composition/rollout-exposure.mjs";
import { intersectIntervals, accumulateBounds } from "./composition/operators.mjs";
import { collectors } from "./tasks/aws-metrics.mjs";
import { tasks } from "./tasks/aws-metrics.examples.mjs";

const example = JSON.parse(readFileSync(new URL("../examples/rollout-exposure.json", import.meta.url)));
const sources = () => structuredClone({ rollout: example.sources.traffic, latency: example.sources.timings });
const inputs = z.strictObject(analysis.inputs);
async function run(data) {
  const result = await analysis.evaluate(inputs.parse(data));
  assert.deepEqual(analysis.output.parse(result), result);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 14000);
  return result;
}

test("same 60-second gap, same sample-weighted mean, different requests exposed", async () => {
  const data = sources();
  const gap = await run(data);
  assert.equal(gap.outcome, "observed");
  assert.deepEqual(gap.metrics.missingB, { lower: 20, upper: 20 });
  assert.deepEqual(gap.metrics.missingExcessB, { lower: "10.0000", upper: "10.0000" });
  assert.equal(gap.metrics.missingSeconds, 60);
  assert.deepEqual(gap.evidence[1].missing, [0]);
  assert.deepEqual(gap.evidence[1].used, []);
  assert.ok(!/checkout|123456789012|blue|green|us-east-1/i.test(JSON.stringify(gap)));

  for (const [role, id] of [["rollout", "aws-cloudwatch/get_metric_data"], ["latency", "aws-cloudwatch/get_metric_statistics"]]) {
    const { options, now, mock } = tasks[id];
    const entry = collectors[id];
    const answer = await entry.collect(entry.config.parse(options), {
      now, ...data[role].scope, aws: (service, operation, input) => mock({ service, operation, input }),
    });
    if (role === "rollout") assert.deepEqual(answer, data.rollout.answer);
    else {
      assert.equal(answer.missingSeconds, data.latency.answer.missingSeconds);
      assert.equal(answer.weightedMs, data.latency.answer.weightedMs);
    }
    data[role].answer = answer;
  }
  const covered = await run(data);
  assert.equal(covered.outcome, "not_observed");
  assert.deepEqual(covered.metrics.missingB, { lower: 0, upper: 0 });
  assert.deepEqual(covered.metrics.sampledB, { lower: 20, upper: 20 });
  assert.equal(covered.metrics.sampledSeconds, 60);
  assert.deepEqual(covered.evidence[1].used, [0]);
  assert.deepEqual(covered.evidence[2].missing, [0]);
});

test("rejects wrong diagnostics, contradictory counts, overlapping or missing bins and ambiguous identities", () => {
  for (const alter of [
    d => d.rollout.diagnostic = d.latency.diagnostic,
    d => d.rollout.scope.a = d.rollout.scope.b,
    d => d.rollout.scope.versionDimension = "Stage",
    d => d.latency.scope.population = "unknown",
    d => d.rollout.answer.periods[1].b++,
    d => d.rollout.answer.periods[1].status = "within",
    d => d.rollout.answer.periods[1].at -= 60,
    d => d.rollout.answer.periods.pop(),
    d => d.latency.answer.missing[0] += 60,
    d => d.latency.answer.missing.pop(),
    d => d.latency.answer.used[1].row = 1,
    d => d.latency.answer.used[0].samples = 0,
    d => d.latency.answer.missingSeconds++,
    d => d.latency.answer.samples++,
    d => d.latency.answer.weightedMs++,
    d => d.latency.scope.periods = 49,
    d => d.latency.scope.extra = "not allowed",
  ]) {
    const data = sources();
    alter(data);
    assert.equal(inputs.safeParse(data).success, false, String(alter));
  }
});

test("no join across identities, dimensions, namespaces, metrics or populations", async () => {
  for (const alter of [
    s => s.accountId = "987654321012", s => s.region = "us-west-2", s => s.population = "shipping",
    s => s.metric.Namespace = "Other", s => s.metric.MetricName = "Requests",
    s => s.metric.Dimensions[0].Value = "production", s => s.metric.Dimensions = [],
  ]) {
    const data = sources();
    alter(data.latency.scope);
    const result = await run(data);
    assert.equal(result.outcome, "inconclusive");
    assert.deepEqual(result.evidence, []);
    assert.equal(result.metrics, null);
  }
  const data = sources();
  const dimension = { Name: "Path", Value: "p1" };
  data.rollout.scope.metric.Dimensions.push(dimension);
  data.latency.scope.metric.Dimensions.unshift(dimension);
  assert.equal((await run(data)).outcome, "observed");
});

// Real diagnostic rows on two independently chosen grids. Zero samples
// generate rejected latency rows, null counts simulate absent provider points.
async function fixture({ a = [80], b = [20], period = 60, latencyPeriod = 60, offset = 0,
  samples = [], total, target = 10, tolerance = 5 } = {}) {
  const data = sources();
  const start = 1699999200;
  const time = i => new Date((start + i * period) * 1000).toISOString();
  const io = { now: start + 4 * 86400, accountId: "123456789012", region: "us-east-1",
    aws: async () => ({ MetricDataResults: Object.entries({ a, b, ...(total && { total }) }).map(([Id, values]) => ({
      Id, StatusCode: "Complete", Values: values.filter(v => v !== null),
      Timestamps: values.flatMap((v, i) => v === null ? [] : [time(i)]),
    })) }),
  };
  const t = data.rollout, l = data.latency;
  Object.assign(t.scope, { start, period, periods: a.length });
  Object.assign(l.scope, { start: start + offset, period: latencyPeriod, periods: samples.length || a.length });
  const traffic = collectors["aws-cloudwatch/get_metric_data"];
  const timing = collectors["aws-cloudwatch/get_metric_statistics"];
  const { a: blue, b: green, versionDimension } = t.scope;
  t.answer = await traffic.collect(traffic.config.parse({
    metric: t.scope.metric, start, period, periods: a.length, a: blue, b: green, versionDimension,
    tolerancePoints: tolerance, schedule: [{ at: start, targetB: target }], ...(total && { reconcileTotal: true }),
  }), io);
  l.answer = await timing.collect(timing.config.parse({
    metric: l.scope.metric, start: l.scope.start, period: latencyPeriod, periods: l.scope.periods, source: "export",
    rows: samples.flatMap((n, i) => n === null ? [] : [{
      metric: l.scope.metric, accountId: io.accountId, region: io.region, period: latencyPeriod,
      at: l.scope.start + i * latencyPeriod, unit: "Milliseconds", samples: n, average: 12,
    }]),
  }), io);
  return run(data);
}

test("partial intersections bound volume once per period and never prorate", async () => {
  const mixed = await fixture({ period: 240, samples: [null, 1, 0, 1] });
  assert.equal(mixed.outcome, "inconclusive");
  assert.deepEqual(mixed.metrics.missingB, { lower: 0, upper: 20 });
  assert.deepEqual(mixed.metrics.sampledB, { lower: 0, upper: 20 });
  assert.equal(mixed.metrics.rejectedLatencyRows, 1);
  assert.equal(mixed.metrics.missingSeconds, 120);
  assert.equal(mixed.metrics.sampledSeconds, 120);
  assert.deepEqual(mixed.metrics.missingExcessB, { lower: "0.0000", upper: "10.0000" });
  const all = await fixture({ period: 240, samples: [null, null, null, null] });
  assert.deepEqual(all.metrics.missingB, { lower: 20, upper: 20 });
  assert.equal(all.metrics.missingSeconds, 240);
  const wide = await fixture({ a: [80, 70], b: [20, 30], latencyPeriod: 120, samples: [null] });
  assert.deepEqual(wide.metrics.missingB, { lower: 50, upper: 50 });
  assert.equal(wide.metrics.missingSeconds, 120);
});

test("touching endpoints and time beyond the latency window are not missing readings", async () => {
  const result = await fixture({ offset: 60 });
  assert.equal(result.outcome, "inconclusive");
  assert.equal(result.metrics.unmatchedLatencyPeriods, 1);
  assert.equal(result.metrics.outsideSeconds, 60);
  assert.equal(result.metrics.missingSeconds, 0);
  assert.equal(result.metrics.possibleMissingBUpper, 20);
  assert.deepEqual(result.metrics.outsideWindowB, { lower: 20, upper: 20 });
  const mixed = await fixture({ period: 120, offset: 60 });
  assert.deepEqual(mixed.metrics.missingB, { lower: 0, upper: 20 });
  assert.equal(mixed.metrics.outsideSeconds, 60);
});

test("partial pairs and failed independent reconciliation preserve uncertainty and known lower bounds", async () => {
  const noB = await fixture({ b: [null] });
  assert.equal(noB.outcome, "inconclusive");
  assert.equal(noB.metrics.possibleMissingBUpper, null);
  const noA = await fixture({ a: [null] });
  assert.equal(noA.outcome, "inconclusive");
  assert.equal(noA.metrics.possibleMissingBUpper, 20);
  const conflicting = await fixture({ total: [105] });
  assert.equal(conflicting.outcome, "inconclusive");
  assert.equal(conflicting.evidence[0].status, "unreconciled");
  const mixed = await fixture({ a: [80, 10], b: [20, null], total: [100, null] });
  assert.equal(mixed.outcome, "observed");
  assert.equal(mixed.metrics.missingB.lower, 20);
  assert.equal(mixed.metrics.possibleMissingBUpper, null);
  assert.equal(mixed.metrics.unresolvedPeriods, 1);
});

test("below-target deviations retain B volume and do not cancel excess, exact tolerance is within", async () => {
  const mixed = await fixture({ a: [80, 99, 85, 0], b: [20, 1, 15, 0] });
  assert.deepEqual(mixed.evidence.map(r => r.status), ["above", "below", "within", "no_traffic"]);
  assert.equal(mixed.metrics.excessB, "10.0000");
  assert.equal(mixed.metrics.shortfallB, "9.0000");
  assert.deepEqual(mixed.metrics.missingB, { lower: 21, upper: 21 });
  assert.equal((await fixture({ b: [0] })).outcome, "not_observed");
  const large = await fixture({ a: [1], b: [1e12], target: 12.34 });
  assert.equal(large.metrics.excessB, "876599999999.8766");
});

test("all 48 period references fit the byte budget with full precision volumes", async () => {
  const result = await fixture({ a: Array(48).fill(1e12), b: Array(48).fill(1e12), period: 3600,
    latencyPeriod: 1200, samples: Array.from({ length: 48 }, (_, i) => i % 2 ? 0 : 1) });
  assert.equal(result.evidence.length, 48);
  assert.equal(result.metrics.deviationB, 48e12);
});

test("the interval primitives follow a per-second oracle across shifted, disjoint and empty inputs", () => {
  const timeline = [
    { from: 1, to: 4, kind: "missing", ref: 0 }, { from: 4, to: 6, kind: "used", ref: 0 },
    { from: 8, to: 9, kind: "missing", ref: 1 }, { from: 9, to: 13, kind: "missing", ref: 2 },
  ];
  for (let start = 0; start <= 14; start++) {
    for (let period = 1; period <= 14; period++) {
      for (const intervals of [timeline, []]) {
        const result = intersectIntervals(start, period, intervals);
        const kinds = Array.from({ length: period }, (_, i) =>
          intervals.find(t => t.from <= start + i && start + i < t.to)?.kind);
        assert.equal(result.missingSeconds, kinds.filter(k => k === "missing").length);
        assert.equal(result.sampledSeconds, kinds.filter(k => k === "used").length);
        assert.equal(result.outsideSeconds, kinds.filter(k => k === undefined).length);
        const bounds = { lower: 0, upper: 0 };
        accumulateBounds(bounds, 23, result.missingSeconds, period);
        assert.equal(bounds.lower, kinds.every(k => k === "missing") ? 23 : 0);
        assert.equal(bounds.upper, kinds.includes("missing") ? 23 : 0);
      }
    }
  }
});

test("no missing bins means no gap, an absent target still leaves a possible deviation in a gap", async () => {
  const full = await fixture({ samples: [1] });
  assert.equal(full.outcome, "not_observed");
  assert.deepEqual(full.evidence[0].missing, []);
  assert.deepEqual(full.metrics.sampledB, { lower: 20, upper: 20 });
  const data = sources();
  Object.assign(data.rollout.answer.periods[1], { targetB: null, deltaPoints: null, status: "no_target" });
  data.rollout.answer.deviations = 0;
  const result = await run(data);
  assert.equal(result.outcome, "inconclusive");
  assert.equal(result.metrics.possibleMissingBUpper, 20);
});
