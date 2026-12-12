// Compare two complete runs on the same model. Never pool different tokenizers.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { summarize } from "./summarize-model.mjs";

export function compareOperator(raw, summary) {
  const [a, ...left] = raw;
  const [b, ...right] = summary;
  assert.equal(a.experiment, "operator");
  assert.equal(a.presentation, undefined);
  assert.equal(b.presentation, "summary");
  const { presentation, ...rest } = b;
  assert.deepEqual(a, rest, "Only presentation may differ in the run configuration");
  const before = summarize(raw).groups["checks/batch"];
  const after = summarize(summary).groups["checks/batch"];
  const pairs = left.map((r, i) => {
    const s = right[i];
    assert.equal(r.id, s.id);
    return { id: r.id, expected: r.expected, raw: r.answer, summary: s.answer,
      outcome: r.solved ? s.solved ? "both" : "lost" : s.solved ? "gained" : "neither",
      rawTokens: r.total, summaryTokens: s.total };
  });
  const both = pairs.filter(p => p.outcome === "both");
  const cost = both.length === 0 ? null : {
    count: both.length,
    rawTokens: both.reduce((n, p) => n + p.rawTokens, 0),
    summaryTokens: both.reduce((n, p) => n + p.summaryTokens, 0),
  };
  return { model: a.model, digest: a.digest, raw: before, summary: after, costOnSharedSuccesses: cost, pairs };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const load = async path => (await readFile(path, "utf8")).trim().split("\n").map(line => JSON.parse(line));
  console.log(JSON.stringify(compareOperator(await load(process.argv[2]), await load(process.argv[3])), null, 2));
}
