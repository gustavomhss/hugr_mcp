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
  const wildcard = await run(policy, options, mock({ v1: "*", v2: "s3:Get*" }));
  assert.equal(wildcard.catalogRequired, true);
  assert.deepEqual(wildcard.matches, []);
  assert.deepEqual(wildcard.patternChanges[0], {
    effect: "Allow", added: { count: 1, examples: ["s3:Get*"] }, removed: { count: 1, examples: ["*"] },
  });
  await assert.rejects(run(policy, options, mock({ v1: "invalid", v2: "invalid" })));
  await assert.rejects(
    run(policy, options, mock({ v1: "*", v2: Array.from({ length: 25 }, (_, i) => "demo:A" + i) })),
  );
});

test("rollout compares the pair with an independent unversioned Count on exactly the same grid", async () => {
  const { start, metric, period } = tasks[share].options;
  const options = { reconcileTotal: true, periods: 5, tolerancePoints: 0 };
  const mock = ({ input }) => {
    assert.deepEqual(input.MetricDataQueries.map((r) => r.Id), ["a", "b", "total"]);
    assert.deepEqual(input.MetricDataQueries[2].MetricStat, { Metric: metric, Stat: "Sum", Unit: "Count", Period: period });
    return { MetricDataResults: Object.entries({
      total: [100, 125, 80, 0], a: [90, 90, 90, 0, 90], b: [10, 10, 10, 0, 10],
    }).map(([Id, Values]) => ({
      Id, Values, StatusCode: "Complete",
      Timestamps: Values.map((_, i) => new Date((start + i * period) * 1000).toISOString()),
    })) };
  };
  const { periods } = await run(share, options, mock);
  assert.deepEqual(periods.map((p) => p.shareB), [10, 10, 10, null, 10]);
  assert.deepEqual(periods.map((p) => p.reconciliation), [
    { total: 100, unaccounted: 0, globalStatus: "within" },
    { total: 125, unaccounted: 25, globalStatus: "inconclusive" },
    { total: 80, unaccounted: -20, globalStatus: "inconclusive" },
    { total: 0, unaccounted: 0, globalStatus: "no_traffic" },
    { total: null, unaccounted: null, globalStatus: "inconclusive" },
  ]);
  await assert.rejects(run(share, options, (request) => {
    const page = mock(request);
    page.MetricDataResults[0].Timestamps[0] = new Date((start - period) * 1000).toISOString();
    return page;
  }));
});

test("wildcard-only versions show distinct changes per effect without inventing concrete actions", async () => {
  const mock = ({ input: { VersionId } }) => ({
    PolicyVersion: { VersionId, Document: { Statement: [
      { Effect: "Allow", Action: VersionId === "v1" ? ["s3:Get*", "S3:get*"] : "s3:*" },
      { Effect: "Deny", Action: VersionId === "v1" ? "s3:*" : "s3:Get*" },
    ] } },
  });
  const result = await run(policy, { catalog: undefined, reviewVersionLiterals: true }, mock);
  assert.equal(result.concreteActions, 0);
  assert.equal(result.catalogRequired, true);
  assert.deepEqual(result.matches, []);
  const get = { count: 1, examples: ["s3:Get*"] }, all = { count: 1, examples: ["s3:*"] };
  assert.deepEqual(result.patternChanges, [
    { effect: "Allow", added: all, removed: get }, { effect: "Deny", added: get, removed: all },
  ]);
  const scoped = await run(policy, { catalog: ["s3:ListBucket"] }, mock);
  assert.equal(scoped.concreteActions, 1);
  assert.equal(scoped.catalogRequired, false);
  assert.deepEqual(scoped.matches.map((m) => m.change), ["added", "removed"]);
});

test("large wildcard reviews retain exact counts and bounded examples inside the observation budget", async () => {
  const prefix = "a".repeat(48) + ":";
  const catalog = Array.from({ length: 24 }, (_, i) => prefix + String(i).padStart(100, "a"));
  const result = await run(policy, { catalog }, ({ input: { VersionId } }) => ({
    PolicyVersion: { VersionId, Document: { Statement: Array.from({ length: 32 }, (_, i) => ({
      Effect: i % 2 ? "Deny" : "Allow",
      Action: ["*", ...Array.from({ length: 63 }, (_, j) =>
        prefix + (VersionId + "X" + i + "Y" + j).padStart(99, "a") + "*")],
      Condition: {},
    })) } },
  }));
  assert.ok(Buffer.byteLength(JSON.stringify(result)) < 19500);
  for (const { added, removed } of result.patternChanges) {
    assert.equal(added.count, 16 * 63);
    assert.equal(removed.count, 16 * 63);
    assert.equal(added.examples.length, 4);
    assert.equal(removed.examples.length, 4);
  }
});

