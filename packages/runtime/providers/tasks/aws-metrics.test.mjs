import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./aws-metrics.mjs";
import { tasks } from "./aws-metrics.examples.mjs";

const [logs, share, latency, bands, eip, network, ingress, policy] = Object.keys(tasks);
const scope = { accountId: "123456789012", region: "us-east-1" };
async function run(id, override = {}, mock = tasks[id].mock) {
  const task = tasks[id],
    entry = collectors[id],
    options = entry.config.parse({ ...task.options, ...override });
  const io = { ...scope, now: task.now };
  if (entry.kindFor?.(options) !== "local")
    io.aws = (service, operation, input) => mock({ service, operation, input });
  const answer = await entry.collect(options, io);
  assert.deepEqual(entry.answer.parse(answer), answer);
  return answer;
}

for (const [id, task] of Object.entries(tasks)) {
  test(id + " uses the declared AWS source and answers the example", async () => {
    z.toJSONSchema(collectors[id].config, { io: "input" });
    z.toJSONSchema(collectors[id].answer, { io: "output" });
    const answer = await run(id);
    for (const [path, value] of Object.entries(task.expected))
      assert.deepEqual(
        path.split(".").reduce((r, k) => r[k], answer),
        value,
      );
    await assert.rejects(
      run(id, {}, () => {
        throw Error("denied");
      }),
      /denied/,
    );
    await assert.rejects(run(id, {}, () => ({})));
  });
}
test("empty log pages, repeats across different streams, redaction, conflicting identities and cycles", async () => {
  const {
    events: [e],
  } = await tasks[logs].mock({ input: {} });
  const result = await run(logs, {}, ({ input }) =>
    input.nextToken
      ? { events: [e, { ...e, logStreamName: "private" }, { ...e, eventId: "X", message: "unstructured" }] }
      : { events: [], nextToken: "second" },
  );
  assert.equal(result.events[0].occurrences, 2);
  assert.equal(result.pending, 1);
  assert.doesNotMatch(JSON.stringify(result), /private|unstructured|checkout|retry/);
  await assert.rejects(run(logs, {}, () => ({ events: [e, { ...e, message: "{}" }] })));
  await assert.rejects(run(logs, {}, () => ({ events: [], nextToken: "same" })));
});
test("pair timestamps across pages, changing schedule, missing peer and incomplete results", async () => {
  const { start } = tasks[share].options;
  const { MetricDataResults } = await tasks[share].mock();
  const result = await run(share, { schedule: [{ at: start + 60, targetB: 15 }] }, ({ input }) => {
    const second = !!input.NextToken;
    return {
      ...(!second && { NextToken: "two" }),
      MetricDataResults: MetricDataResults.map((r) => {
        const slice = second ? [1, r.Id === "b" ? 2 : 3] : [0, 1];
        return {
          ...r,
          StatusCode: second ? "Complete" : "PartialData",
          Timestamps: r.Timestamps.slice(...slice),
          Values: r.Values.slice(...slice),
        };
      }),
    };
  });
  assert.deepEqual(
    result.periods.map((p) => p.status),
    ["no_target", "within", "missing_pair"],
  );
  MetricDataResults[0].StatusCode = "PartialData";
  await assert.rejects(run(share, {}, () => ({ MetricDataResults })));
});
test("export ignores foreign dimensions and scope, suppresses both copies of duplicated periods", async () => {
  const { metric, start, period } = tasks[latency].options;
  const row = { ...scope, at: start, period, metric, unit: "Milliseconds", samples: 1, average: 100 };
  const rows = [
    row,
    { ...row, at: start + 60, samples: 9, average: 10 },
    { ...row, metric: { ...metric, Dimensions: [] } },
    { ...row, region: "us-west-1" },
  ];
  const answer = await run(latency, { source: "export", rows });
  assert.equal(answer.weightedMs, 19);
  assert.deepEqual(answer.rejected, [
    { row: 3, reason: "metric" },
    { row: 4, reason: "scope" },
  ]);
  const duplicate = await run(latency, { source: "export", rows: [row, row] });
  assert.equal(duplicate.weightedMs, null);
  assert.equal(duplicate.missingSeconds, 180);
  await assert.rejects(run(latency, { source: "export" }));
  await assert.rejects(run(latency, { rows }));
});
test("calendar gaps do not suppress the preceding comparison", async () => {
  const result = await run(bands, {}, async (call) => {
    const response = await tasks[bands].mock(call);
    if (response.Datapoints[0].Average === 22) response.Datapoints.shift();
    return response;
  });
  assert.equal(result.points[0].outsidePrevious, true);
  assert.equal(result.points[0].outsideCalendar, null);
  assert.equal(result.points[0].disagree, null);
  await assert.rejects(
    run(bands, { equivalentStarts: [tasks[bands].options.start - 60, tasks[bands].options.start] }),
  );
});
test("expired plans fail before AWS and missing allocations remain unresolved", async () => {
  let read = false;
  await assert.rejects(
    run(eip, { plan: { ...tasks[eip].options.plan, expiresAt: tasks[eip].now } }, () => {
      read = true;
    }),
  );
  assert.equal(read, false);
  const answer = await run(eip, {}, ({ input }) => {
    assert.deepEqual(input.Filters, [
      { Name: "allocation-id", Values: ["eipalloc-aaaaaaaa", "eipalloc-bbbbbbbb"] },
    ]);
    return { Addresses: [] };
  });
  assert.equal(answer.bindings[0].status, "missing");
});
test("network identity mismatch fails and duplicate inventory leaves pair unresolved", async () => {
  const {
    NetworkInterfaces: [a, b],
  } = await tasks[network].mock();
  await assert.rejects(run(network, {}, () => ({ NetworkInterfaces: [{ ...a, OwnerId: "000000000000" }] })));
  const answer = await run(network, {}, () => ({ NetworkInterfaces: [a, b, b] }));
  assert.equal(answer.inconclusive, 3);
});
test("unattached packet groups never witness a case, and missing inventory is not a negative", async () => {
  const packet = {
    ...scope,
    interface: tasks[ingress].options.interface,
    attached: ["sg-11111111", "sg-22222222"],
    groups: [
      { group: "sg-11111111", complete: true, rules: [] },
      {
        group: "sg-33333333",
        complete: true,
        rules: [{ protocol: "tcp", from: 443, to: 443, cidrs: ["192.0.2.0/24"] }],
      },
    ],
  };
  const answer = await run(ingress, { source: "packet", packet });
  assert.equal(answer.discarded, 1);
  assert.deepEqual(answer.cases, [{ id: "example", status: "inconclusive", matches: [] }]);
  await assert.rejects(run(ingress, { source: "packet", packet: { ...packet, region: "us-west-1" } }));
  await assert.rejects(run(ingress, { packet }));
});
test("policy version and account identity, URL-encoded clauses and ignored conditions", async () => {
  await assert.rejects(run(policy, { policyArn: "arn:aws:iam::000000000000:policy/demo" }));
  await assert.rejects(run(policy, {}, () => ({ PolicyVersion: { VersionId: "v3" } })));
  const answer = await run(policy, {}, ({ input: { VersionId } }) => ({
    PolicyVersion: {
      VersionId,
      Document: encodeURIComponent(
        JSON.stringify({
          Statement: {
            Effect: "Allow",
            Action: VersionId === "v1" ? "S3:getObjec?" : "s3:List*",
            Condition: { hidden: "private" },
          },
        }),
      ),
    },
  }));
  assert.equal(answer.matches[0].change, "removed");
  assert.deepEqual(answer.before.ignoredContext, [1]);
  assert.doesNotMatch(JSON.stringify(answer), /private/);
});
test("preserve AWS rule ordinals when an earlier protocol was left unresolved", async () => {
  const result = await run(ingress, {}, async (call) => {
    const page = await tasks[ingress].mock(call);
    if (page.SecurityGroups) page.SecurityGroups[0].IpPermissions.unshift({ IpProtocol: "icmp" });
    return page;
  });
  assert.deepEqual(result.cases[0].matches, [{ group: "sg-11111111", rules: [2] }]);
  assert.equal(result.unresolved.length, 2);
});
test("rollout boundaries compare exact basis points", async () => {
  const { start } = tasks[share].options;
  const answer = await run(share, { schedule: [{ at: start, targetB: 19.9 }], tolerancePoints: 0.1 });
  assert.equal(answer.periods[1].status, "within");
  assert.equal(answer.periods[0].status, "outside");
});
