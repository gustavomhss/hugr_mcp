// Run from packages/runtime with node --import tsx --test test/utility/compare-operator.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { compareOperator } from "./compare-operator.mjs";

function read(model, mode) {
  const file = new URL("../../../../evidence/agent-utility/models/" + model + "-" + mode + ".jsonl", import.meta.url);
  return readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line));
}

for (const [model, raw, summary, shared] of [
  ["qwen", 0, 2, null],
  ["gemma", 1, 6, { count: 1, rawTokens: 763, summaryTokens: 704 }],
  ["ministral", 0, 0, null],
]) {
  test("reconciles the frozen " + model + " receipts", () => {
    const result = compareOperator(read(model, "raw"), read(model, "summary"));
    assert.equal(result.raw.solved, raw);
    assert.equal(result.summary.solved, summary);
    assert.deepEqual(result.costOnSharedSuccesses, shared);
    assert.equal(result.summary.withheld, model === "ministral" ? 8 : 0);
    assert.equal(result.summary.projections, model === "ministral" ? 0 : 8);
  });
}

test("rejects unpaired runs, altered scores, missing projections and invalid usage", () => {
  const raw = read("gemma", "raw");
  for (const change of [
    run => run[0].digest = "different",
    run => run[0].model = "qwen3:4b-instruct",
    run => run[0].options.num_predict++,
    run => run[0].formatHint = "ministral",
    run => run[1].total++,
    run => run[1].solved = false,
    run => run[1].projections = 0,
    run => run.pop(),
    run => [run[1], run[2]] = [run[2], run[1]],
  ]) {
    const other = read("gemma", "summary");
    change(other);
    assert.throws(() => compareOperator(raw, other));
  }
});

test("keeps protocol diagnostics separate even with the same model and cases", () => {
  const raw = read("ministral-format", "raw");
  const summary = read("ministral-format", "summary");
  assert.equal(compareOperator(raw, summary).summary.noCalls, 8);
  assert.throws(() => compareOperator(read("ministral", "raw"), summary));
});

test("preserves the Muse budget failure before any MCP call", () => {
  const raw = read("muse-128", "raw");
  const summary = read("muse-128", "summary");
  const result = compareOperator(raw, summary);
  for (const arm of [result.raw, result.summary]) {
    assert.equal(arm.noCalls, 8);
    assert.equal(arm.solved, 0);
    assert.equal(arm.withheld, 8);
  }
  for (const r of [...raw.slice(1), ...summary.slice(1)]) assert.equal(r.stop, "length");
  for (const mutate of [
    run => run[1].routes[0].cost = 1,
    run => run[1].routes[0].model = "meta/muse-ember",
    run => run[1].routes[0].reasoningTokens = 129,
    run => run[1].routes.pop(),
  ]) {
    const changed = structuredClone(summary);
    mutate(changed);
    assert.throws(() => compareOperator(raw, changed));
  }
});

test("keeps the hosted model miss in total task costs and separates budgets", () => {
  const raw = read("muse", "raw");
  const summary = read("muse", "summary");
  const result = compareOperator(raw, summary);
  assert.deepEqual(result.costOnSharedSuccesses, { count: 7, rawTokens: 16335, summaryTokens: 15723 });
  assert.deepEqual([result.raw.total, result.summary.total], [18757, 19117]);
  for (const arm of [result.raw, result.summary]) {
    assert.equal(arm.solved, 7);
    assert.equal(arm.displaySolved, 8);
    assert.equal(arm.calls, 8);
    assert.equal(arm.reads, 24);
  }
  assert.equal(result.summary.projections, 8);
  assert.deepEqual(result.pairs.filter(p => p.outcome !== "both").map(p => [p.id, p.raw, p.summary]),
    [["ready_elsewhere", "UNKNOWN/other", "UNKNOWN/other"]]);
  assert.throws(() => compareOperator(read("muse-128", "raw"), summary));
});