test("summary deduplicates a burst and marks event and page budget lower bounds", async () => {
  const [sample] = (await tasks[logs].mock({ input: {} })).events;
  const events = Array.from({ length: 65 }, (_, i) => ({ ...sample, eventId: "id" + i }));
  const mock = ({ input }) => input.nextToken ? { events: events.slice(63) }
    : { events: events.slice(0, 64), nextToken: "more" };
  const summary = { maxPages: 2, maxUnique: 100 };
  const result = await run(logs, { summary }, mock);
  assert.deepEqual(result.summary, { budget: summary, coverage: "complete", counts: "exact", unique: 65,
    groups: [{ group: 1, occurrences: 65 }] });
  assert.equal(result.duplicates, 1);
  assert.equal(result.selected, 65);
  assert.deepEqual(result.events, []);
  assert.doesNotMatch(JSON.stringify(result), /checkout|retry|stream|id64/);
  for (const change of [{ maxUnique: 64 }, { maxPages: 1 }]) {
    const partial = await run(logs, { summary: { ...summary, ...change } }, mock);
    assert.equal(partial.summary.coverage, "partial");
    assert.equal(partial.summary.counts, "lower_bounds");
    assert.equal(partial.summary.groups[0].occurrences, 64);
  }
  await assert.rejects(run(logs, { summary: { ...summary, maxPages: 9 } }, mock));
  await assert.rejects(run(logs, { summary }, () => ({ events: [sample, { ...sample, message: "{}" }] })));
  await assert.rejects(run(logs, {}, mock));
});

test("latency peaks preserve weighted volume and break strict runs at gaps", async () => {
  const { start } = tasks[latency].options;
  const result = await run(latency, { limitMs: 50 });
  assert.equal(result.weightedMs, 19);
  assert.equal(result.missingSeconds, 60);
  assert.deepEqual(result.peaks, { limitMs: 50, worst: { row: 2, at: start, average: 100, samples: 1 },
    runs: [{ start, end: start + 60 }] });
  const extended = await run(latency, { limitMs: 10, periods: 5 }, async () => {
    const data = await tasks[latency].mock();
    for (const offset of [60, 180, 240]) {
      if (offset === 60) data.Datapoints[0].Average = 11;
      else data.Datapoints.push({ ...data.Datapoints[0], Timestamp: new Date((start + offset) * 1000).toISOString() });
    }
    return data;
  });
  assert.deepEqual(extended.peaks.runs, [{ start, end: start + 120 }, { start: start + 180, end: start + 300 }]);
  assert.deepEqual((await run(latency, { limitMs: 100 })).peaks.runs, []);
  await assert.rejects(run(latency, { limitMs: -1 }));
});

test("joint departures split at missing data, equality and opposite sides of disjoint bands", async () => {
  const { period, equivalentStarts } = tasks[bands].options;
  const start = tasks[bands].options.start - 600;
  const recent = [25, 29, 15, 9, 10, 9, null, 9, 9];
  const at = i => start + i * period;
  const reads = [];
  const result = await run(bands, { start, periods: recent.length }, ({ input }) => {
    const t = Date.parse(input.StartTime) / 1000;
    reads.push(t);
    return { Label: input.MetricName, Datapoints: recent.flatMap((v, i) => {
      const Average = t === start ? v : t === equivalentStarts[0] && i === 7 ? null
        : equivalentStarts.includes(t) ? 20 : 10;
      return Average === null ? [] : [{ Timestamp: new Date((t + period * i) * 1000).toISOString(),
        Unit: "Milliseconds", Average }];
    }).reverse() };
  });
  assert.equal(reads.length, 4);
  assert.deepEqual(result.jointRuns, [
    { start, end: at(2), vsPrevious: "above", vsCalendar: "above" },
    { start: at(2), end: at(3), vsPrevious: "above", vsCalendar: "below" },
    ...[3, 5, 8].map(i => ({ start: at(i), end: at(i + 1), vsPrevious: "below", vsCalendar: "below" })),
  ]);
  assert.equal(result.points[7].outsideCalendar, null);
});

test("calendar median exposes an outlier inside the range and withholds incomplete ranks", async () => {
  const { start } = tasks[bands].options;
  const equivalentStarts = [5, 4, 3, 2, 1].map(d => start - 86400 * d);
  const result = await run(bands, { equivalentStarts }, ({ input }) => {
    const at = Date.parse(input.StartTime) / 1000;
    const i = equivalentStarts.indexOf(at);
    const values = i === -1 ? [40, 40] : [[9, 10, 10, 11, 100][i], 40];
    if (i === 0) values.pop();
    return { Label: "Latency", Datapoints: values.map((Average, j) => ({
      Timestamp: new Date((at + j * 60) * 1000).toISOString(), Average, Unit: "Milliseconds",
    })) };
  });
  assert.equal(result.points[0].outsideCalendar, false);
  assert.deepEqual(result.points[0].calendarPosition, { median: 10, below: 4, above: 1 });
  assert.deepEqual(result.points[0].previousPosition, { median: 40, below: 0, above: 0 });
  assert.equal(result.points[1].calendarPosition, null);
  assert.equal(result.points[1].outsideCalendar, null);
});

