// Generate a review candidate on stdout. Never rewrite the checked-in contract.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { bindDecisions, sourceSchemas } from "../packages/runtime/src/candidates/operational-decisions.ts";
import { investigate, investigationPlan } from "../packages/runtime/providers/investigations.mjs";
import { providerSchemas } from "../packages/runtime/providers/session.mjs";
import { tasks } from "../packages/runtime/providers/tasks/index.mjs";
import { bindTask } from "../packages/runtime/providers/tasks/bind.mjs";
import { exerciseProvider } from "../packages/runtime/test/exercise-provider.mjs";
import { refundTask } from "../packages/runtime/test/refund-task.mjs";

const read = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const groups = ["aws-metrics", "aws-records", "cloudflare", "pagerduty", "sentry", "stripe", "supabase", "vercel"];

export function fingerprint(value) {
  const json = JSON.stringify(value, (_, item) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(k => [k, item[k]])) : item);
  return createHash("sha256").update(json).digest("hex");
}

function schema(value) {
  assert.equal(value?.type, "object");
  return value;
}

async function questions() {
  const examples = new Map([["stripe/ops_charge_refund_resolver", refundTask]]);
  for (const group of groups) {
    for (const path of [group + ".tasks", "tasks/" + group + ".examples"]) {
      const module = await import("../packages/runtime/providers/" + path + ".mjs");
      for (const [id, task] of Object.entries(module.tasks)) {
        assert(!examples.has(id), id);
        examples.set(id, task);
      }
    }
  }
  const host = providerSchemas();
  const inventory = read("catalog/inventory.json").tools.map(t => t.id).sort();
  assert.equal(inventory.length, 108);
  assert.deepEqual(host.map(s => s.id).sort(), inventory);
  assert.deepEqual([...examples.keys()].sort(), inventory);
  const local = bindDecisions(read("evidence/operational-decisions/sources.json"));
  const sources = new Map(sourceSchemas().map(s => [s.id, s]));
  assert.equal(local.size, 38);
  assert.deepEqual([...sources.keys()].sort(), host.filter(s => !s.kind).map(s => s.id).sort());

  const rows = [];
  for (const entry of host) {
    const { id, kind, modes } = entry;
    const source = sources.get(id);
    const name = source?.name ?? entry.name;
    const data = local.get(name);
    if (!kind) assert.equal(data?.id, id);
    const task = examples.get(id);
    const { input, boundInput, output, annotations, findings } =
      await exerciseProvider(kind ? entry : { id, name }, task, task.expected);
    assert.equal(annotations.readOnlyHint, true);
    assert.equal(annotations.destructiveHint, false);
    const inputs = [schema(input), schema(boundInput)];
    const outputs = [schema(output)];
    if (data) {
      inputs.push(schema(data.descriptor.inputSchema));
      outputs.push(schema(data.descriptor.outputSchema));
    }
    // Vary only the kind literal on validated synthetic evidence. This checks
    // discovery for secondary modes, not their provider access or calculations.
    for (const mode of modes ?? []) {
      if (mode === kind) continue;
      const { descriptor } = bindTask(id, tasks.get(id), { ...findings, kind: mode });
      assert.equal(descriptor.name, name);
      inputs.push(schema(descriptor.inputSchema));
      outputs.push(schema(descriptor.outputSchema));
    }
    rows.push({ id, name, host: fingerprint([entry, source ?? null]),
      input: fingerprint(inputs), output: fingerprint(outputs),
      example: fingerprint(findings) });
  }
  return rows;
}

export async function investigations() {
  const fixture = read("packages/runtime/examples/investigation.json");
  const deny = () => assert.fail("unexpected provider access");
  // The local Cloudflare observation hashes collectedAt into sourceSha256.
  const clock = () => fixture.end * 1000;
  const registry = await investigate(fixture, { env: {}, fetchImpl: deny, run: deny, clock });
  const plan = await investigationPlan(fixture);
  assert.equal(registry.size, 6);
  const rows = [];
  for (const [name, tool] of registry) {
    const { inputSchema, outputSchema, annotations } = tool.descriptor;
    assert.equal(tool.descriptor.name, name);
    assert.equal(annotations.readOnlyHint, true);
    assert.equal(annotations.destructiveHint, false);
    const invoke = args => tool.invoke(args, new AbortController().signal);
    const reports = [];
    for (const detail of ["summary", "evidence"]) {
      const result = await invoke({ detail });
      if (detail === "summary") assert.deepEqual(await invoke({}), result);
      const report = result.structuredContent;
      assert.equal(report?.tool, name);
      assert.equal(report.protocol, "hugr/observation/1");
      assert.equal(report.findings.causality, "not_established");
      reports.push(report);
    }
    assert.deepEqual(await invoke({ detail: "other" }), {
      isError: true, content: [{ type: "text", text: '{"error":"invalid_arguments"}' }],
    });
    rows.push({ id: tool.id, name, input: fingerprint(schema(inputSchema)),
      output: fingerprint(schema(outputSchema)), example: fingerprint(reports) });
  }
  return { plan: fingerprint(plan), investigations: rows };
}

export async function contract() {
  const result = { format: 1, questions: await questions(), ...await investigations() };
  const all = [...result.questions, ...result.investigations];
  assert.equal(new Set(all.map(t => t.name)).size, 114);
  assert.equal(new Set(all.map(t => t.id)).size, 114);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await contract(), null, 2));
}
