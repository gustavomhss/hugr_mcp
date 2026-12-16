import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./aws-metrics.mjs";
import { tasks } from "./aws-metrics.examples.mjs";

const logs = "aws-cloudwatch/filter_log_events", latency = "aws-cloudwatch/get_metric_statistics";
const migration = "aws-ec2/elastic_ip_inventory", placement = "aws-ec2/network_interface_diagnosis";
const review = "aws-ec2/security_group_audit";
const scope = { accountId: "123456789012", region: "us-east-1" };
const { start, period, metric } = tasks[latency].options;
const fields = new Map([[logs, "recurrenceSpread"], [latency, "meanSensitivity"],
  [migration, "targetCoverage"], [placement, "planConflicts"], [review, "reviewWorkload"]]);

async function run(id, change, aws) {
  const task = tasks[id], entry = collectors[id];
  const options = entry.config.parse({ ...task.options, ...change });
  const kind = entry.kindFor?.(options) ?? entry.kind;
  const answer = await entry.collect(options, { ...scope, now: task.now, aws });
  assert.deepEqual(entry.answer.parse(answer), answer);
  const legacy = { ...answer };
  delete legacy[fields.get(id)];
  assert.deepEqual(entry.answer.parse(legacy), legacy);
  const envelope = { protocol: "hugr/observation/1", tool: entry.name,
    findings: { kind, query: {}, answer, sourceSha256: "0".repeat(64) } };
  assert.ok(Buffer.byteLength(JSON.stringify(envelope)) <= 20000);
  return answer;
}

function event(i, code, logStreamName, ms) {
  return { eventId: String(i), logStreamName, timestamp: start * 1000 + ms,
    message: JSON.stringify({ code, operation: "checkout", level: "ERROR" }) };
}

test("different groups rely on different streams, and simultaneous events need a later witness", async () => {
  const events = [
    event(1, "one", "west", 3), event(2, "one", "west", 1),
    event(3, "two", "east", 3), event(4, "two", "east", 1),
    event(5, "three", "west", 1), event(6, "three", "east", 1),
    event(7, "four", "west", 1), event(8, "four", "east", 2), event(9, "four", "south", 3),
    event(10, "five", "west", 1), event(11, "five", "south", 2), event(12, "five", "east", 1),
  ];
  const aws = (_, __, input) => input.nextToken ? { events: [events[0], ...events.slice(6)] }
    : { events: events.slice(0, 6), nextToken: "second" };
  const full = await run(logs, {}, aws);
  assert.deepEqual(full.recurrenceSpread, {
    simultaneousOnly: [3], later: [1, 2, 4, 5], crossStream: [4, 5], survivesAnyOneStreamLoss: [4],
    minimumLaterAfterOneStreamLoss: 3,
  });
  assert.equal(full.duplicates, 1);
  assert.doesNotMatch(JSON.stringify(full), /checkout|west|east|south|three/);
  const partial = await run(logs, { summary: { maxPages: 1, maxUnique: 20 } }, aws);
  assert.equal(partial.summary.coverage, "partial");
  assert.equal(partial.recurrenceSpread.minimumLaterAfterOneStreamLoss, 1);
});

test("256 summary identities and repeated pages fit with all repeat references", async () => {
  const full = await run(logs, { summary: { maxPages: 4, maxUnique: 256 } }, (_, __, input) => {
    const page = Number(input.nextToken ?? 0);
    return {
      events: Array.from({ length: 64 }, (_, i) =>
        event(page * 64 + i, String((page % 2) * 64 + i), String(page), page)),
      ...(page < 3 && { nextToken: String(page + 1) }),
    };
  });
  assert.equal(full.recurrenceSpread.crossStream.length, 128);
  assert.equal(full.recurrenceSpread.minimumLaterAfterOneStreamLoss, 64);
});

const reading = (i, average, samples) => ({ ...scope, metric, period, at: start + period * i,
  unit: "Milliseconds", average, samples });

