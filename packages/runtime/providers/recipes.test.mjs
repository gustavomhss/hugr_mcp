import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { planRecipe, readDocument, snapshot } from "./recipes.mjs";

const path = fileURLToPath(new URL("../examples/recipes/", import.meta.url));
const recipeFile = join(path, "verified-change.json"),
  hostFile = join(path, "shop.host.json");
const recipe = await readDocument(recipeFile),
  host = await readDocument(hostFile);
const report = async (r, h) => {
  const t = await snapshot(r, h, path);
  const res = await t.invoke({}, new AbortController().signal);
  assert.equal(res.isError, undefined);
  return res.structuredContent.findings;
};

test("author once, reverse both bindings without changing the recipe or answer", async () => {
  const alt = structuredClone(host);
  for (const b of Object.values(alt.bindings))
    b[0] = b[0] === "csv" ? "json" : "csv";
  const a = await report(recipe, host),
    b = await report(recipe, alt);
  assert.equal(a.delta, -34);
  assert.equal(a.status, "different");
  assert.deepEqual(
    a.steps.map((x) => x.status),
    ["equal", "equal", "different"],
  );
  assert.deepEqual(a.steps, b.steps);
  assert.equal(a.recipeSha256, b.recipeSha256);
  assert.notEqual(a.inputs[0].tool, b.inputs[0].tool);
  assert.deepEqual(
    a.analysis.map((x) => [x.beforeRate, x.afterRate, x.fixedMixAfterRate]),
    [
      [0.5, 0.22, 0.5],
      [0.5, 0.22, 0.5],
    ],
  );
  assert.ok(!JSON.stringify(a).includes("cohorts.csv"));
});
test("host preview validates semantics before touching evidence files", async () => {
  const h = structuredClone(host);
  h.sources.csv.file = "/not/a/file";
  assert.equal(planRecipe(recipe, h).summary.reads, 2);
  const invalid = structuredClone(recipe);
  invalid.inputs.recent = "billing.gross_capture.v1";
  await assert.rejects(snapshot(invalid, h, path), {
    code: "capability_mismatch",
  });
  assert.throws(() => planRecipe({ ...recipe, file: "x" }, host), {
    code: "invalid_recipe",
  });
  assert.throws(() => planRecipe({ ...recipe, version: 2 }, host), {
    code: "invalid_recipe",
  });
  assert.throws(
    () =>
      planRecipe(
        { ...recipe, steps: [{ ...recipe.steps[2], left: ["baseline"] }] },
        host,
      ),
    { code: "invalid_recipe" },
  );
  assert.throws(() => planRecipe(recipe, { ...host, after: [61, 121] }));
  h.bindings.audit_baseline = ["csv", "before"];
  assert.throws(() => planRecipe(recipe, h), { code: "same_source" });
});
test("incomplete corroboration suppresses the headline even when the primary counts are complete", async () => {
  const h = structuredClone(host);
  h.sources.json.coverage = "partial";
  const r = await report(recipe, h);
  assert.equal(r.status, "inconclusive");
  assert.equal(r.delta, null);
  assert.equal(r.steps[2].delta, null);
  assert.equal(r.inputs[1].value, 66);
});
test("contradiction, duplicate JSON members and observed zero", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "hu-react-"));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const file = join(tmp, "audit.json");
  const h = structuredClone(host);
  const rows = await readDocument(join(path, h.sources.json.file));
  h.sources.json.file = file;
  rows[3].numerator = 57;
  await writeFile(file, JSON.stringify(rows));
  const res = await report(recipe, h);
  assert.equal(res.status, "conflict");
  assert.equal(res.delta, null);
  assert.equal(res.steps[1].delta, -1);
  assert.equal(res.steps[2].delta, null);
  for (const row of rows) row.numerator = 0;
  await writeFile(file, JSON.stringify(rows));
  delete h.sources.csv;
  delete h.bindings.baseline;
  delete h.bindings.recent;
  const r = await report(
    {
      ...recipe,
      inputs: {
        audit_baseline: "work.completed.v1",
        audit_recent: "work.completed.v1",
      },
      steps: [
        {
          op: "compare",
          left: "audit_baseline",
          right: "audit_recent",
          as: "change",
        },
      ],
    },
    h,
  );
  assert.equal(r.status, "equal");
  assert.equal(r.delta, 0);
  await writeFile(file, '{"id":"a","\\u0069d":"b"}');
  await assert.rejects(readDocument(file), { code: "invalid_response" });
});
test("stdio only exposes the chosen recipe with empty arguments", async () => {
  const client = new Client({ name: "recipes-test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      "--import",
      "tsx",
      "bin/smart-queries.mjs",
      "serve",
      recipeFile,
      hostFile,
    ],
    cwd: fileURLToPath(new URL("../", import.meta.url)),
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((t) => t.name),
      ["sq_verified_change"],
    );
    assert.match(tools[0].description, /Synthetic/);
    const invoke = (name, args) => client.callTool({ name, arguments: args });
    assert.equal(
      (await invoke("sq_verified_change", { file: "ignored" })).isError,
      true,
    );
    assert.equal(
      (await invoke("candidate_csv_cohort_shift", {})).isError,
      true,
    );
    const result = await invoke("sq_verified_change", {});
    assert.equal(result.structuredContent.findings.delta, -34);
    assert.deepEqual(
      result.structuredContent,
      JSON.parse(result.content[0].text),
    );
  } finally {
    await client.close();
  }
});

