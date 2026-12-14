import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { planRecipe, readDocument, snapshot } from "./recipes.mjs";
import {
  exampleFromHash,
  exampleHash,
  formatValue,
  library,
  recipeFor,
} from "../studio/model.mjs";

const dir = fileURLToPath(new URL("../examples/recipes/", import.meta.url));
const recipe = await readDocument(join(dir, "cloud-cost.json"));
const host = await readDocument(join(dir, "cloud.host.json"));
const azure = await readDocument(join(dir, "focus-azure.json"));
const entry = exampleFromHash("#recipe=cloud_cost");
const run = async (h) => {
  const tool = await snapshot(recipe, h, dir);
  const r = await tool.invoke({}, new AbortController().signal);
  assert.equal(r.isError, undefined);
  return r.structuredContent.findings;
};
test("Swapping the mapped providers changes the evidence and cost, preserving the recipe", async () => {
  assert.deepEqual(recipeFor(entry), recipe);
  const a = await run(host);
  const b = await run({
    ...host,
    bindings: { before: ["azure", "before"], after: ["aws", "after"] },
  });
  assert.equal(a.recipeSha256, b.recipeSha256);
  assert.equal(a.populationSha256, b.populationSha256);
  assert.equal(a.delta, -24000000);
  assert.equal(b.delta, -1375000);
  assert.notDeepEqual(a.inputs, b.inputs);
  assert.doesNotMatch(
    JSON.stringify(a),
    /demo-account|demo-resource|focus-aws|focus-azure|\.json/,
  );
  assert.equal(formatValue(b.delta, b.unit, b.currency), "−USD 1.375");
  assert.equal(formatValue(1, b.unit, b.currency), "USD 0.000001");
  assert.equal(formatValue(0, b.unit, b.currency), "USD 0.00");
  const changed = structuredClone(host);
  changed.sources.azure.resource = "different";
  assert.notEqual(
    planRecipe(recipe, changed).summary.populationSha256,
    a.populationSha256,
  );
});
test("Only the scoped, empty-input cloud recipe is exposed through MCP", async () => {
  const tool = await snapshot(recipe, host, dir);
  const server = createLocalServer(new Map([[tool.descriptor.name, tool]]));
  const client = new Client({ name: "studio-focus", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(a);
    await client.connect(b);
    assert.deepEqual(
      (await client.listTools()).tools.map((t) => t.name),
      ["sq_cloud_cost"],
    );
    const call = (args) =>
      client.callTool({ name: "sq_cloud_cost", arguments: args });
    assert.equal((await call({})).structuredContent.findings.delta, -24000000);
    assert.equal((await call({ resource: "other" })).isError, true);
  } finally {
    await client.close();
    await server.close();
  }
});
test("Preflight rejects incompatible workloads, dates, roles and reconciliation", () => {
  const plan = (h) => planRecipe(recipe, { ...host, ...h });
  assert.throws(() => plan({ equivalentWorkloadAttested: false }), {
    code: "invalid_host",
  });
  assert.throws(() => plan({ after: [host.after[0], host.after[1] + 1] }), {
    code: "window_mismatch",
  });
  assert.throws(() => planRecipe(recipe, host, host.before[0]), {
    code: "window_mismatch",
  });
  assert.throws(
    () =>
      planRecipe(
        { ...recipe, steps: [{ ...recipe.steps[0], op: "reconcile" }] },
        host,
      ),
    { code: "invalid_step" },
  );
  assert.throws(
    () =>
      plan({
        bindings: { before: ["stripe", "before"], after: ["azure", "after"] },
      }),
    { code: "invalid_host" },
  );
});
test("Normalized exports distinguish partial data, missing periods, confirmed zero and incompatible rows", async (t) => {
  const path = await mkdtemp(join(tmpdir(), "hugr-focus-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  const check = async (mutator, zero = false) => {
    const h = structuredClone(host),
      data = structuredClone(azure);
    mutator(data, data.periods.after, data.periods.after.records[0]);
    h.sources.azure.file = join(path, "azure.json");
    if (zero) h.sources.azure.confirmedZero = ["after"];
    await writeFile(h.sources.azure.file, JSON.stringify(data));
    return run(h);
  };
  const empty = (_, p) => (p.records = []);
  assert.equal((await check(empty)).delta, null);
  assert.equal((await check(empty, true)).delta, -120250000);
  assert.equal((await check((_, p) => (p.coverage = "partial"))).delta, null);
  assert.equal(
    (await check((_, p, r) => (r.BilledCost = "-0.000101"))).inputs[1].value,
    10249899,
  );
  assert.equal((await check((d) => delete d.periods.before)).delta, -24000000);
  await assert.rejects(
    check((d) => delete d.periods.after),
    /missing_period/,
  );
  await assert.rejects(
    check(() => {}, true),
    /conflicting_evidence/,
  );
  await assert.rejects(
    check((d, p) => {
      p.records = [];
      d.account = "other";
    }, true),
    /scope_mismatch/,
  );
  await assert.rejects(
    check((_, p, r) => (r.ResourceId = "other")),
    /scope_mismatch/,
  );
  await assert.rejects(
    check((_, p, r) => (r.BillingCurrency = "EUR")),
    /incompatible_currency/,
  );
  await assert.rejects(
    check((_, p, r) => (r.ChargePeriodEnd = host.after[1] + 1)),
    /incompatible_window/,
  );
  await assert.rejects(
    check((d, p, r) => (r.recordId = d.periods.before.records[0].recordId)),
    /conflicting_evidence/,
  );
  await assert.rejects(
    check((_, p, r) => (r.BilledCost = "0.0000001")),
    /invalid_response/,
  );
  await assert.rejects(
    check((_, p, r) => (r.ChargeCategory = "Tax")),
    /invalid_response/,
  );
});
test("Exchange links encode a known template without custom IDs or bindings", () => {
  for (const item of library) {
    const hash = exampleHash({ ...item, id: "personal", first: "private" });
    assert.equal(hash, "#recipe=" + item.id);
    assert.deepEqual(exampleFromHash(hash), item);
  }
  assert.equal(exampleFromHash("#recipe=cloud_cost&source=unknown"), undefined);
});
