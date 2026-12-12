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