const orders = await readDocument(join(path, "orders.host.json"));
const orderRecipe = await readDocument(join(path, "paid-orders.json"));
test("portable fully paid BRL order cohort across two explicit MCP adapters", async () => {
  const both = await report(orderRecipe, orders);
  assert.equal(both.unit, "minor");
  assert.equal(both.currency, "BRL");
  assert.equal(both.delta, 1100);
  assert.deepEqual(
    both.inputs.map((i) => i.value),
    [1200, 2300],
  );
  for (const provider of ["stripe", "abacatepay"]) {
    const alt = structuredClone(orders);
    delete alt.sources[provider === "stripe" ? "abacatepay" : "stripe"];
    alt.bindings.before[0] = alt.bindings.after[0] = provider;
    const result = await report(orderRecipe, alt);
    assert.equal(result.recipeSha256, both.recipeSha256);
    assert.equal(result.delta, both.delta);
    assert.ok(
      result.inputs.every(
        (i) => i.tool === "03-commerce/" + provider + "_fully_paid",
      ),
    );
  }
  assert.throws(
    () =>
      planRecipe(orderRecipe, {
        ...orders,
        bindings: { ...orders.bindings, after: ["stripe", "before"] },
        sources: { stripe: orders.sources.stripe },
      }),
    { code: "window_mismatch" },
  );
  const mismatch = {
    ...orderRecipe,
    inputs: { ...orderRecipe.inputs, before: "billing.gross_capture.v1" },
  };
  assert.throws(() => planRecipe(mismatch, orders), {
    code: "capability_mismatch",
  });
});
test("reconciliation checks the entire selection, declines pending and partial captures", async (t) => {
  const tmp = await mkdtemp(join(tmpdir(), "hugr-paid-"));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const r = {
    ...orderRecipe,
    steps: [{ ...orderRecipe.steps[0], op: "reconcile" }],
  };
  const h = structuredClone(orders);
  h.bindings.before[1] = h.bindings.after[1] = "all";
  const matched = await report(r, h);
  assert.equal(matched.status, "equal");
  assert.deepEqual(
    matched.inputs.map((i) => i.value),
    [3500, 3500],
  );
  for (const [provider, patch] of [
    ["stripe", { amount_captured: 600 }],
    ["abacatepay", { paidAmount: null, status: "PENDING" }],
  ]) {
    const selection = structuredClone(h);
    const data = await readDocument(
      join(path, selection.sources[provider].file),
    );
    Object.assign(data.rows[0], patch);
    const file = join(tmp, provider + ".json");
    await writeFile(file, JSON.stringify(data));
    selection.sources[provider].file = file;
    const result = await report(r, selection);
    assert.equal(result.status, "inconclusive");
    assert.equal(result.delta, null);
    assert.equal(
      result.analysis.find((a) => a.tool.includes(provider)).decision,
      "incompatible_payment_semantics",
    );
    data.asOf++;
    await writeFile(file, JSON.stringify(data));
    await assert.rejects(report(r, selection));
  }
});

test("the selection fingerprint follows the commercial population, not vendor-specific keys", () => {
  const plan = (h) => planRecipe(orderRecipe, h).summary.populationSha256;
  const a = plan(orders);
  const h = structuredClone(orders);
  h.orders.reverse();
  h.orders[0].ids.stripe = "ch_alternate";
  assert.equal(plan(h), a);
  h.orders[0].expectedMinor++;
  assert.notEqual(plan(h), a);
  const q = planRecipe(recipe, host);
  assert.notEqual(
    q.summary.populationSha256,
    planRecipe(recipe, { ...host, cohorts: ["slow"] }).summary.populationSha256,
  );
});
