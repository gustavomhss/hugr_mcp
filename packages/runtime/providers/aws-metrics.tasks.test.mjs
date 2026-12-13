import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./aws-metrics.mjs";
import { tasks } from "./aws-metrics.tasks.mjs";
import { collectBatch, replayBatch } from "./session.mjs";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { tasks as fixed } from "./tasks/aws-metrics.examples.mjs";

const alarm = "aws-cloudwatch/alarm_triage";
const logs = "aws-cloudwatch/log_error_investigation";
const health = "aws-ec2/instance_health_triage";
const lambda = "aws-lambda/concurrency_capacity_planner";
const connection = { accountId: "123456789012", region: "us-east-1" };
const signal = new AbortController().signal;

async function run(id, { options = tasks[id].options, calls = [], adjust, mock = tasks[id].mock, now = tasks[id].now } = {}) {
  const { registry } = await collectBatch({ version: 1, bindScope: true, sources: [{ id, connection, options }] }, {
    clock: () => now * 1000,
    env: { AWS_ACCESS_KEY_ID: "synthetic", AWS_SECRET_ACCESS_KEY: "synthetic" },
    async run(command, args) {
      const [service, operation] = args;
      if (service === "sts") return { stdout: JSON.stringify({
        Account: connection.accountId, UserId: "AIDAEXAMPLE1234567890", Arn: "arn:aws:iam::123456789012:user/example",
      }) };
      const call = { service, operation, input: JSON.parse(args.at(-1)) };
      calls.push(call);
      const result = await mock(call);
      adjust?.(result);
      return { stdout: JSON.stringify(result) };
    },
  });
  return [...registry.values()][0];
}

test("latest alarm checks returned identity before deriving any history or metric request", async () => {
  for (const field of ["us-east-1", "123456789012", "DemoCPU"]) {
    const calls = [];
    await assert.rejects(run(alarm, { calls, adjust(r) {
      const rule = r.MetricAlarms[0];
      rule.AlarmArn = rule.AlarmArn.replace(field, "other");
    } }), { code: "invalid_observation" });
    assert.equal(calls.length, 1);
  }
  const tool = await run(alarm, { adjust(r) { r.Datapoints?.pop(); } });
  const { findings } = (await tool.invoke({}, signal)).structuredContent;
  assert.equal(findings.answer.reason, "points_partial");
  assert.equal(findings.answer.agreement, "unknown");
});

test("logs use only the chosen symmetric window and do not classify malformed codes", async () => {
  const { options, now } = tasks[logs];
  for (const change of [{ start: 0 }, { end: 123 }, { secondsPerWindow: 0 },
    { changeAt: 59 }, { secondsPerWindow: 43201 }])
    assert.equal(collectors[logs].config.safeParse({ ...options, ...change }).success, false);
  const calls = [];
  await assert.rejects(run(logs, { calls, options: { ...options, changeAt: now - 59 } }),
    { code: "invalid_observation" });
  assert.equal(calls.length, 0);
  const tool = await run(logs, { calls, adjust(r) {
    if (r.events.length) r.events[0].message = '{"level":"ERROR","code":"invalid value","operation":"save"}';
  } });
  assert.equal(calls[0].input.startTime, 1699999500000);
  assert.equal(calls[0].input.endTime, 1699999619999);
  const result = await tool.invoke({}, signal);
  assert.equal(result.structuredContent.findings.answer.groups[0].recurrence, "unknown");
  assert.doesNotMatch(JSON.stringify(result), /invalid value|save|E7|\/demo\/shop/);
  assert.equal((await tool.invoke({ changeAt: now }, signal)).isError, true);
});

test("EC2 freezes the last closed grid and leaves a late sample missing", async () => {
  for (const now of [1699999620, 1699999679]) {
    const calls = [];
    const tool = await run(health, { now, calls, adjust(r) { r.Datapoints?.pop(); } });
    assert.equal(calls.length, 3);
    for (const { input } of calls.slice(1)) {
      assert.equal(Date.parse(input.StartTime), 1699999500000);
      assert.equal(Date.parse(input.EndTime), 1699999620000);
    }
    const { findings } = (await tool.invoke({}, signal)).structuredContent;
    assert.deepEqual(findings.query, tasks[health].query);
    assert.equal(findings.answer.status, "partial");
    assert.equal(findings.answer.lines[0].latest, "missing");
    assert.deepEqual(findings.answer.lines[0].recoveries, []);
    assert.equal((await tool.invoke({ start: 1699999560 }, signal)).isError, true);
  }
});

