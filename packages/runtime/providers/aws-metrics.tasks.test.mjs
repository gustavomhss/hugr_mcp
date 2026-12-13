import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./aws-metrics.mjs";
import { tasks } from "./aws-metrics.tasks.mjs";
import { collectBatch } from "./session.mjs";

const alarm = "aws-cloudwatch/alarm_triage";
const logs = "aws-cloudwatch/log_error_investigation";
const health = "aws-ec2/instance_health_triage";
const lambda = "aws-lambda/concurrency_capacity_planner";
const connection = { accountId: "123456789012", region: "us-east-1" };
const signal = new AbortController().signal;

async function run(id, { options = tasks[id].options, calls = [], adjust, now = tasks[id].now } = {}) {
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
      const result = await tasks[id].mock(call);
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
