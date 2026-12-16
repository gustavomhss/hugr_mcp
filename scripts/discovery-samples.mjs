// Emit only public synthetic records. Never ship test transports or provider selections.
// node packages/runtime/test/provider-tasks.mjs --all | node scripts/discovery-samples.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const read = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url)));
const { questions } = read("catalog/rc-contract.json");
const { tools } = read("catalog/inventory.json");
const { sources } = read("evidence/operational-decisions/sources.json");
const cases = read("evidence/operational-decisions/cases.json");
const lines = readFileSync(0, "utf8").trim().split("\n").map(line => JSON.parse(line));
const byName = new Map(lines.map(row => [row.simulatedTask, row]));
assert.equal(byName.size, 108);
assert.equal(lines.length, byName.size);
assert.deepEqual(questions.map(q => q.id).sort(), tools.map(t => t.id).sort());
assert.equal(questions.length, 108);
assert.equal(sources.length, 38);
const outputs = questions.map(({ id, name, example }) => {
  const { question, requires, findings, kind } = byName.get(name);
  const canonical = JSON.stringify(findings, (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  assert.equal(createHash("sha256").update(canonical).digest("hex"), example, name);
  if (kind) return { id, name, question, requires, arguments: {}, data: findings };
  const { data } = sources.find(source => source.id === id);
  const { query } = cases.find(c => c.id === id && c.name === name);
  return { id, name, question, requires, arguments: query, data };
});
assert(!JSON.stringify(outputs).includes("test_only_not_a_credential"));
console.log("[\n" + outputs.map(row => "  " + JSON.stringify(row)).join(",\n") + "\n]");