test("absent Lambda target skips all peer reservations and never projects headroom", async () => {
  const calls = [];
  const tool = await run(lambda, { calls, options: { scopeAlias: "west", regionalTarget: { name: "gone" } } });
  assert.deepEqual(calls.map(c => c.operation), ["get-account-settings", "list-functions", "list-functions"]);
  const proposal = { proposed: 70, floor: 100 };
  const { findings } = (await tool.invoke(proposal, signal)).structuredContent;
  assert.equal(findings.query.functionAlias, "target");
  assert.equal(findings.answer.reason, "function_missing");
  assert.equal(findings.answer.projectedUnreserved, null);
  assert.equal((await tool.invoke({ ...proposal, functionAlias: "_peer0" }, signal)).isError, true);
});

test("alarm uses the unique historical revision in force and rejects ambiguity", async () => {
  const base = tasks[alarm].options;
  const revision = {
    revision: "previous", effectiveFrom: 1699998600, effectiveUntil: 1699999700,
    Namespace: "AWS/EC2", MetricName: "CPUUtilization", Statistic: "Average",
    Dimensions: [{ Name: "InstanceId", Value: "i-12345678" }], Unit: "Percent",
    Period: 60, EvaluationPeriods: 2, DatapointsToAlarm: 2, Threshold: 75,
    ComparisonOperator: "GreaterThanThreshold", TreatMissingData: "missing",
  };
  const evaluate = async (revisions, extra = {}, pointUnit = "Percent") => {
    const revisionHistory = { ...connection, alarmName: base.alarmName, alarmAlias: base.alarmAlias,
      currentUpdatedAt: revision.effectiveUntil, createdAt: revision.effectiveFrom, complete: true,
      revisions, ...extra };
    const tool = await run(alarm, { options: { ...base, revisionHistory }, adjust(r) {
      if (pointUnit !== "Percent") for (const point of r.Datapoints ?? []) point.Unit = pointUnit;
      if (r.MetricAlarms) Object.assign(r.MetricAlarms[0], {
        AlarmConfigurationUpdatedTimestamp: new Date(revision.effectiveUntil * 1000).toISOString(),
        Threshold: 90,
      });
    } });
    return (await tool.invoke({}, signal)).structuredContent.findings.answer;
  };
  const result = await evaluate([revision]);
  assert.equal(result.agreement, "consistent");
  assert.equal(result.observedBreaches, 2);
  assert.equal(result.revision, "previous");
  const rate = { ...revision, Unit: "Bytes/Second" };
  assert.equal((await evaluate([rate], {}, "Bytes/Second")).agreement, "consistent");
  await assert.rejects(evaluate([rate], {}, "Bytes"));
  for (const [revisions, reason] of [[[], "configuration_missing"], [[revision, revision], "configuration_conflict"],
    [[revision, { ...revision, revision: "other" }], "configuration_conflict"]]) {
    const answer = await evaluate(revisions);
    assert.equal(answer.reason, reason);
    assert.equal(answer.agreement, "unknown");
  }
  assert.equal((await evaluate([revision], { complete: false })).reason, "configuration_partial");
  await assert.rejects(evaluate([revision], { alarmAlias: "other" }));
  await assert.rejects(evaluate([{ ...revision, MetricName: "Other" }]));
});

