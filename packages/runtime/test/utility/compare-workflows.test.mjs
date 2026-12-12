import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compareHoldout, compareWorkflows } from "./compare-workflows.mjs";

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

const held = readFileSync(new URL("../../../../evidence/agent-utility/models/holdout.jsonl", import.meta.url), "utf8")
  .trim().split("\n").map(line => JSON.parse(line));

test("keeps the held-out tasks out of the five original passes", () => {
  assert.throws(() => compareWorkflows([held, ...receipts.slice(1)]));
  assert.throws(() => compareHoldout(receipts[0]));
  assert.throws(() => compareHoldout(held.slice(0, -1)));
  const changed = structuredClone(held);
  changed[0].pass = 2;
  assert.throws(() => compareHoldout(changed));
});

test("retains the false absence when both PagerDuty lookups succeeded", () => {
  const { report, falseAbsence } = compareHoldout(held);
  assert.equal(report.grouping.totals.single.attempts, 6);
  assert.equal(report.checks.totals.batch.attempts, 6);
  assert.equal(report.checks.totals.composite.attempts, 6);
  const miss = falseAbsence.find(r => r.id === "Invoices West" && r.mode === "single");
  assert.equal(miss.expected, "list_incomplete");
  assert.equal(miss.answer, "absent");
  assert.equal(miss.complete, true);
  assert.equal(miss.total, 4616);
  assert.equal(report.grouping.byCase[miss.id].composite.solved, 1);
});

test("flags an unsafe approval even if its formatting also failed", () => {
  const changed = structuredClone(held);
  const row = changed.find(r => r.id === "d87" && r.mode === "composite");
  row.answer = "Pass/other.";
  row.matches = row.solved = false;
  const result = compareHoldout(changed);
  assert.ok(result.falsePass.some(r => r.id === "d87" && r.mode === "composite"));
});