test("choosing the smallest period average need not minimize the weighted mean", async () => {
  const rows = [reading(1, 10, 1), reading(0, 100, 10), reading(1, 20, 100),
    reading(2, 0, 1), { ...reading(2, 900, 900), unit: "Seconds" }];
  const r = await run(latency, { source: "export", periods: 4, limitMs: 50, rows });
  assert.equal(r.weightedMs, 1000 / 11);
  assert.deepEqual(r.meanSensitivity, {
    duplicatePeriods: 1, absentPeriods: 1,
    omitOne: {
      low: { ms: 0, samples: 1, aboveLimit: false, omittedRows: [2] },
      high: { ms: 100, samples: 10, aboveLimit: true, omittedRows: [4] },
    },
    chooseOne: {
      low: { ms: 3000 / 111, samples: 111, aboveLimit: false, rows: [2, 3, 4] },
      high: { ms: 1010 / 12, samples: 12, aboveLimit: true, rows: [2, 1, 4] },
    },
  });
});

test("exact decimal limits, all tied omissions, no data and duplicate-only periods", async () => {
  const runRows = async rows => (await run(latency, { source: "export", rows, limitMs: 0.15 })).meanSensitivity;
  const tied = await runRows([reading(0, 0.15, 1), reading(1, 0.15, 100)]);
  assert.deepEqual(tied.omitOne.low.omittedRows, [1, 2]);
  assert.equal(tied.omitOne.high.aboveLimit, false);
  assert.equal(tied.chooseOne, null);
  const duplicates = await runRows([reading(0, 0.1, 1), reading(0, 0.1, 1),
    reading(1, 0.2, 1), reading(1, 0.2, 1)]);
  assert.equal(duplicates.chooseOne.high.aboveLimit, false);
  assert.deepEqual(duplicates.chooseOne.low.rows, [1, 3]);
  assert.equal(duplicates.omitOne, null);
  assert.deepEqual(await runRows([]), { duplicatePeriods: 0, absentPeriods: 3, omitOne: null, chooseOne: null });
});

test("48 independent duplicate choices, including very large sample counts, use one row per period", async () => {
  const rows = Array.from({ length: 48 }, (_, i) => [0, 100].map(ms =>
    ({ ...reading(i, ms, 1e12), at: start + period * (i - 48) }))).flat();
  const r = await run(latency, { source: "export", start: start - period * 48, periods: 48, rows });
  assert.equal(r.weightedMs, null);
  assert.equal(r.meanSensitivity.chooseOne.low.ms, 0);
  assert.equal(r.meanSensitivity.chooseOne.high.ms, 100);
  assert.equal(r.meanSensitivity.chooseOne.high.samples, 48e12);
});

const plan = tasks[migration].options.plan;
const eni = i => "eni-" + String(i).padStart(17, "0");
const allocation = i => "eipalloc-" + String(i).padStart(17, "0");
const target = (i, j = i) => ({ allocation: allocation(i), expected: eni(j) });
const binding = (i, j) => ({ AllocationId: allocation(i), NetworkInterfaceId: eni(j) });
const coverage = async (targets, Addresses) =>
  (await run(migration, { plan: { ...plan, targets } }, () => ({ Addresses }))).targetCoverage;

test("permutation can account for two crossed records, repeated candidates never fill two slots", async () => {
  const targets = [target(1), target(2), target(3), target(4)];
  const rows = [binding(1, 2), binding(2, 1), binding(3, 3), binding(3, 4), binding(4, 1)];
  const expected = { sameAllocation: 1, uniqueOnly: 2, choosingDuplicates: 3, includingUnknowns: 3,
    minimumUnaccounted: 1 };
  assert.deepEqual(await coverage(targets, rows), expected);
  assert.deepEqual(await coverage(targets, rows.reverse()), expected);
  assert.deepEqual(await coverage(targets, rows.slice(1)), { ...expected, includingUnknowns: 4,
    minimumUnaccounted: 0 });
});

test("flexible slots cannot consume the sole private-address witness needed for a full assignment", async () => {
  const targets = [target(1), { ...target(2, 1), expectedPrivateIp: "192.0.2.8" }];
  const precise = { ...binding(1, 1), PrivateIpAddress: "192.0.2.8" };
  assert.deepEqual(await coverage(targets, [precise, binding(2, 1)]),
    { sameAllocation: 1, uniqueOnly: 2, choosingDuplicates: 2, includingUnknowns: 2, minimumUnaccounted: 0 });
  assert.deepEqual(await coverage(targets, [binding(1, 1), binding(2, 1)]),
    { sameAllocation: 1, uniqueOnly: 1, choosingDuplicates: 1, includingUnknowns: 2, minimumUnaccounted: 0 });
  const all = Array.from({ length: 24 }, (_, i) => target(i, 1));
  assert.equal((await coverage(all, all.flatMap((_, i) => [binding(i, 1), binding(i, 2)]))).choosingDuplicates, 24);
});