test("operation rates reconcile independent window traffic without leaking aliases", async () => {
  const { changeAt, secondsPerWindow, service } = tasks[logs].options;
  const evaluate = async (after, complete = true, change = {}) => {
    const traffic = { ...connection, service, start: changeAt - secondsPerWindow, changeAt,
      end: changeAt + secondsPerWindow, rows: [{ operation: "SAVE", before: 100, after, complete }], ...change };
    const tool = await run(logs, { options: { ...tasks[logs].options, traffic }, mock: () => ({
      events: Array.from({ length: 22 }, (_, i) => ({
        eventId: "event" + i, timestamp: (changeAt + i - 2) * 1000,
        message: JSON.stringify({ level: "ERROR", operation: "save", code: "retry" }),
      })),
    }) });
    const result = await tool.invoke({}, signal);
    assert.doesNotMatch(JSON.stringify(result), /save|retry/i);
    return result.structuredContent.findings.answer;
  };
  const stable = await evaluate(1000);
  assert.deepEqual(stable.rates, [{ operation: "op1", before: 2, after: 20, beforeVolume: 100, afterVolume: 1000,
    beforePercent: 2, afterPercent: 2, deltaPoints: 0, status: "complete" }]);
  const [increase] = (await evaluate(200)).rates;
  assert.equal(increase.afterPercent, 10);
  assert.equal(increase.deltaPoints, 8);
  for (const args of [[0], [null], [200, false], [200, true, { rows: [] }], [19]]) {
    const partial = await evaluate(...args);
    assert.deepEqual(partial.groups, stable.groups);
    assert.equal(partial.rates[0].deltaPoints, null);
  }
  await assert.rejects(evaluate(200, true, { end: changeAt + 61 }));
  await assert.rejects(evaluate(200, true, { accountId: "000000000000" }));
});

test("historical membership restricts metric reads and separates departures from recoveries", async () => {
  const start = 1699999440, end = start + 180;
  const inventory = { ...connection, group: "api", start, end, selectedAt: end + 1, complete: true, members: [
    { name: "i-12345678", alias: "A", intervals: [{ start, end: start + 120 }] },
    { name: "i-abcdef12", alias: "B", intervals: [{ start: start + 120, end }] },
  ] };
  const options = { scopeAlias: "west", group: "api", start: "latest", periods: 3, checks: ["system"], inventory };
  const calls = [];
  const mock = ({ input }) => {
    const a = input.Dimensions[0].Value === inventory.members[0].name;
    const first = a ? start : start + 120;
    assert.equal(Date.parse(input.StartTime), 1000 * first);
    assert.equal(Date.parse(input.EndTime), 1000 * (a ? start + 120 : end));
    return { Label: "StatusCheckFailed_System", Datapoints: (a ? [0, 1] : [0]).map((Maximum, i) => ({
      Timestamp: new Date((first + i * 60) * 1000).toISOString(), Maximum, Unit: "Count",
    })) };
  };
  const tool = await run(health, { options, calls, mock });
  const { answer } = (await tool.invoke({}, signal)).structuredContent.findings;
  assert.equal(answer.status, "complete");
  assert.equal(answer.selectedAt, inventory.selectedAt);
  assert.deepEqual(answer.lines.map(l => l.timeline), [["ok", "failed", "outside_group"],
    ["outside_group", "outside_group", "ok"]]);
  assert.equal(answer.lines[0].lastFailure, start + 60);
  assert.deepEqual(answer.lines[0].recoveries, []);
  for (const change of [{ region: "us-west-2" }, { complete: false }, { end: end - 60 }])
    await assert.rejects(run(health, { options: { ...options, inventory: { ...inventory, ...change } }, calls, mock }));
  assert.equal(calls.length, 2);
});

test("regional reservation batches reconcile 27 functions and withhold changed or missing batches", async () => {
  const now = tasks[lambda].now;
  const rows = Array.from({ length: 27 }, (_, i) => ({
    name: i ? "peer" + i : "demo-orders", reserved: i === 0 ? 40 : i === 26 ? 340 : "unconfigured",
  }));
  const batches = [rows.slice(0, 26), rows.slice(26)].map(rows => ({ capturedAt: now, rows }));
  const evaluate = async (parts, change = () => {}) => {
    const reservationBatches = { ...connection, capturedAt: now, quota: 500, unreserved: 120,
      functionCount: 27, batches: parts };
    const calls = [];
    const tool = await run(lambda, { options: { ...tasks[lambda].options, reservationBatches }, calls,
      mock(call) {
        if (call.operation === "get-function-concurrency") {
          assert.equal(call.input.FunctionName, "demo-orders");
          const result = { ReservedConcurrentExecutions: 40 };
          change(result);
          return result;
        }
        const result = call.operation === "get-account-settings" ? {
          AccountLimit: { ConcurrentExecutions: 500, UnreservedConcurrentExecutions: 120 },
          AccountUsage: { FunctionCount: 27 },
        } : { Functions: rows.map(({ name }) => ({ FunctionName: name,
          FunctionArn: "arn:aws:lambda:us-east-1:123456789012:function:" + name })) };
        if (calls.length > 2) change(result);
        return result;
      } });
    assert.deepEqual(calls.map(c => c.operation), ["get-account-settings", "list-functions",
      "get-function-concurrency", "list-functions", "get-account-settings"]);
    return (await tool.invoke({ proposed: 70, floor: 100 }, signal)).structuredContent.findings.answer;
  };
  const result = await evaluate(batches);
  assert.equal(result.totalReserved, 380);
  assert.equal(result.projectedUnreserved, 90);
  assert.equal(result.margin, -10);
  assert.equal(result.decision, "below_floor");
  for (const parts of [batches.slice(0, 1), [...batches, batches[1]], [{ ...batches[0], capturedAt: now - 1 }, batches[1]]])
    assert.equal((await evaluate(parts)).decision, "unknown");
  assert.equal((await evaluate(batches, r => { if (r.AccountLimit) r.AccountLimit.ConcurrentExecutions++; })).decision, "unknown");
  assert.equal((await evaluate(batches, r => r.Functions?.pop())).decision, "unknown");
  assert.equal((await evaluate(batches, r => {
    if (r.ReservedConcurrentExecutions) r.ReservedConcurrentExecutions--;
  })).decision, "unknown");
});

