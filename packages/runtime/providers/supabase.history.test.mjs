import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./supabase.mjs";
import { histories } from "./supabase.history.examples.mjs";
import { examples } from "./supabase.examples.mjs";

const pool = "supabase/connection_pool_diagnostics";
const fleet = "supabase/fleet_cost_audit";
const migration = "supabase/schema_deploy_gate";

function session(id) {
  const states = new Map();
  const collector = collectors[id];
  return async function run(example, change = () => {}) {
    const current = { ...example, options: structuredClone(example.options) };
    change(current);
    const { now, query, mock } = current;
    const options = collector.config.parse(current.options);
    const key = JSON.stringify(collector.historyKey(options));
    const previous = states.get(key) ?? null;
    let saved;
    const data = await collector.collect(options, { now, get: (path, query) => mock({ path, query }),
      history: { previous, save(value) { saved = JSON.parse(JSON.stringify(value)); } } });
    const analyzer = await import("@hugr/supabase/decision/" + id.split("/")[1]);
    const answer = analyzer.answer.parse(analyzer.analyze(analyzer.input.parse(query), analyzer.source.parse(data)));
    if (saved) states.set(key, { at: now, value: saved });
    return { data, answer, saved };
  };
}

for (const [id, { first, second }] of Object.entries(histories)) {
  test(id + " requires history only for explicit rolling mode and rejects invalid state", async () => {
    const collector = collectors[id];
    assert.equal(collector.historyKey(collector.config.parse(examples[id].options)), null);
    assert.equal(z.toJSONSchema(collector.config, { io: "input" }).type, "object");
    assert.deepEqual(collector.historyKey(first.options), collector.historyKey(second.options));
    const io = { now: second.now, get: (path, query) => second.mock({ path, query }) };
    await assert.rejects(collector.collect(second.options, io), /inconsistent/);
    await assert.rejects(collector.collect(second.options, { ...io,
      history: { previous: { at: first.now, value: { untrusted: true } } } }), z.ZodError);
  });
}

test("pool keeps observed capacities per minute, isolates pools and deduplicates replays", async () => {
  const run = session(pool), { first, second } = histories[pool];
  const cold = await run(first);
  assert.equal(cold.answer.decision, "inconclusive");
  assert.equal(cold.answer.series[0].gaps[0].minute, second.options.readings[0].minute);
  assert.equal((await run(second)).answer.decision, "persistent_observed");
  assert.equal((await run(second)).saved.readings.length, 2);
  const separate = await run(second, ex => { ex.options.pool = "other"; });
  assert.equal(separate.answer.decision, "inconclusive");
  const conflict = await run(second, ex => { ex.options.readings[0].waiting++; });
  assert.equal(conflict.answer.series[0].gaps[0].queue, "conflict");
  const resized = session(pool);
  await resized(first);
  const warm = await resized(second, ex => {
    ex.mock = async call => {
      const { body, headers } = await second.mock(call);
      return { body: [{ ...body[0], max_client_conn: 200 }], headers };
    };
  });
  assert.deepEqual(warm.data.utilization.rows.map(r => r.capacity), [100, 200]);
  assert.equal(warm.answer.decision, "no_persistence_observed");
});

test("pool never fills gaps or resurrects readings outside the last ten completed minutes", async () => {
  const run = session(pool), { first, second } = histories[pool];
  await run(first);
  const later = seconds => run(second, ex => {
    ex.now += seconds;
    ex.options.readings[0].minute += seconds;
  });
  assert.equal((await later(60)).answer.decision, "inconclusive");
  assert.equal((await later(720)).saved.readings.length, 1);
  await assert.rejects(run(second, ex => { ex.now += 720; }), /inconsistent/);
});

test("fleet compares only adjacent periods and rejects revisions, reversal and unbound project refs", async () => {
  const run = session(fleet), { first, second } = histories[fleet];
  const cold = await run(first);
  assert.equal(cold.answer.decision, "partial");
  assert.equal(cold.answer.projects[0].beforeMinor, null);
  assert.equal(cold.answer.projects[0].afterMinor, 12);
  const warm = await run(second);
  assert.equal(warm.answer.decision, "compared");
  assert.equal(warm.answer.projects[0].deltaMinor, 13);
  assert.ok(!JSON.stringify(warm.saved).includes(first.options.projects[0].ref));
  assert.deepEqual((await run(second)).answer, warm.answer);
  await assert.rejects(run(second, ex => { ex.options.after.rows[0].minor++; }), /inconsistent/);
  await assert.rejects(run(first, ex => { ex.now = second.now + 1; }), /inconsistent/);
  await assert.rejects(run(second, ex => { ex.options.after.rows[0].ref = "z".repeat(20); }), z.ZodError);
  const gap = await run(second, ex => {
    ex.now += 120;
    for (const period of [ex.options.after, ex.options.budgets]) {
      period.start += 120;
      period.end += 120;
    }
  });
  assert.equal(gap.answer.decision, "partial");
  assert.equal(gap.answer.projects[0].deltaMinor, null);
  assert.equal(gap.answer.projects[0].overMinor, 5);
});

test("only independent input fields can be supplied as evidence", () => {
  assert.deepEqual(collectors[migration].evidenceFields, ["manifest", "appliedHashes", "negativeReceipt"]);
  assert.deepEqual(collectors[pool].evidenceFields, ["readings", "capacityUnchangedSince"]);
  assert.deepEqual(collectors[fleet].evidenceFields, ["before", "after", "budgets"]);
  const { options } = histories[fleet].first;
  assert.equal(collectors[fleet].config.safeParse({ ...options, before: options.after }).success, false);
  assert.equal(collectors[fleet].config.safeParse({ ...options, rolling: undefined }).success, false);
});
