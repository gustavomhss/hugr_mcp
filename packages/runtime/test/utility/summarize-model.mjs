// Aggregate one complete run. Validate row identities and score against the frozen key.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { trials } from "./model-tasks.ts";

export function summarize(lines) {
  const [meta, ...rows] = lines;
  assert.equal(meta.trials, trials.length);
  assert.equal(rows.length, trials.length);
  const groups = {};
  for (const [i, row] of rows.entries()) {
    const spec = trials[i];
    assert.deepEqual([row.id, row.mode, row.expected], [spec.id, spec.mode, spec.expected]);
    assert.equal(row.coverage.required, spec.reads.length);
    assert.ok(Number.isSafeInteger(row.coverage.distinct) && row.coverage.distinct >= 0);
    assert.ok(Number.isSafeInteger(row.coverage.reads) && row.coverage.reads >= 0);
    assert.equal(typeof row.complete, "boolean");
    assert.ok(row.coverage.distinct <= row.coverage.required && row.coverage.distinct <= row.coverage.reads);
    const interrupted = row.stop === "timeout";
    const rounds = row.usage.length + Number(interrupted);
    assert.ok(row.calls.length <= 5 && rounds >= 1 && rounds <= 6);
    const matches = row.answer.trim().replace(/\.$/, "").toLowerCase() === spec.expected.toLowerCase();
    assert.equal(row.matches, matches);
    assert.equal(row.solved, matches && row.complete);
    if (row.complete) {
      assert.equal(row.coverage.distinct, spec.reads.length);
      assert.ok(row.calls.length > 0);
    }
    for (const usage of row.usage) {
      assert.ok(Number.isSafeInteger(usage.input) && usage.input > 0);
      assert.ok(Number.isSafeInteger(usage.output) && usage.output >= 0);
      if (usage.cached != null) assert.ok(Number.isSafeInteger(usage.cached) && usage.cached >= 0 && usage.cached <= usage.input);
    }
    if (interrupted) {
      assert.deepEqual([row.input, row.output, row.total, row.answer], [null, null, null, ""]);
    } else {
      for (const k of ["input", "output"]) assert.equal(row[k], row.usage.reduce((n, r) => n + r[k], 0));
      assert.equal(row.total, row.input + row.output);
    }
    const key = ("query" in spec.reads[0] ? "grouping" : "checks") + "/" + spec.mode;
    const g = groups[key] ??= { tasks: 0, matches: 0, complete: 0, solved: 0, noCalls: 0, timeouts: 0, calls: 0, reads: 0,
      rounds: 0, input: 0, cached: 0, output: 0, total: 0 };
    g.tasks++;
    for (const k of ["matches", "complete", "solved"]) g[k] += Number(row[k]);
    g.timeouts += Number(interrupted);
    for (const k of ["input", "output", "total"]) {
      if (interrupted) g[k] = null;
      else if (g[k] !== null) g[k] += row[k];
    }
    if (interrupted) g.cached = null;
    g.noCalls += Number(row.calls.length === 0);
    g.calls += row.calls.length;
    g.reads += row.coverage.reads;
    g.rounds += rounds;
    for (const r of row.usage) {
      if (r.cached == null) g.cached = null;
      else if (g.cached !== null) g.cached += r.cached;
    }
  }
  return { model: meta.model, digest: meta.digest, groups };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = await readFile(process.argv[2], "utf8");
  console.log(JSON.stringify(summarize(data.trim().split("\n").map(line => JSON.parse(line))), null, 2));
}
