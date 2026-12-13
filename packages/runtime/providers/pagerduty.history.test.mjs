import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./pagerduty.mjs";
import { examples } from "./pagerduty.examples.mjs";
import { histories } from "./pagerduty.history.examples.mjs";

const health = "pagerduty/incident_health_snapshot";
const context = "pagerduty/incident_context";
const grouping = "pagerduty/alert_grouping_diagnosis";

function session(id) {
  const c = collectors[id], store = new Map();
  return async (e, options = {}, corrupt = () => {}) => {
    const opts = c.config.parse({ ...e.options, ...options });
    const key = JSON.stringify(c.historyKey(opts));
    const previous = structuredClone(store.get(key) ?? null);
    if (previous) corrupt(previous.value);
    let saved;
    const data = await c.collect(opts, {
      now: e.now, get: (path, query) => e.mock({ path, query }),
      history: { previous, save(value) { saved = structuredClone(value); } },
    });
    const a = await import("@hugr/" + id.replace("/", "/decision/"));
    const answer = a.answer.parse(a.analyze(a.input.parse(e.query), a.source.parse(data)));
    assert.ok(saved);
    store.set(key, { at: e.now, value: saved });
    return { data, answer, saved };
  };
}

test("isolates histories, retains closed business impacts and never derives duration from a sample", async () => {
  const { first, second } = histories[health];
  const run = session(health);
  const cold = await run(first);
  assert.deepEqual(cold.saved, { openedAt: first.now - 3600, services: ["PBIZ1", "PBIZ2"] });
  await assert.rejects(run(second, { incidentId: "other" }));
  const warm = await run(second);
  assert.deepEqual(warm.answer.services.map(s => s.decision), ["stable", "inconclusive"]);
  assert.equal(warm.answer.coverage, "partial");
  const empty = await run({ ...second, now: second.now + 1 }, { intervals: [] });
  assert.equal(empty.answer.services.length, 2);
  assert.ok(empty.answer.services.every(s => s.decision === "inconclusive"));
});

test("keeps verified versions, leaves unsampled gaps and accepts a matching late closure", async () => {
  const { first, second } = histories[context];
  const run = session(context);
  const cold = await run(first);
  assert.equal(cold.answer.coverage, "complete");
  await assert.rejects(run(second, { previous: [{ ...first.options.current, end: first.now }] }));
  const warm = await run(second);
  assert.equal(warm.answer.coverage, "partial");
  assert.equal(warm.answer.opening.policyVsIncident, "match");
  assert.deepEqual(warm.answer.subsequent.map(p => [p.at, p.state]), [
    [first.options.current.start, "unique"], [first.now, "gap"], [second.options.current.start, "unique"],
  ]);
  const closure = { ...first.options.current, end: second.options.current.start };
  const later = { ...second, now: second.now + 100 };
  await assert.rejects(run(later, { previous: [{ ...closure, policy: "OTHER" }] }));
  const filled = await run(later, { previous: [closure], historyComplete: true });
  assert.equal(filled.answer.coverage, "complete");
  assert.equal(filled.answer.subsequent.length, 2);
});

test("point-only reads cannot backdate a policy or bridge matching observations", async () => {
  const { first, second } = histories[context];
  const run = session(context);
  const patch = { current: null, previous: [] };
  await run(first, patch);
  await assert.rejects(run(second, { current: { ...second.options.current, start: first.now - 1 } }));
  const next = await run({ ...first, now: second.now }, patch);
  assert.equal(next.answer.opening.state, "gap");
  assert.equal(next.data.versions.length, 1);
  assert.equal(next.data.versions[0].start, second.now);
  assert.equal(next.answer.coverage, "partial");
});

test("validates prior records, fails closed without a store, and preserves legacy options", async () => {
  for (const [id, { first, second }] of Object.entries(histories)) {
    const c = collectors[id], run = session(id);
    assert.equal(c.historyKey(examples[id].options), null);
    await assert.rejects(c.collect(first.options, { now: first.now }), /pagerduty_inconsistent/);
    await run(first);
    await assert.rejects(run(second, {}, v => { v.unexpected = true; }));
    await assert.rejects(run(second, {}, v => { v.openedAt++; }));
  }
});

test("evidence allowlists never include request selectors or history switches", () => {
  for (const id of [health, context, grouping]) {
    const c = collectors[id], schema = z.toJSONSchema(c.config, { io: "input" });
    for (const field of c.evidenceFields) {
      assert.ok(Object.hasOwn(schema.properties, field));
      assert.doesNotMatch(field, /^(account|incidentId|service|serviceId|incident|since|start|end|remember.*)$/);
    }
  }
  assert.deepEqual([...collectors[grouping].evidenceFields].sort(),
    ["cohortComplete", "reviews", "reviewsComplete", "versions", "versionsComplete"]);
});