const rule = (rule, relation, ids, field = "SubnetId") => ({ rule, relation, field, interfaces: ids.map(eni) });
const constraints = rules =>
  run(placement, { plan: { ...tasks[placement].options.plan, rules } }, () => ({ NetworkInterfaces: [] }));

test("transitive contradictions and smallest joint review sets survive wholly absent observations", async () => {
  const rules = [rule("ab", "same", [1, 2]), rule("bc", "same", [2, 3]),
    rule("ac", "distinct", [1, 3]), rule("ab2", "distinct", [1, 2])];
  const r = await constraints(rules);
  assert.equal(r.inconclusive, 4);
  assert.deepEqual(r.planConflicts, {
    minimalConflicts: [["ab", "bc", "ac"], ["ab", "ab2"]],
    minimumRulesToReconcile: 1, minimumSets: [["ab"]],
  });
  rules[2].field = rules[3].field = "VpcId";
  assert.deepEqual((await constraints(rules)).planConflicts,
    { minimalConflicts: [], minimumRulesToReconcile: 0, minimumSets: [] });
});

test("60 pairs with long names fit and two independent conflicts have four minimum review sets", async () => {
  const names = Array.from({ length: 4 }, (_, i) => "r".repeat(31) + i);
  const rules = names.map((name, i) =>
    rule(name, i % 2 ? "same" : "distinct", [1, 2, 3, 4, 5, 6].map(j => i * 6 + j), "AvailabilityZone"));
  assert.equal((await constraints(rules)).pending.length, 24);
  rules[1].interfaces = rules[0].interfaces;
  rules[3].interfaces = rules[2].interfaces;
  const r = await constraints(rules);
  assert.equal(r.pairs.length, 60);
  assert.equal(r.planConflicts.minimumRulesToReconcile, 2);
  assert.equal(r.planConflicts.minimumSets.length, 4);
});

const baseCase = tasks[review].options.cases[0];
const limits = { complete: true, cidr: "192.0.2.5/32", from: 443, to: 443 };
const record = { protocol: "tcp", from: 443, to: 443, cidrs: [limits.cidr] };
const packet = (cases, groups) => run(review, { cases, source: "packet", packet: {
  ...scope, interface: tasks[review].options.interface, attached: groups.map(g => g.group), groups,
} });

test("case review counts distinct source references, keeping mixed and incomplete labels separate", async () => {
  const groups = [
    { group: "sg-11111111", complete: true, rules: [record, { ...record, to: 444 }] },
    { group: "sg-22222222", complete: false, rules: [record] },
  ];
  const cases = [{ ...baseCase, limits }, { ...baseCase, id: "second", limits: { ...limits, to: 444 } }];
  const first = await packet(cases, groups);
  assert.deepEqual(first.reviewWorkload,
    { references: 6, distinctRecords: 3, repeatReferences: 3, single: 0, agree: 2, mixed: 1, incomplete: 0 });
  const other = await packet([...cases, { ...baseCase, id: "third" }], groups);
  assert.deepEqual(other.reviewWorkload,
    { references: 9, distinctRecords: 3, repeatReferences: 6, single: 0, agree: 0, mixed: 1, incomplete: 2 });
});

test("large review batches retain every original record reference", async () => {
  const cases = Array.from({ length: 8 }, (_, i) => ({ ...baseCase, id: "c" + i }));
  const groups = Array.from({ length: 8 }, (_, i) =>
    ({ group: "sg-" + String(i).repeat(17), complete: true, rules: Array(64).fill(record) }));
  const r = await packet(cases, groups);
  assert.equal(r.reviewWorkload.references, 4096);
  assert.equal(r.reviewWorkload.incomplete, 512);
});

test("near the publication limit the optional summary yields to all original case records", async () => {
  const cases = Array.from({ length: 8 }, (_, i) => ({ ...baseCase, id: "c" + i, limits }));
  const groups = Array.from({ length: 8 }, (_, i) =>
    ({ group: "sg-" + String(i).repeat(17), complete: true, rules: Array(44).fill({ ...record, to: 444 }) }));
  const r = await packet(cases, groups);
  assert.equal(r.reviewWorkload, undefined);
  assert.equal(r.cases.flatMap(c => c.matches.flatMap(m => m.rules)).length, 2816);
});