test("migration distinguishes a private address mismatch from an unobserved address", async () => {
  const plan = structuredClone(tasks[eip].options.plan);
  const target = plan.targets[0];
  target.expectedPrivateIp = "10.0.0.10";
  const observed = { AllocationId: target.allocation, NetworkInterfaceId: target.expected };
  const compare = async (PrivateIpAddress) => (await run(eip, { plan }, () => ({
    Addresses: [{ ...observed, PrivateIpAddress }],
  }))).bindings[0];
  const result = await compare("10.0.0.11");
  assert.deepEqual([result.status, result.interfaceMatches, result.addressMatches], ["different", true, false]);
  assert.equal((await compare("10.0.0.10")).status, "consistent");
  assert.equal((await compare()).status, "unconfirmed");
  await assert.rejects(compare("not-an-ip"));
  const manifest = structuredClone(deployment);
  manifest.nodes[0].allocations = [{ allocation: target.allocation, expectedPrivateIp: target.expectedPrivateIp }];
  assert.deepEqual((await run(eip, { plan: manifest }, () => ({
    Addresses: [{ ...observed, PrivateIpAddress: "10.0.0.11" }],
  }))).bindings[0], result);
});

test("placement groups missing and malformed evidence by interface and field", async () => {
  const id = tasks[network].options.plan.rules[0].interfaces[2];
  for (const [extra, reason] of [[{}, "missing"], [{ SubnetId: "bad" }, "invalid"]]) {
    const result = await run(network, {}, async () => {
      const response = await tasks[network].mock();
      response.NetworkInterfaces.push({ OwnerId: scope.accountId, NetworkInterfaceId: id, ...extra });
      return response;
    });
    assert.equal(result.divergent, 1);
    assert.equal(result.inconclusive, 2);
    assert.deepEqual(result.pending, [{ interface: id, field: "SubnetId", reason, pairs: [2, 3] }]);
  }
  assert.equal((await run(network)).pending[0].reason, "absent");
});

test("ingress flags wider matching IPv4 rules only for complete approved limits", async () => {
  const c = tasks[ingress].options.cases[0];
  const limits = { complete: true, cidr: c.ip + "/32", from: 443, to: 443 };
  const compare = async change => (await run(ingress, { cases: [{ ...c, limits: { ...limits, ...change } }] },
    async call => {
      const data = await tasks[ingress].mock(call);
      if (data.SecurityGroups) {
        const permissions = data.SecurityGroups[0].IpPermissions;
        const exact = { ...permissions[0], IpRanges: [{ CidrIp: limits.cidr }] };
        permissions.unshift(exact);
        permissions.push({ ...exact, ToPort: 444 });
      }
      return data;
    })).cases[0].matches[0];
  assert.deepEqual(await compare({}), { group: "sg-11111111", rules: [1, 2, 3], excess: [2, 3] });
  assert.deepEqual((await compare({ to: 444 })).excess, [2]);
  assert.equal((await compare({ complete: false })).excess, null);
  await assert.rejects(compare({ cidr: "198.51.100.0/24" }));
});

test("rollout counts both directions, retains worst ties and withholds unbalanced global periods", async () => {
  const { period } = tasks[share].options;
  const start = tasks[share].options.start - period;
  const series = {
    a: [90, 70, 3, 0, 100, 1, 3],
    b: [10, 30, 0, 0, 0, 4],
    total: [100, 100, 3, 0, 130, 5, 3],
  };
  const mock = ({ input }) => ({
    MetricDataResults: input.MetricDataQueries.map(({ Id }) => ({
      Id, Values: series[Id], StatusCode: "Complete",
      Timestamps: series[Id].map((_, i) => new Date((start + period * i) * 1000).toISOString()),
    })),
  });
  const o = { start, schedule: [{ at: start, targetB: 20 }], tolerancePoints: 0, periods: 7 };
  const pair = (await run(share, o, mock)).exposure;
  assert.deepEqual(pair, { basis: "pair", excludedPeriods: 2, infeasibleAt: [start + 2 * period],
    comparableTraffic: 305, moveToB: 30, moveFromB: 13, largestMove: 20, largestAt: [start + 4 * period] });
  const global = (await run(share, { ...o, reconcileTotal: true }, mock)).exposure;
  assert.deepEqual(global, { basis: "reconciled", excludedPeriods: 3, infeasibleAt: [start + 2 * period],
    comparableTraffic: 205, moveToB: 10, moveFromB: 13, largestMove: 10, largestAt: [start, start + period] });
});

test("rollout integer bounds hold exactly beyond Number's safe intermediate multiplication", async () => {
  const { start } = tasks[share].options;
  const o = { schedule: [{ at: start, targetB: 50 }], tolerancePoints: 0.01, periods: 1 };
  const mock = { MetricDataResults: ["a","b"].map(Id => ({ Id, StatusCode: "Complete",
    Timestamps: [new Date(start * 1000).toISOString()], Values: [Id === "a" ? 1e12 : 999_000_000_001] })) };
  const { exposure } = await run(share, o, () => mock);
  // (1,999,000,000,001 * .4999) rounds up to 999,300,100,001.
  assert.equal(exposure.moveToB, 300_100_000);
  assert.deepEqual(exposure.largestAt, [start]);
});
