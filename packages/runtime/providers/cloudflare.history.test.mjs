import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { analyze, source, answer } from "@hugr/cloudflare/decision/device_posture_triage";
import { collectors } from "./cloudflare.mjs";
import { examples } from "./cloudflare.examples.mjs";
import { histories } from "./cloudflare.history.examples.mjs";

const id = "cloudflare/device_posture_triage";
const posture = collectors[id];
const { first, second } = histories[id];
async function run(example, previous = null, adjust = () => {}) {
  const raw = structuredClone(example.options);
  adjust(raw);
  const options = posture.config.parse(raw);
  let saved;
  const data = await posture.collect(options, { now: example.now,
    get: (path, query) => example.mock({ path, query }),
    history: { previous, save(value) { saved = { at: example.now, value: structuredClone(value) }; } },
  });
  return { result: answer.parse(analyze(example.query, source.parse(data))), saved };
}

test("Posture accumulates adjacent batches after verifying physical devices and rule", async () => {
  const cold = await run(first);
  assert.equal(cold.result.decision, "inconclusive");
  assert.equal(cold.result.historyCoverage, "partial");
  assert.doesNotMatch(JSON.stringify(cold.saved), /f174e90a|accountId|ruleId|deviceId/);
  const warm = await run(second, cold.saved);
  assert.equal(warm.result.decision, "regressions_observed");
  assert.equal(warm.result.devices[0].previous.at, first.options.through);
  const replay = await run({ ...second, now: second.now + 1 }, warm.saved);
  assert.deepEqual(replay.result, warm.result);
  assert.equal(replay.saved.value.rows.length, 2);
});

test("Gaps and partial evidence cannot establish a pair across the break", async () => {
  const cold = await run(first);
  for (const adjust of [o => o.evaluations.after++, o => { o.evaluations.coverage = "partial"; }]) {
    const next = await run(second, cold.saved, adjust);
    assert.equal(next.result.historyCoverage, "partial");
    assert.equal(next.result.devices[0].previous, null);
    assert.equal(next.result.decision, "inconclusive");
  }
  const partial = await run(first, null, o => { o.evaluations.coverage = "partial"; });
  assert.equal((await run(second, partial.saved)).result.historyCoverage, "partial");
});

test("Overlapping disagreements survive retries and complete batches cannot silently retract retained times", async () => {
  const cold = await run(first);
  const overlap = o => { o.evaluations.after = first.options.evaluations.after; };
  await assert.rejects(run(second, cold.saved, overlap));
  const conflict = await run(second, cold.saved, o => {
    overlap(o);
    o.evaluations.rows.push({ ...first.options.evaluations.rows[0], passed: false });
  });
  assert.equal(conflict.result.devices[0].status, "conflict");
  assert.deepEqual(conflict.result.devices[0].conflictTimes, [first.options.through]);
  const replay = await run({ ...second, now: second.now + 1 }, conflict.saved);
  assert.equal(replay.result.devices[0].status, "conflict");
  assert.equal(replay.saved.value.rows.length, 3);
});

test("Reject stale cutoffs, malformed stored records and invalid evidence windows", async () => {
  const cold = await run(first);
  await assert.rejects(run(second, { ...cold.saved, value: { ...cold.saved.value, raw: "forbidden" } }));
  cold.saved.value.rows[0].device = "outside";
  await assert.rejects(run(second, cold.saved));
  await assert.rejects(run({ ...first, now: second.now + 1 }, (await run(second)).saved));
  await assert.rejects(run(first, null, o => { o.evaluations.after = o.through; }));
  await assert.rejects(run(first, null, o => { o.evaluations.rows[0].at = o.evaluations.after; }));
  await assert.rejects(run(first, null, o => { o.evaluations.rows[0].deviceId = o.ruleId; }));
  await assert.rejects(posture.collect(first.options, { now: first.now }), /Invalid or incomplete/);
});

test("Host imports exclude API selectors and incremental identity is stable only within the verified scope", () => {
  assert.deepEqual(collectors["cloudflare/account_security_investigation"].evidenceFields, ["history"]);
  assert.deepEqual(collectors["cloudflare/sre_alert_investigation"].evidenceFields, ["triggers", "links", "receipts"]);
  assert.deepEqual(posture.evidenceFields, ["through", "rosterCoverage", "evaluations"]);
  assert.equal(posture.historyKey(examples[id].options), null);
  assert.deepEqual(posture.historyKey(first.options), posture.historyKey(second.options));
  assert.notDeepEqual(posture.historyKey(first.options), posture.historyKey({ ...first.options, rule: "another" }));
  assert.doesNotThrow(() => z.toJSONSchema(posture.config, { io: "input" }));
  const changed = structuredClone(first.options);
  changed.evaluations.ruleId = changed.devices[0].deviceId;
  assert.equal(posture.config.safeParse(changed).success, false);
});

test("Posture carries the observed failure run across contiguous batches",async()=>{
  const start=first.options.through;
  function batch(i,previous,edit=()=>{}) {
    const at=start+60*i;
    return run({...second,now:at+1},previous,o=>{
      o.through=at;
      o.evaluations.after=at-60;
      o.evaluations.rows[0].at=at;
      edit(o);
    });
  }
  const pass=await run(first);
  const fail=await batch(1,pass.saved);
  const again=await batch(2,fail.saved);
  const expected={since:start+60,count:2,lastPassAt:start};
  assert.equal(again.result.devices[0].status,"persistent_failure");
  assert.deepEqual(again.result.devices[0].failureRun,expected);
  const third=await batch(3,again.saved);
  assert.deepEqual(third.result.devices[0].failureRun,{...expected,count:3});
  assert.deepEqual((await batch(3,third.saved)).result,third.result);
  const gap=await batch(4,again.saved);
  assert.equal(gap.result.devices[0].failureRun,undefined);
  assert.deepEqual((await batch(5,gap.saved)).result.devices[0].failureRun,{since:start+240,count:2,lastPassAt:null});
  const change=await batch(3,again.saved,o=>{o.evaluations.rows[0].version="two";});
  assert.equal(change.result.devices[0].failureRun,undefined);
  const conflict=await batch(3,again.saved,o=>o.evaluations.rows.push({...o.evaluations.rows[0],passed:true}));
  assert.equal(conflict.result.devices[0].failureRun,undefined);
  const next=await batch(4,conflict.saved);
  assert.deepEqual((await batch(5,next.saved)).result.devices[0].failureRun,{since:start+240,count:2,lastPassAt:null});
  again.saved.value.prefixes[0].at=start+60;
  await assert.rejects(batch(3,again.saved));
});
