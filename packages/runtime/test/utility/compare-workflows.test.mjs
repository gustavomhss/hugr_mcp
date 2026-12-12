import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compareWorkflows } from "./compare-workflows.mjs";

const receipts = [1, 2, 3, 4, 5].map(pass => {
  const file = new URL("../../../../evidence/agent-utility/models/workflows-" + pass + ".jsonl", import.meta.url);
  return readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line));
});

test("pairs the same question within each pass and charges every turn", () => {
  const { report, failures } = compareWorkflows(receipts);
  const rows = receipts.flatMap(r => r.slice(1));
  const totals = Object.values(report).flatMap(r => Object.values(r.totals));
  assert.equal(rows.length, 100);
  assert.equal(totals.length, 5);
  assert.ok(totals.every(t => t.attempts === 20));
  assert.equal(totals.reduce((n, t) => n + t.solved, 0), rows.length - failures.length);
  assert.equal(totals.reduce((n, t) => n + t.total, 0),
    rows.flatMap(r => r.usage).reduce((n, u) => n + u.input + u.output, 0));
  for (const { pairs, totals } of Object.values(report)) {
    for (const p of pairs) {
      assert.equal(p.attempts, 20);
      assert.equal(p.bothSolved + p.gains, totals.composite.solved);
      assert.equal(p.bothSolved + p.losses, totals[p.baseline].solved);
    }
  }
});

test("rejects duplicate passes, missing rows, changed routes, budgets and invented evidence", () => {
  for (const mutate of [
    runs => runs.pop(),
    runs => runs[1] = runs[0],
    runs => runs[2].pop(),
    runs => runs[3][0].options.max_tokens++,
    runs => runs[4][1].routes[0].provider = "Google",
    runs => runs[0][1].routes[0].cost = 1,
    runs => runs[0][1].total++,
    runs => runs[0][1].calls[1].turn = 1,
    runs => runs[0][1].calls[1].name = "get_deployment",
    runs => runs[0][1].calls[0].error = "not_found",
    runs => runs[0][1].coverage.distinct--,
    runs => runs[0][1].answer = "not the observed answer",
  ]) {
    const runs = structuredClone(receipts);
    mutate(runs);
    assert.throws(() => compareWorkflows(runs));
  }
});

test("a wrong final answer remains charged even with all evidence", () => {
  const runs = structuredClone(receipts);
  const item = runs[0][2];
  assert.ok(item.solved && item.mode === "composite");
  const before = compareWorkflows(runs).report.grouping;
  item.answer = "absent";
  item.solved = item.matches = false;
  const after = compareWorkflows(runs).report.grouping;
  assert.equal(after.totals.composite.solved, before.totals.composite.solved - 1);
  assert.equal(after.totals.composite.total, before.totals.composite.total);
  assert.equal(after.pairs[0].sharedCompositeTokens, before.pairs[0].sharedCompositeTokens - item.total);
  assert.equal(after.pairs[0].losses, before.pairs[0].losses + 1);
});
