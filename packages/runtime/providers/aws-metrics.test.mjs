import test from "node:test";
import assert from "node:assert/strict";
import * as alarm from "@hugr/aws-cloudwatch/decision/alarm_triage";
import * as logs from "@hugr/aws-cloudwatch/decision/log_error_investigation";
import * as health from "@hugr/aws-ec2/decision/instance_health_triage";
import * as lambda from "@hugr/aws-lambda/decision/concurrency_capacity_planner";
import { collectors } from "./aws-metrics.mjs";
import { examples } from "./aws-metrics.examples.mjs";

const targets = new Map([
  [alarm, "aws-cloudwatch/alarm_triage"], [logs, "aws-cloudwatch/log_error_investigation"],
  [health, "aws-ec2/instance_health_triage"], [lambda, "aws-lambda/concurrency_capacity_planner"],
]);

async function collect(tool, modify = () => {}) {
  const id = targets.get(tool), adapter = collectors[id];
  const { options, now, mock, query } = examples[id];
  const calls = [];
  const data = await adapter.collect(adapter.config.parse(options), {
    now, async aws(service, operation, input) {
      const call = { service, operation, input };
      calls.push(call);
      const result = await mock(call);
      modify(result, call);
      return result;
    },
  });
  const answer = tool.answer.parse(tool.analyze(tool.input.parse(query), tool.source.parse(data)));
  return { answer, data, calls };
}

test("alarm aligns unordered metric starts to exclusive period ends", async () => {
  const { answer, calls, data } = await collect(alarm);
  assert.equal(answer.agreement, "consistent");
  assert.equal(answer.observedBreaches, 2);
  assert.equal(data.points.at(-1).end, data.history[0].evaluationEnd);
  assert.equal(calls[2].input.EndTime, new Date(data.history[0].evaluationEnd * 1000).toISOString());
  assert.deepEqual(calls[2].input.Dimensions, [{ Name: "InstanceId", Value: "i-12345678" }]);
});

test("alarm rejects mismatches, never backdates a newer rule or imputes gaps", async () => {
  await assert.rejects(collect(alarm, r => { if (r.AlarmHistoryItems) r.AlarmHistoryItems[0].AlarmName = "other"; }));
  const newer = await collect(alarm, r => {
    if (r.MetricAlarms) r.MetricAlarms[0].AlarmConfigurationUpdatedTimestamp = "2023-11-14T22:12:00Z";
  });
  assert.equal(newer.answer.reason, "configuration_partial");
  assert.equal(newer.calls.length, 2);
  const gap = await collect(alarm, r => r.Datapoints?.pop());
  assert.equal(gap.answer.reason, "points_partial");
  assert.equal(gap.answer.unresolved, 1);
});

test("logs traverse empty pages without publishing identifiers or free text", async () => {
  const { calls, data, answer } = await collect(logs);
  assert.equal(calls[1].input.nextToken, "more");
  assert.equal(calls[1].input.endTime, data.end * 1000 - 1);
  assert.equal(calls[1].input.unmask, false);
  assert.equal(answer.groups[0].recurrence, "new");
  assert.doesNotMatch(JSON.stringify(data), /internal|private/);
  const unknown = await collect(logs, r => {
    if (r.events.length) r.events[0].message = '{"level":"ERROR","code":"private","operation":"save"}';
  });
  assert.equal(unknown.answer.status, "partial");
  assert.equal(unknown.answer.groups[0].recurrence, "unknown");
  assert.doesNotMatch(JSON.stringify(unknown.data), /private/);
});

test("logs reject stuck pagination, duplicate IDs, overflows and malformed events", async () => {
  await assert.rejects(collect(logs, r => { r.nextToken = "more"; }));
  await assert.rejects(collect(logs, r => { if (r.events.length) r.events.push(r.events[0]); }));
  await assert.rejects(collect(logs, r => { r.events = Array(41).fill({}); }));
  await assert.rejects(collect(logs, r => { if (r.events.length) r.events[0].timestamp = 0; }));
});

test("EC2 uses instance-scoped minute checks, absence stays missing", async () => {
  const { calls, answer } = await collect(health);
  assert.equal(calls[0].input.Namespace, "AWS/EC2");
  assert.equal(calls[0].input.MetricName, "StatusCheckFailed_System");
  assert.deepEqual(calls[0].input.Dimensions, [{ Name: "InstanceId", Value: "i-12345678" }]);
  assert.deepEqual(answer.lines[0].timeline, ["failed", "ok"]);
  const gap = await collect(health, r => { r.Datapoints = []; });
  assert.equal(gap.answer.status, "partial");
  assert.equal(gap.answer.lines[0].latest, "missing");
  await assert.rejects(collect(health, r => { r.Datapoints[0].Maximum = 2; }));
  await assert.rejects(collect(health, r => { r.Datapoints.push(r.Datapoints[0]); }));
  await assert.rejects(collect(health, r => { r.Label = "wrong"; }));
});

test("Lambda paginates inventory and reconciles regional totals", async () => {
  const { answer, calls } = await collect(lambda);
  assert.equal(calls[2].input.Marker, "more");
  assert.equal(answer.decision, "below_floor");
  assert.equal(answer.margin, -10);
  const extra = await collect(lambda, r => { if (r.AccountUsage) r.AccountUsage.FunctionCount++; });
  assert.equal(extra.answer.reason, "inventory_incomplete");
  const absent = await collect(lambda, r => { delete r.ReservedConcurrentExecutions; });
  assert.equal(absent.answer.current, "unconfigured");
  assert.equal(absent.answer.reason, "balance_mismatch");
  await assert.rejects(collect(lambda, r => { if (r.Functions) r.NextMarker = "more"; }));
});

test("strict host configuration and provider failures fail closed", async () => {
  for (const [tool, id] of targets) {
    assert.equal(collectors[id].config.safeParse({ ...examples[id].options, url: "x" }).success, false);
    for (const fault of ["timeout", "rate_limited", "access_denied"]) {
      await assert.rejects(collect(tool, () => { throw new Error(fault); }), { message: fault });
    }
  }
});

test("alarm preserves AWS rate units through collection and aliases validated points", async () => {
  const rate = (unit, returned = unit) => collect(alarm, r => {
    if (r.MetricAlarms) Object.assign(r.MetricAlarms[0], {
      Namespace: "Demo/Throughput", MetricName: "Transfer", Unit: unit,
    });
    if (r.Datapoints) {
      r.Label = "Transfer";
      for (const point of r.Datapoints) point.Unit = returned;
    }
  });
  for (const unit of ["Bytes/Second", "Gigabits/Second", "Count/Second"]) {
    const { answer, data, calls } = await rate(unit);
    assert.equal(calls.at(-1).input.Unit, unit);
    const alias = unit.split("/")[0] + "PerSecond";
    assert.equal(data.configurations[0].unit, alias);
    assert.deepEqual(data.points.map(p => [p.unit, p.value]), [[alias, 80], [alias, 82]]);
    assert.equal(answer.reportedState, "ALARM");
    assert.equal(answer.observedBreaches, 2);
    assert.equal(answer.agreement, "consistent");
  }
  await assert.rejects(rate("Bytes/Second", "Bits/Second"));
  await assert.rejects(rate("Bytes/Second", "BytesPerSecond"));
  await assert.rejects(rate("BytesPerSecond"));
  await assert.rejects(rate("Bytes/Minute"));
});
