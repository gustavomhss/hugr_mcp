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
test("conflicting rows for one allocation cannot confirm either interface", async () => {
  const answer = await run(eip, {}, () => ({
    Addresses: ["eni-11111111", "eni-22222222"].map((NetworkInterfaceId) => ({
      AllocationId: "eipalloc-bbbbbbbb", NetworkInterfaceId,
    })),
  }));
  assert.equal(answer.bindings[1].status, "ambiguous");
  assert.equal(answer.bindings[1].rows, 2);
  assert.equal(answer.bindings[1].actual, null);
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
            Resource: "*",
            Condition: { StringEquals: { "aws:username": "private" } },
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

test("approved ramp clips to its lifetime and final target on the latest closed grid", async () => {
  const now = tasks[share].now;
  const firstAt = Math.floor(now / 60) * 60 - 180;
  const schedule = {
    firstAt,
    expiresAt: firstAt + 180,
    initialB: 20.05,
    finalB: 19.9,
    stepPoints: 0.1,
    everySeconds: 60,
  };
  const answer = await run(share, { start: "latest_closed", schedule }, ({ input }) => {
    assert.equal(input.StartTime, new Date(firstAt * 1000).toISOString());
    assert.equal(input.EndTime, new Date((firstAt + 180) * 1000).toISOString());
    return {
      MetricDataResults: ["a", "b"].map((Id) => ({ Id, StatusCode: "Complete", Timestamps: [], Values: [] })),
    };
  });
  assert.deepEqual(
    answer.periods.map((r) => r.targetB),
    [20.05, 19.95, 19.9],
  );
  const start = tasks[share].options.start;
  const short = await run(share, { schedule: { ...schedule, firstAt: start + 60, expiresAt: start + 120 } });
  assert.deepEqual(
    short.periods.map((r) => r.targetB),
    [null, 20.05, null],
  );
  assert.equal(short.periods[0].status, "no_target");
  await assert.rejects(run(share, { schedule: { ...schedule, stepPoints: 0 } }));
  await assert.rejects(run(share, { period: 120, start: "latest_closed", schedule }));
});

test("UTC calendar skips weekends and excluded days and rejects insufficient history before reads", async () => {
  const equivalentStarts = { utcWeekdays: [1, 2, 3, 4, 5], excludeDates: ["2023-11-13"], windows: 2 };
  const recent = Math.floor(tasks[bands].now / 60) * 60 - 120;
  const reads = [];
  const result = await run(bands, { equivalentStarts, start: "latest_closed" }, (call) => {
    reads.push(Date.parse(call.input.StartTime) / 1000);
    return tasks[bands].mock(call);
  });
  assert.deepEqual(result.equivalentStarts, [recent - 5 * 86400, recent - 4 * 86400]);
  assert.deepEqual(reads, [recent, recent - 120, ...result.equivalentStarts]);
  await assert.rejects(
    run(bands, { equivalentStarts: { ...equivalentStarts, utcWeekdays: [2] } }, () => reads.push(0)),
  );
  assert.equal(reads.length, 4);
  await assert.rejects(
    run(bands, { equivalentStarts: { ...equivalentStarts, excludeDates: ["2023-02-29"] } }),
  );
});

const deployment = {
  ...scope,
  revision: "move7",
  effectiveAt: 1699999620,
  expiresAt: 1700003220,
  nodes: [
    { name: "a", interface: "eni-11111111", allocations: ["eipalloc-aaaaaaaa"] },
    { name: "b", interface: "eni-22222222", allocations: ["eipalloc-bbbbbbbb"] },
    { name: "c", interface: "eni-33333333" },
  ],
  constraints: [{ rule: "placement", field: "SubnetId", relation: "distinct", nodes: ["a", "b", "c"] }],
  services: [
    { node: "b", protocol: "udp", port: 53, clients: [{ id: "other", ip: "192.0.2.9" }] },
    { node: "a", protocol: "tcp", port: 443, clients: [{ id: "example", ip: "192.0.2.5" }] },
  ],
};
for (const id of [eip, network, ingress]) {
  test(
    id + " derives its original answer from one shared deployment and rejects stale or ambiguous manifests",
    async () => {
      const field = id === ingress ? "cases" : "plan";
      assert.deepEqual(await run(id, { [field]: deployment }), await run(id));
      const [a, b, c] = deployment.nodes;
      let reads = 0;
      for (const change of [
        { accountId: "000000000000" },
        { expiresAt: tasks[id].now },
        { nodes: [a, b, { ...c, allocations: a.allocations }] },
        { nodes: [a, b, { ...c, interface: a.interface }] },
        { nodes: [a, b] },
      ]) {
        await assert.rejects(run(id, { [field]: { ...deployment, ...change } }, () => reads++));
      }
      assert.equal(reads, 0);
    },
  );
}
test("approved clients stay scoped to the selected interface and packet mode remains offline", async () => {
  const packet = {
    ...scope,
    interface: deployment.nodes[0].interface,
    attached: ["sg-11111111"],
    groups: [],
  };
  const answer = await run(ingress, { cases: deployment, source: "packet", packet });
  assert.deepEqual(answer.cases, [{ id: "example", status: "inconclusive", matches: [] }]);
  let reads = 0;
  await assert.rejects(
    run(ingress, { cases: deployment, interface: deployment.nodes[2].interface }, () => reads++),
  );
  await assert.rejects(
    run(
      ingress,
      { cases: { ...deployment, services: [...deployment.services, deployment.services[1]] } },
      () => reads++,
    ),
  );
  assert.equal(reads, 0);
});

test("host-approved literal catalog unions both versions, folds case and never expands wildcards", async () => {
  const options = { catalog: undefined, reviewVersionLiterals: true };
  assert.equal(collectors[policy].kindFor(options), "direct");
  assert.equal(collectors[policy].kindFor(tasks[policy].options), "hybrid");
  assert.deepEqual(await run(policy, options), await run(policy));
  const mock =
    (actions) =>
    ({ input: { VersionId } }) => ({
      PolicyVersion: { VersionId, Document: { Statement: { Effect: "Allow", Action: actions[VersionId], Resource: "*" } } },
    });
  const result = await run(
    policy,
    options,
    mock({ v1: ["s3:GetObject", "s3:List*"], v2: ["S3:getobject", "s3:ListBucket"] }),
  );
  assert.deepEqual(
    result.matches.filter((r) => r.effect === "Allow").map((r) => [r.action, r.change]),
    [
      ["s3:GetObject", "preserved"],
      ["s3:ListBucket", "preserved"],
    ],
  );
  await assert.rejects(run(policy, { reviewVersionLiterals: true }));
  await assert.rejects(run(policy, { catalog: undefined }));
  await assert.rejects(run(policy, options, mock({ v1: "*", v2: "s3:Get*" })));
  await assert.rejects(
    run(policy, options, mock({ v1: "*", v2: Array.from({ length: 25 }, (_, i) => "demo:A" + i) })),
  );
});
