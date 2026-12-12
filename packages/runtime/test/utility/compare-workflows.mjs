// Pair only within a question and pass. A missing or partial receipt is not a zero.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { summarize } from "./summarize-model.mjs";
import { holdout } from "./holdout.ts";
import { workflowOrder } from "./workflows.ts";

function median(items) {
  const sorted = [...items].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function aggregate(rows) {
  const sum = fn => rows.reduce((n, r) => n + fn(r), 0);
  const known = !rows.some(r => r.total === null);
  return {
    attempts: rows.length, solved: sum(r => Number(r.solved)),
    complete: sum(r => Number(r.complete)), calls: sum(r => r.calls.length), reads: sum(r => r.coverage.reads),
    rounds: sum(r => r.usage.length + Number(r.stop === "timeout")),
    medianRounds: median(rows.map(r => r.usage.length + Number(r.stop === "timeout"))),
    input: known ? sum(r => r.input) : null, output: known ? sum(r => r.output) : null,
    total: known ? sum(r => r.total) : null, medianMs: median(rows.map(r => r.elapsedMs)),
    cached: known && rows.every(r => r.usage.every(u => u.cached != null))
      ? sum(r => r.usage.reduce((n, u) => n + u.cached, 0)) : null,
    reasoning: known && rows.every(r => r.routes.every(u => u.reasoningTokens != null))
      ? sum(r => r.routes.reduce((n, u) => n + u.reasoningTokens, 0)) : null,
  };
}

function pairing(rows, baseline) {
  const left = rows.filter(r => r.mode === baseline);
  const paired = left.map(a => {
    const b = rows.find(r => r.id === a.id && r.pass === a.pass && r.mode === "composite");
    assert.ok(b);
    return { a, b };
  });
  const both = paired.filter(({ a, b }) => a.solved && b.solved);
  const direct = both.filter(({ a, b }) => [a, b].every(r => r.coverage.reads === r.coverage.required &&
    r.calls.length === (r.mode === "single" ? r.coverage.required : 1)));
  return {
    baseline, attempts: paired.length, bothSolved: both.length,
    gains: paired.filter(({ a, b }) => !a.solved && b.solved).length,
    losses: paired.filter(({ a, b }) => a.solved && !b.solved).length,
    sharedBaselineTokens: both.reduce((n, { a }) => n + a.total, 0),
    sharedCompositeTokens: both.reduce((n, { b }) => n + b.total, 0),
    cheaperOnSharedSuccesses: both.filter(({ a, b }) => b.total < a.total).length,
    withoutExtraCalls: {
      count: direct.length,
      baselineTokens: direct.reduce((n, { a }) => n + a.total, 0),
      compositeTokens: direct.reduce((n, { b }) => n + b.total, 0),
    },
  };
}

export function compareWorkflows(receipts) {
  assert.equal(receipts.length, 5);
  return compare(receipts, false);
}

export function compareHoldout(receipt) {
  return compare([receipt], true);
}

function compare(receipts, reserved) {
  const rows = receipts.flatMap(([meta, ...results], index) => {
    assert.equal(meta.experiment, reserved ? "holdout" : "workflows");
    assert.equal(meta.pass ?? 1, index + 1);
    summarize([meta, ...results]);
    const trials = reserved ? holdout : workflowOrder(index + 1);
    return results.map((row, i) => ({ ...row, pass: index + 1,
      domain: trials[i].reads[0].path === "/services" ? "grouping" : "checks" }));
  });
  const report = {};
  for (const domain of ["grouping", "checks"]) {
    const subset = rows.filter(r => r.domain === domain);
    const modes = domain === "checks" ? ["single", "batch", "composite"] : ["single", "composite"];
    const byMode = selected => Object.fromEntries(modes.map(mode =>
      [mode, aggregate(selected.filter(r => r.mode === mode))]));
    report[domain] = {
      totals: byMode(subset),
      pairs: modes.slice(0, -1).map(mode => pairing(subset, mode)),
      byPass: receipts.map((_, i) => byMode(subset.filter(r => r.pass === i + 1))),
      byCase: Object.fromEntries([...new Set(subset.map(r => r.id))].map(id =>
        [id, byMode(subset.filter(r => r.id === id))])),
    };
  }
  const failures = rows.filter(r => !r.solved);
  if (!reserved) return { report, failures };
  // Preserve exact scoring. Separately flag dangerous claims even if formatting failed.
  const falsePass = failures.filter(r => !r.expected.startsWith("PASS/") && /^pass\b/i.test(r.answer.trim()));
  const falseAbsence = failures.filter(r => r.expected !== "absent" && /^absent\b/i.test(r.answer.trim()));
  const extraReads = rows.filter(r => r.coverage.reads > r.coverage.required);
  return { report, failures, falsePass, falseAbsence, extraReads };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = process.argv.slice(2);
  const runs = await Promise.all(files.map(async path =>
    (await readFile(path, "utf8")).trim().split("\n").map(line => JSON.parse(line))));
  const result = runs.length === 1 ? compareHoldout(runs[0]) : compareWorkflows(runs);
  console.log(JSON.stringify(result, null, 2));
}
