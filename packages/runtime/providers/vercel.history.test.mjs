import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./vercel.mjs";
import { examples } from "./vercel.examples.mjs";
import { histories } from "./vercel.history.examples.mjs";

const canary = "vercel/canary_health_snapshot";
const drain = "vercel/log_drain_health_check";
const sso = "vercel/sso_lockout_diagnosis";
const sandbox = "vercel/sandbox_incident_inspector";

async function run(id, e, previous = null, changes = {}) {
  const c = collectors[id], options = c.config.parse({ ...e.options, ...changes });
  let saved;
  const data = await c.collect(options, {
    now: e.now,
    history: { previous, save(value) { saved = { at: e.now, value }; } },
    get: (path, query) => e.mock({ path, query }),
  });
  const tool = await import("@hugr/" + id.replace("/", "/decision/"));
  const result = tool.answer.parse(tool.analyze(tool.input.parse(e.query), tool.source.parse(data)));
  return { result, saved };
}

for (const [id, { first, second }] of Object.entries(histories)) {
  test(id + " binds identity, checks stored windows and handles exact replays", async () => {
    const c = collectors[id];
    z.toJSONSchema(c.config, { io: "input" });
    assert.deepEqual(c.historyKey(first.options), c.historyKey(second.options));
    assert.equal(c.historyKey(examples[id].options), null);
    assert.notDeepEqual(c.historyKey(first.options), c.historyKey({ ...first.options, teamId: "team_other" }));
    assert.ok(!c.evidenceFields.some(k => k in c.historyKey(first.options)));
    const cold = await run(id, first);
    assert.doesNotMatch(JSON.stringify(cold.saved), /team_demo|uid_example|prj_demo|dpl_|drn_demo|evt_demo/);
    const replay = await run(id, { ...first, now: first.now + 1 }, cold.saved);
    assert.deepEqual(replay.result, cold.result);
    assert.equal(replay.saved.value.windows.length, 1);
    const changed = id === canary ? { end: first.options.end + 1 } : { through: first.options.through + 1 };
    await assert.rejects(run(id, { ...first, now: second.now }, cold.saved, changed));
    const broken = structuredClone(cold.saved);
    broken.value.windows[0].extra = "bad";
    await assert.rejects(run(id, second, broken));
    await assert.rejects(c.collect(first.options, { now: first.now, get: (path, query) => first.mock({ path, query }) }));
  });
}

test("stage volumes accumulate and retain gaps, distinct release rejected", async () => {
  const { first, second } = histories[canary];
  const cold = await run(canary, first);
  assert.equal(cold.result.alignedWindows, 1);
  const warm = await run(canary, second, cold.saved);
  assert.equal(warm.result.canary.requests, 300);
  assert.equal(warm.result.alignedWindows, 2);
  const gap = await run(canary, second, cold.saved, { start: second.options.start + 1 });
  assert.equal(gap.result.comparison, "inconclusive");
  assert.deepEqual(gap.result.reasons, ["coverage_gap"]);
  const drift = structuredClone(cold.saved);
  drift.value.stamp++;
  await assert.rejects(run(canary, second, drift));
});

test("late delivery resolves prior missing event only across covered windows", async () => {
  const { first, second } = histories[drain];
  const cold = await run(drain, first);
  assert.equal(cold.result.decision, "gaps");
  const warm = await run(drain, second, cold.saved);
  assert.equal(warm.result.events[0].status, "late");
  const gap = await run(drain, second, cold.saved, { from: second.options.from + 1 });
  assert.equal(gap.result.events[0].status, "unknown");
  assert.equal(gap.result.decision, "inconclusive");
});

test("membership joins historical changes and never bridges a gap", async () => {
  const { first, second } = histories[sso];
  const cold = await run(sso, first);
  const warm = await run(sso, second, cold.saved);
  assert.equal(warm.result.membershipAtAttempt, "confirmed");
  assert.deepEqual(warm.result.timeline.map(v => v.state), ["confirmed", "absent"]);
  assert.equal((await run(sso, second)).result.attempt, "outside_window");
  const gap = await run(sso, second, cold.saved, { from: second.options.from + 1 });
  assert.equal(gap.result.basis, "partial_history");
});

test("sandbox observations match only fixed attempt aliases", async () => {
  const e = examples[sandbox];
  const [{ id, command, attempt, createdAt, state }] = e.options.commands;
  const options = { commands: [{ id, command, attempt }], observations: [{ attempt, createdAt, state }] };
  assert.deepEqual((await run(sandbox, e, null, options)).result, (await run(sandbox, e)).result);
  assert.ok(!collectors[sandbox].evidenceFields.includes("commands"));
  options.observations[0].attempt = "other";
  await assert.rejects(run(sandbox, e, null, options));
  options.observations[0] = { id, attempt, createdAt, state };
  await assert.rejects(run(sandbox, e, null, options));
});

test("common temporal weights expose a pooled reversal and require both populations in every window", async () => {
  const { first, second } = histories[canary];
  const cold = await run(canary, first, null, {
    canary: { requests: 900, errors: 18 }, stable: { requests: 100, errors: 1 },
  });
  const next = { canary: { requests: 100, errors: 11 }, stable: { requests: 900, errors: 90 } };
  const { result } = await run(canary, second, cold.saved, next);
  assert.deepEqual(result.windows.map(w => w.differencePoints), [1, 1]);
  assert.equal(result.differencePoints, -6.2);
  assert.equal(result.adjustedDifferencePoints, 1);
  assert.equal(result.comparison, "canary_lower");
  assert.equal(result.adjustedComparison, "canary_higher");
  assert.equal(result.reversal, true);
  const weighted = await run(canary, second, cold.saved, { ...next, canary: { requests: 100, errors: 10 } });
  assert.equal(weighted.result.adjustedDifferencePoints, 290 / 350);
  for (const patch of [{ stable: { requests: 0, errors: 0 } }, { trafficComplete: false }, { start: second.options.start + 1 }]) {
    const { result: r } = await run(canary, second, cold.saved, { ...next, ...patch });
    assert.equal(r.adjustedComparison, "inconclusive");
    assert.equal(r.adjustedDifferencePoints, null);
    assert.equal(r.reversal, null);
    if (patch.stable) assert.equal(r.windows[1].differencePoints, null);
  }
});
