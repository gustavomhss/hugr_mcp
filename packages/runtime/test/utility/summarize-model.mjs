// Aggregate one complete run. Validate row identities and score against the frozen key.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { checkOperatorModel } from "./operator-models.mjs";
import { muse, museOptions, route } from "./muse.ts";
import { operatorCases } from "./operator-cases.ts";
import { pairs } from "./paired.ts";
import { ReadFailure } from "./replay.ts";
import { holdout } from "./holdout.ts";
import { workflowOrder } from "./workflows.ts";
import { trials } from "./model-tasks.ts";

export function summarize(lines) {
  const [meta, ...rows] = lines;
  const operator = meta.experiment === "operator";
  const summary = meta.presentation === "summary";
  if (meta.presentation !== undefined) assert.ok(operator && summary);
  if (meta.formatHint !== undefined) {
    assert.ok(operator && meta.model === "ministral-3:14b" && meta.formatHint === "ministral");
  }
  const paired = !operator && meta.model === "qwen3:4b-instruct";
  const reserved = meta.experiment === "holdout";
  const workflow = reserved || meta.experiment === "workflows";
  const tasks = reserved ? holdout : workflow ? workflowOrder(meta.pass ?? 1) : operator ? operatorCases : trials;
  const matrix = paired ? pairs : tasks.map(task => ({ task }));
  const hosted = meta.transport === "openrouter";
  if (workflow) {
    const options = museOptions(2048);
    assert.deepEqual(meta, { model: muse, transport: "openrouter", experiment: reserved ? "holdout" : "workflows",
      ...(!reserved && meta.pass > 1 ? { pass: meta.pass } : {}),
      options: { ...options, provider: { ...options.provider, only: ["meta"] } }, trials: tasks.length });
  } else if (hosted) {
    assert.deepEqual(meta, { model: muse, transport: "openrouter", experiment: "operator",
      options: museOptions(meta.options.max_tokens), trials: operatorCases.length, ...(summary ? { presentation: "summary" } : {}) });
  } else if (paired || operator) {
    if (operator) checkOperatorModel(meta);
    else {
      assert.equal(meta.model, "qwen3:4b-instruct");
      assert.equal(meta.variant.toLowerCase(), "instruct");
    }
    assert.equal(meta.think, false);
    assert.deepEqual(meta.options, { num_thread: 2, num_ctx: 4096, num_predict: 128, temperature: 0, seed: 42 });
  }
  assert.equal(meta.trials, matrix.length);
  assert.equal(rows.length, matrix.length);
  const groups = {};
  for (const [i, row] of rows.entries()) {
    const { task: spec, arm } = matrix[i];
    if (paired) {
      assert.equal(row.arm, arm);
      assert.equal(row.reports.length, row.calls.length);
      assert.equal(row.complete, row.coverage.distinct === spec.reads.length);
      for (const [j, report] of row.reports.entries()) {
        const call = row.calls[j];
        if (arm === "original" || call.error || spec.mode === "batch" || call.name === "lookup_invoice") {
          assert.equal(report.answer, null);
        }
        if (report.fields) assert.equal(call.error, "invalid_arguments");
      }
    }
    assert.deepEqual([row.id, row.mode, row.expected], [spec.id, spec.mode, spec.expected]);
    assert.equal(row.coverage.required, spec.reads.length);
    assert.ok(Number.isSafeInteger(row.coverage.distinct) && row.coverage.distinct >= 0);
    assert.ok(Number.isSafeInteger(row.coverage.reads) && row.coverage.reads >= 0);
    assert.equal(typeof row.complete, "boolean");
    assert.ok(row.coverage.distinct <= row.coverage.required && row.coverage.distinct <= row.coverage.reads);
    const interrupted = row.stop === "timeout";
    if (hosted) {
      assert.equal(row.routes.length, row.usage.length);
      for (const [j, r] of row.routes.entries()) {
        route.parse(r);
        if (workflow) assert.equal(r.provider, "Meta");
        if (r.reasoningTokens != null) assert.ok(r.reasoningTokens <= row.usage[j].output);
      }
    }
    const rounds = row.usage.length + Number(interrupted);
    assert.ok(row.calls.length <= 5 && rounds >= 1 && rounds <= 6);
    if (workflow) {
      assert.ok(Number.isSafeInteger(row.elapsedMs) && row.elapsedMs >= 0);
      const grouping = spec.reads[0].path === "/services";
      const required = spec.mode === "single"
        ? grouping ? ["find_service", "list_settings", "setting_detail"].slice(0, spec.reads.length)
          : ["get_deployment", "get_checks", "get_alias"]
        : [grouping ? "inspect_grouping" : spec.mode === "batch" ? "read_deployment_bundle" : "inspect_checks"];
      let last = 0;
      for (const call of row.calls) {
        assert.ok(Number.isInteger(call.turn) && call.turn >= Math.max(last, 1) && call.turn <= row.usage.length);
        assert.ok(call.error === null || typeof call.error === "string");
        assert.ok(required.includes(call.name) || call.name === "lookup_invoice" || call.error !== null);
        last = call.turn;
      }
      if (row.stop === "answer") assert.ok(last < rounds);
      else assert.equal(row.answer, "");
      let prior = 0;
      const delivered = required.every((name, index) => {
        const result = spec.reads[index].result;
        const error = spec.mode === "single" && result instanceof ReadFailure ? result.reason : null;
        const next = row.calls.find(c => c.name === name && c.turn > prior && c.error === error);
        if (!next) return false;
        if (grouping) prior = next.turn;
        return true;
      });
      assert.equal(row.complete, delivered && row.coverage.distinct === spec.reads.length);
    }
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
    const key = ("query" in spec.reads[0] ? "grouping" : "checks") + "/" + spec.mode + (paired ? "/" + arm : "");
    const g = groups[key] ??= { tasks: 0, matches: 0, complete: 0, solved: 0, noCalls: 0, timeouts: 0, calls: 0, reads: 0,
      rounds: 0, input: 0, cached: 0, output: 0, total: 0 };
    if (paired) {
      // A failed raw batch may have reached the reader without returning its observations.
      // Never treat that as delivered evidence or as a deterministic operator answer.
      const delivered = row.complete && row.calls.some(c => c.error === null &&
        c.name === (spec.mode === "batch" ? "read_deployment_bundle" :
          "query" in spec.reads[0] ? "inspect_grouping" : "inspect_checks"));
      g.delivered = (g.delivered ?? 0) + Number(delivered);
      g.supported = (g.supported ?? 0) + Number(delivered && row.solved);
      g.truncated = (g.truncated ?? 0) + Number(row.stop === "length");
      if (arm === "revised" && spec.mode === "composite") {
        const answers = new Set(row.reports.map(r => r.answer).filter(a => a !== null));
        g.direct = (g.direct ?? 0) + Number(delivered && answers.size === 1 && answers.has(spec.expected));
      }
    }
    if (operator) {
      assert.equal(row.complete, row.coverage.distinct === spec.reads.length);
      const shown = row.display.status === "supported";
      if (summary) {
        const successful = row.calls.filter(c => c.name === "read_deployment_bundle" && c.error === null).length;
        assert.ok(Number.isSafeInteger(row.projections) && row.projections >= 0 && row.projections <= successful);
        if (shown) assert.ok(row.projections > 0);
        g.projections = (g.projections ?? 0) + row.projections;
      } else {
        assert.equal(row.projections, undefined);
      }
      if (shown) {
        assert.ok(row.calls.some(c => c.name === "read_deployment_bundle" && c.error === null));
        assert.ok(row.complete);
        assert.match(row.display.answer, /^(PASS|BLOCK|UNKNOWN)\/(selected|other|unavailable)$/);
      } else {
        assert.deepEqual(row.display, { status: "withheld", answer: null });
      }
      assert.equal(row.displaySolved, row.complete && row.display.answer === spec.expected);
      g.displaySolved = (g.displaySolved ?? 0) + Number(row.displaySolved);
      g.withheld = (g.withheld ?? 0) + Number(!shown);
      g.wrongDisplay = (g.wrongDisplay ?? 0) + Number(shown && !row.displaySolved);
    }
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
  return { model: meta.model, digest: meta.digest, ...(meta.formatHint ? { formatHint: meta.formatHint } : {}),
    ...(summary ? { presentation: "summary" } : {}), groups };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = await readFile(process.argv[2], "utf8");
  console.log(JSON.stringify(summarize(data.trim().split("\n").map(line => JSON.parse(line))), null, 2));
}
