import test from "node:test";
import assert from "node:assert/strict";
import * as logs from "@hugr/aws-cloudwatch/decision/log_error_investigation";
import { collectBatch } from "./session.mjs";
import { collectors } from "./aws-metrics.mjs";
import { examples } from "./aws-metrics.examples.mjs";

const alarm = "aws-cloudwatch/alarm_triage";
const ec2 = "aws-ec2/instance_health_triage";
const log = "aws-cloudwatch/log_error_investigation";
const connection = { accountId: "123456789012", region: "us-east-1" };
const signal = new AbortController().signal;

async function session(id, options, mock, calls = []) {
  const { registry } = await collectBatch({ version: 1, sources: [{ id, connection, options }] }, {
    clock: () => examples[id].now * 1000,
    env: { AWS_ACCESS_KEY_ID: "synthetic", AWS_SECRET_ACCESS_KEY: "fixture" },
    async run(command, args) {
      const [service, operation] = args;
      const input = JSON.parse(args.at(-1));
      calls.push({ command, service, operation, input });
      const result = operation === "get-caller-identity" ? {
        Account: connection.accountId, UserId: "AIDAEXAMPLE1234567890", Arn: "arn:aws:iam::123456789012:user/example",
      }
        : await mock({ operation, service, input });
      return { stdout: JSON.stringify(result) };
    },
  });
  return [...registry.values()][0];
}

const fromHistory = { ...examples[alarm].options, evaluationEnd: "from_history" };
const latest = { ...fromHistory, transitionAt: "latest" };
const alarmResponse = adjust => async call => {
  const response = await examples[alarm].mock(call);
  if (response.MetricAlarms) Object.assign(response.MetricAlarms[0], {
    StateTransitionedTimestamp: new Date(fromHistory.transitionAt * 1000 + 200).toISOString(),
    StateValue: "ALARM",
  });
  adjust?.(response);
  return response;
};

test("latest binds the exact second to the MCP tool and preserves an unknown evaluation window", async () => {
  const tool = await session(alarm, latest, alarmResponse());
  const manual = await session(alarm, fromHistory, examples[alarm].mock);
  const { query } = examples[alarm];
  assert.equal(tool.descriptor.inputSchema.properties.transitionAt.const, query.transitionAt);
  const result = await tool.invoke(query, signal);
  assert.match(JSON.stringify(result), /evaluation_end_unknown/);
  assert.deepEqual(result, await manual.invoke(query, signal));
  assert.equal((await tool.invoke({ ...query, transitionAt: query.transitionAt + 1 }, signal)).isError, true);
});

test("latest requires corroborated transition and disallows manual end", async () => {
  assert.equal(collectors[alarm].config.safeParse({ ...examples[alarm].options, transitionAt: "latest" }).success, false);
  for (const change of [
    r => { if (r.MetricAlarms) delete r.MetricAlarms[0].StateTransitionedTimestamp; },
    r => { if (r.MetricAlarms) r.MetricAlarms[0].StateValue = "OK"; },
    r => r.AlarmHistoryItems?.pop(),
    r => r.AlarmHistoryItems?.push(r.AlarmHistoryItems[0]),
  ]) await assert.rejects(session(alarm, latest, alarmResponse(change)), { code: "invalid_observation" });
});

const { instances, ...grid } = examples[ec2].options;
const tagged = { ...grid, instanceTag: { key: "Service", value: "privateTag" } };
const reservation = id => ({ OwnerId: connection.accountId,
  Instances: [{ InstanceId: id, Tags: [{ Key: "Service", Value: "privateTag" }] }] });

test("verified EC2 tag selection paginates, sorts IDs and matches explicit queries through AWS transport", async () => {
  const calls = [];
  const second = "i-abcdef12";
  const tool = await session(ec2, tagged, call => call.service === "ec2" ?
    (call.input.NextToken ? { Reservations: [reservation(instances[0].name)] }
      : { Reservations: [reservation(second)], NextToken: "page2" }) : examples[ec2].mock(call), calls);
  const filter = { Filters: [{ Name: "tag:Service", Values: ["privateTag"] }], MaxResults: 6 };
  assert.deepEqual(calls[1], { command: "aws", service: "ec2", operation: "describe-instances", input: filter });
  assert.deepEqual(calls[2].input, { ...filter, NextToken: "page2" });
  assert.deepEqual(calls.slice(3).map(c => c.input.Dimensions[0].Value), [instances[0].name, second]);
  const manual = await session(ec2, { ...grid, instances: [...instances, { alias: "node2", name: second }] }, examples[ec2].mock);
  const result = await tool.invoke(examples[ec2].query, signal);
  assert.match(JSON.stringify(result), /node2/);
  assert.doesNotMatch(JSON.stringify(result), /privateTag|i-abcdef12|123456789012/);
  assert.deepEqual(result, await manual.invoke(examples[ec2].query, signal));
});

test("EC2 rejects ambiguous scopes and defective inventory before any metric read", async () => {
  for (const config of [{ ...tagged, instances }, ...["", "*", "a?", "a\\b"].map(value =>
    ({ ...grid, instanceTag: { key: "Service", value } }))])
    assert.equal(collectors[ec2].config.safeParse(config).success, false);
  for (const adjust of [
    r => { r.OwnerId = "000000000000"; },
    r => { r.Instances[0].Tags[0].Value = "other"; },
    r => r.Instances[0].Tags.push(r.Instances[0].Tags[0]),
    r => r.Instances.push(r.Instances[0]),
    r => { r.Instances = Array.from({ length: 7 }, (_, i) => reservation("i-1234567" + i).Instances[0]); },
    r => { r.Instances[0].InstanceId = "not-an-id"; },
  ]) {
    const calls = [], row = reservation(instances[0].name);
    adjust(row);
    await assert.rejects(session(ec2, tagged, () => ({ Reservations: [row] }), calls), { code: "invalid_observation" });
    assert.equal(calls.length, 2);
  }
  const empty = await session(ec2, tagged, () => ({ Reservations: [] }));
  assert.match(JSON.stringify(await empty.invoke(examples[ec2].query, signal)), /"empty"/);
});

test("log aliases preserve recurrence without echoing labels, fold operation case and keep code case", async () => {
  const { options, query, now, mock } = examples[log];
  const c = collectors[log];
  const collect = (selection, override) => c.collect(c.config.parse(selection), {
    now, async aws(service, operation, input) {
      const page = await mock({ service, operation, input });
      if (page.events.length) page.events[1].message = JSON.stringify({ level: "ERROR", code: "E7", operation: "SAVE", ...override });
      return page;
    },
  });
  const automatic = { ...options, codes: "aliases", operations: "aliases" };
  const data = await collect(automatic);
  assert.doesNotMatch(JSON.stringify(data), /E7|save|internal|private/i);
  const manual = await collect({ ...options, operations: ["SAVE", "save"] });
  const answer = logs.analyze(query, data);
  assert.equal(answer.groups[0].recurrence, "new");
  assert.deepEqual(answer.groups, logs.analyze(query, manual).groups.map(g => ({ ...g, code: "code1", operation: "op1" })));
  assert.equal(logs.analyze(query, await collect(automatic, { code: "e7" })).groups.length, 2);
  for (const invalid of ["masked value", 12, null, "a".repeat(17)]) {
    assert.equal(logs.analyze(query, await collect(automatic, { code: invalid })).status, "partial");
  }
  const mixed = await collect({ ...options, codes: "aliases" });
  assert.equal(mixed.events[1].operation, null);
});