test("encrypted replay binds both traffic and latency thresholds to the captured AWS answers", async t => {
  const root = await mkdtemp(join(tmpdir(), "metrics-replay-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const latency = "aws-cloudwatch/get_metric_statistics";
  const config = {
    version: 1, bindScope: true, history: { directory: join(root, "private"), snapshotTtlSeconds: 60 },
    sources: [
      { id: latency, connection, options: { ...fixed[latency].options, limitMs: 50 } },
      { id: logs, connection, options: { ...tasks[logs].options, traffic: {
        ...connection, service: "shop", start: 1699999500, changeAt: 1699999560, end: 1699999620,
        rows: [{ operation: "save", before: 100, after: 200, complete: true }],
      } } },
    ],
  };
  const clock = () => tasks[logs].now * 1000;
  const env = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") };
  const live = await collectBatch(config, { clock,
    env: { ...env, AWS_ACCESS_KEY_ID: "synthetic", AWS_SECRET_ACCESS_KEY: "synthetic" },
    async run(command, args) {
      const [service, operation] = args;
      const task = service === "logs" ? tasks[logs] : fixed[latency];
      const data = service === "sts" ? { Account: connection.accountId }
        : await task.mock({ service, operation, input: JSON.parse(args.at(-1)) });
      return { stdout: JSON.stringify(data) };
    },
  });
  const saved = await replayBatch(config, { clock, env });
  for (const [name, tool] of live.registry) {
    const original = await tool.invoke({}, signal);
    assert.ok(original.structuredContent?.findings.answer);
    assert.deepEqual(await saved.registry.get(name).invoke({}, signal), original);
  }
  config.sources[0].options.limitMs++;
  await assert.rejects(replayBatch(config, { clock, env }), { code: "snapshot_mismatch" });
});

test("explicit Lambda inventory validates every returned ARN before reading reservations", async () => {
  const options = { scopeAlias: "west", functions: [
    { name: "demo-orders", alias: "orders" }, { name: "demo-ship", alias: "ship" },
  ] };
  const tool = await run(lambda, { options });
  const result = await tool.invoke({ functionAlias: "orders", proposed: 70, floor: 100 }, signal);
  assert.equal(result.structuredContent.findings.answer.reason, "reconciled");
  assert.equal(result.structuredContent.findings.answer.margin, -10);
  for (const corrupt of [
    arn => arn.replace(connection.accountId, "999999999999"),
    arn => arn.replace(connection.region, "us-west-2"),
    arn => arn.replace("demo-ship", "demo-orders"),
    () => null,
  ]) {
    const calls = [];
    await assert.rejects(run(lambda, { options, calls, adjust(r) {
      if (r.Functions && !r.NextMarker) {
        const row = r.Functions[0];
        row.FunctionArn = corrupt(row.FunctionArn);
      }
    } }), { code: "invalid_observation" });
    assert.deepEqual(calls.map(c => c.operation), ["get-account-settings", "list-functions", "list-functions"]);
  }
});
