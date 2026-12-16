import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./supabase.mjs";
import { tasks } from "./supabase.examples.mjs";

const build = "supabase/edge_deploy_readiness", policy = "supabase/jwt_rotation_scope";
const file = (file, c) => ({ file, sha256: c && c.repeat(64) });
async function compare(first, second, change = () => {}) {
  const task = collectors[build], options = structuredClone(tasks[build].options);
  options.first.files = first;
  options.second.files = second;
  change(options);
  return task.answer.parse(await task.collect(task.config.parse(options), {}));
}

test("build payloads distinguish swaps from changed bytes and preserve ambiguous digest multiplicity", async () => {
  const first = [file("B", "b"), file("A", "a"), file("C", "a"), file("D", "a")];
  const second = [file("A", "b"), file("B", "a"), file("D", "a"), file("E", "a")];
  const result = await compare(first, second);
  assert.deepEqual(result.files.map(f => f.file), ["A", "B", "C", "D", "E"]);
  assert.deepEqual(result.payloads, {
    result: "alias_redistribution", gained: 0, lost: 0,
    changes: [{ first: [0, 2], second: [1, 4] }, { first: [1], second: [0] }],
  });
  assert.deepEqual(await compare(first.toReversed(), second.toReversed()), result);
  second[3] = file("E", "b");
  const change = await compare(first, second);
  assert.deepEqual(change.payloads, {
    result: "payload_changed", gained: 1, lost: 1,
    changes: [{ first: [0, 2], second: [1] }, { first: [1], second: [0, 4] }],
  });
  assert.equal((await compare(first, second, o => { o.first.coverage = "partial"; })).payloads, null);
  assert.equal((await compare(first, second, o => { o.second.artifactSha256 = o.first.artifactSha256; })).payloads, null);
  assert.equal((await compare(first, [file("A", null)])).payloads, null);
});

test("policy calendar pools expiry ties and separates inclusive review counts from elapsed seconds", async () => {
  const { now, options } = tasks[policy], task = collectors[policy];
  const rules = ["C", "A", "B", "D", "E", "F", "G"].map((fn, i) => ({
    fn, id: fn.toLowerCase(), verify: true, exceptionUntil: now + [10, 10, 30, 0, 1, 2, 3][i],
  }));
  const rows = rules.slice(0, 6).map(({ fn, id }) => ({
    id, status: fn === "F" ? "REMOVED" : "ACTIVE", verify_jwt: fn === "E",
  }));
  let calls = 0;
  async function review(nextReviewAt) {
    const input = task.config.parse({ ...options, nextReviewAt, policy: { ...options.policy, rules } });
    const answer = await task.collect(input, { now, get: async path => {
      assert.equal(path, "/v1/projects/" + options.ref + "/functions");
      calls++;
      return { body: rows, headers: new Headers() };
    } });
    return task.answer.parse(answer);
  }
  const result = await review(now + 30);
  assert.equal(calls, 1);
  assert.deepEqual(result.review.newDeviations, ["C", "A", "B"]);
  assert.deepEqual(result.exceptionCalendar, {
    addedDeviationSeconds: 40, schedule: [
      { at: now + 10, functions: ["A", "C"], knownDeviations: 3, unresolved: 2 },
      { at: now + 30, functions: ["B"], knownDeviations: 4, unresolved: 2 },
    ],
  });
  assert.equal((await review(now + 10)).exceptionCalendar.addedDeviationSeconds, 0);
  assert.equal((await review()).exceptionCalendar.addedDeviationSeconds, null);
});
