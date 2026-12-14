// Linux/macOS archive consumer. No global installation or registry fallback.
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve, delimiter } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { library, recipeFor } from "../studio/model.mjs";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const exec = promisify(execFile);
const preload = new URL("studio-api-preload.mjs", import.meta.url).href;
const workEnv = { HUGR_WORK_REST_URL: "https://studio.invalid/work", HUGR_WORK_REST_TOKEN: "synthetic" };

const cwd = await mkdtemp(join(tmpdir(), "Studio consumer "));
const archive = resolve(process.argv[2]);
const runtime = fileURLToPath(new URL("../", import.meta.url));
const env = {
  HOME: cwd,
  PATH: process.env.PATH.split(delimiter)
    .filter((p) => !p.includes("node_modules"))
    .join(delimiter),
  npm_config_cache: join(cwd, "empty-cache"),
  npm_config_offline: "true",
  npm_config_ignore_scripts: "true",
  npm_config_audit: "false",
  npm_config_fund: "false",
  npm_config_update_notifier: "false",
};
const options = { cwd, env, timeout: 30000 };
const selection = {
  recipe: recipeFor(library.find((e) => e.id === "work_change")),
  host: {
    version: 1,
    synthetic: false,
    scope: "studio",
    asOf: "now",
    before: [0, 60],
    after: [60, 120],
    cohorts: ["demo"],
    sources: { rest: { api: {}, coverage: "complete" } },
    bindings: { before: ["rest", "before"], after: ["rest", "after"] },
  },
};
async function exercise(exe, args, html, extra) {
  const child = spawn(exe, args, {
    cwd,
    env: { ...env, ...extra },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const closed = once(child, "close");
  let url, config;
  try {
    const startup = new Promise((resolve, reject) => {
      let text = "";
      child.stdout.on("data", (bytes) => {
        text += bytes;
        const match = text.match(
          /http:\/\/127\.0\.0\.1:\d+\/#connect=[a-f0-9]{64}/,
        );
        if (match) resolve(new URL(match[0]));
      });
      child.once("exit", () => reject(Error("Studio stopped during launch")));
      child.once("error", reject);
      AbortSignal.timeout(20000).addEventListener(
        "abort",
        () => reject(Error("Studio launch timed out")),
        { once: true },
      );
    });
    url = await startup;
    const page = await fetch(url.origin, { signal: AbortSignal.timeout(5000) });
    assert.equal(page.status, 200);
    assert.equal(page.headers.get("cache-control"), "no-store");
    const content = await page.text();
    assert(content === html, "Studio HTML must match the local source build");
    assert.match(content, /Live data/);
    assert(!content.includes(url.hash.slice(9)));
    const post = async (path, id, data = selection) => {
      const r = await fetch(url.origin + path, {
        method: "POST",
        signal: AbortSignal.timeout(5000),
        headers: {
          origin: url.origin,
          "content-type": "application/json",
          "x-studio-key": url.hash.slice(9),
          ...(id ? { "x-studio-review": id } : {}),
        },
        body: JSON.stringify(data),
      });
      return r.json();
    };
    const review = await post("/review");
    if (!extra) {
      assert.deepEqual(review, { error: "not_configured" });
      const recipe = { ...selection.recipe, id: "personal_demo" };
      const saved = await post("/profiles", null, { action: "save", recipe, host: null });
      return saved.config.mcpServers.personal_demo;
    }
    assert.equal(review.requests, 4);
    const result = await post("/run", review.id);
    assert.equal(result.findings?.collection.mode, "api");
    assert.equal(result.findings?.delta, -17);
    assert.deepEqual(await post("/run", review.id), {
      error: "review_required",
    });
    const again = await post("/review");
    const saved = await post("/profiles", again.id, { action: "save", ...selection });
    assert.deepEqual(await post("/run", again.id), { error: "review_required" });
    assert(!JSON.stringify(saved).includes("HUGR_WORK"));
    const listed = await post("/profiles", null, { action: "list" });
    assert.deepEqual(listed.items.map(item => item.recipe.id), ["personal_demo", "work_change"]);
    const question = JSON.parse(await readFile(join(runtime, "examples/build-stage.json")));
    const custom = await post("/profiles", null, { action: "save", recipe: question, host: null });
    config = { live: saved.config.mcpServers.work_change, custom: custom.config.mcpServers.build_stage };
  } finally {
    // npx starts a shell and a launcher. Stop only this isolated process group.
    if (child.pid)
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch (e) {
        if (e.code !== "ESRCH") throw e;
      }
    await closed;
  }
  await assert.rejects(
    fetch(url.origin, { signal: AbortSignal.timeout(2000) }),
  );
  return config;
}

async function clientSession(config, exercise, extra = {}) {
  const client = new Client({ name: "studio-consumer", version: "1" });
  const transport = new StdioClientTransport({ ...config, env: { ...env, ...extra }, cwd, stderr: "pipe" });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    await exercise(tools.map(t => t.name), async (name, input = {}) => {
      const result = await client.callTool({ name, arguments: input });
      assert(!result.isError, "MCP failed on " + name);
      return result.structuredContent.findings;
    });
  } finally {
    await client.close();
  }
}

async function queryChecks(launcher, sample, { live, custom }) {
  const terminal = async (...args) => JSON.parse((await exec(process.execPath, [launcher, ...args], options)).stdout);
  const catalog = await terminal("--query-catalog");
  assert.equal(catalog.studio.length, 8);
  assert.equal(catalog.compositions.filter(t => t.plan.version === 1).length, 24);
  assert.equal(catalog.compositions.filter(t => t.plan.version === 2).length, 23);
  assert.equal(catalog.compositions.filter(t => t.plan.linked).length, 23);
  assert.equal(catalog.semantic.length, 7);
  assert.equal(catalog.compositions.length, 47);
  assert.equal(new Set(catalog.questions.map(item => item.id)).size, 55);
  assert.deepEqual(catalog.analyses.map(item => item.id),
    ["delivery_recovery", "rollout_exposure", "settlement_reconciliation"]);
  for (const { id, tool } of catalog.analyses) {
    const document = await terminal("--query-example", id);
    const file = join(cwd, id + ".json");
    await writeFile(file, JSON.stringify(document));
    const report = await terminal("--query-execute", file);
    assert.equal(report.analysis, id);
    assert.equal(report.outcome, "observed");
    assert.equal(report.trace.providerReads, 0);
    await clientSession({ command: process.execPath, args: [launcher, "--query-serve", file, report.trace.snapshotSha256] },
      async (names, call) => {
        assert.deepEqual(names, [tool]);
        assert.deepEqual(await call(tool), report);
      });
  }
  assert.equal((await terminal("--query-demo", "checkout_overlap")).synthetic, true);
  assert.deepEqual(await terminal("--query-list"), [
    { id: "build_stage", kind: "composition", requiresSelection: true },
    { id: "personal_demo", live: false }, { id: "work_change", live: true },
  ]);
  // Both Studio processes have stopped. Use the exact copied launcher,
  // supplying the fake provider only to the process that needs it.
  await clientSession(sample, async (names, call) => {
    assert.deepEqual(names, ["sq_personal_demo"]);
    assert.equal((await call(names[0])).synthetic, true);
  });
  await clientSession({ ...live, args: ["--import", preload, ...live.args] }, async (names, call) => {
    assert.deepEqual(names, ["sq_work_change"]);
    const result = await call(names[0]);
    assert.equal(result.synthetic, false);
    assert.equal(result.delta, -17);
  }, workEnv);
  await assert.rejects(exec(process.execPath, [launcher, "--query-serve", "personal_demo", "0".repeat(64)], options),
    e => e.code === 1 && e.stdout === "" && e.stderr.includes("profile_changed"));
  const demo = await terminal("--query-run", "personal_demo");
  assert.equal(demo.synthetic, true);
  const first = await terminal("--query-watch", "personal_demo", "60", "1");
  assert.equal(first.comparison.reason, "first_run");
  const second = await terminal("--query-watch", "personal_demo", "60", "1");
  const history = await terminal("--query-history", "personal_demo");
  assert.equal(history.runs.length, 2);
  assert.equal(history.runs[1].synthetic, true);
  assert.equal(history.runs[1].result.delta, demo.delta);
  assert.equal(second.comparison.changeInDelta, 0);

  const examples = join(runtime, "examples");
  const portable = join(examples, "semantic-orders.json");
  const host = join(examples, "recipes/orders.host.json");
  const pricePlan = await terminal("--query-plan", host, portable);
  const price = await terminal("--query-execute", portable, host);
  assert.equal(price.recipeSha256, pricePlan.recipeSha256);
  assert.equal(price.delta, 1100);
  assert.equal(price.currency, "BRL");
  assert.equal(price.synthetic, true);
  const reviewed = join(examples, "reviewed-build.json");
  const templateName = "release_policy_review";
  const reviewPlan = await terminal("--query-plan", reviewed, templateName);
  assert.equal(reviewPlan.requiredReviews.length, 3);
  assert.deepEqual(reviewPlan.missingReviews, []);
  await clientSession({ command: process.execPath, args: [launcher, "--compose-demand", reviewed, "0"] },
    async (names, call) => {
      const preview = await call("smart_query_plan", { template: templateName });
      assert.equal(preview.planSha256, reviewPlan.planSha256);
      const { result, providerReads } = await call("smart_query_execute", {receipt:preview.receipt});
      assert.equal(providerReads, 0);
      assert.equal(result.linked, true);
      assert.equal(result.outcome, "observed");
      assert.equal(result.hypotheses.length, 2);
    });
  const path = join(cwd, "selection.json");
  await writeFile(path, await readFile(join(runtime, "examples/build-growth.json")));
  const config = { command: process.execPath, args: [launcher, "--compose", path] };
  const question = join(runtime, "examples/build-stage.json");
  const preview = await terminal("--query-plan", path, question);
  assert.equal(preview.maxProviderReads, 0);
  assert.equal(preview.receipt, undefined);
  const answer = await terminal("--query-execute", question, path);
  assert.equal(answer.outcome, "observed");
  assert.equal(answer.planSha256, preview.planSha256);
  await clientSession({ ...custom, args: [...custom.args, path] }, async (names, call) => {
    assert.deepEqual(names, ["sq_build_stage"]);
    assert.equal((await call(names[0])).planSha256, preview.planSha256);
  });
  const watch = await terminal("--query-watch", "build_stage", "60", "1", path);
  assert.equal(watch.synthetic, null);
  assert.deepEqual(watch.result, { status: "observed", planSha256: preview.planSha256 });
  await clientSession({ ...config, args: [launcher, "--compose-demand", path, "0"] }, async (names, call) => {
    assert.deepEqual(names.sort(), ["smart_query_execute", "smart_query_fields", "smart_query_plan", "smart_query_suggest"]);
    const { candidates } = await call("smart_query_suggest", { goal: "build growth" });
    assert.equal(candidates[0].template, "build_growth");
    const proposed = await call("smart_query_plan", { template: candidates[0].template });
    assert.equal(proposed.templatePlan.version, 1);
    const fields = await call("smart_query_fields", { id: "vercel/build_cache_health" });
    assert.equal(fields.fields["rows[].deltaSeconds"], "number");
    const { plan } = JSON.parse(await readFile(question));
    const { receipt, ready } = await call("smart_query_plan", { plan });
    assert(ready && receipt);
    const report = await call("smart_query_execute", { receipt });
    assert.equal(report.providerReads, 0);
    assert.equal(report.result.outcome, "observed");
    assert.equal(report.result.planSha256, preview.planSha256);
  });
  const invalid = join(cwd, "wrong-selection.json");
  await writeFile(invalid, JSON.stringify({ version: 1, sources: [
    { id: "stripe/ops_charge_refund_resolver", options: {} },
  ] }));
  await assert.rejects(exec(process.execPath, [launcher, "--compose", invalid, "build_growth"], options),
    e => e.code === 1 && e.stdout === "" && e.stderr.includes("invalid_config"));
  const template = catalog.compositions.find(t => t.id === "build_growth");
  const request = { plan: template.plan };
  await clientSession(config, async (names, call) => {
    assert(names.includes("smart_query_catalog"));
    assert.equal((await call("smart_query_validate", request)).valid, true);
    assert.equal((await call("smart_query_run", request)).outcome, "observed");
  });
  const file = join(cwd, "request.json");
  await writeFile(file, JSON.stringify(request));
  for (const fixed of [file, template.id]) {
    await clientSession({ ...config, args: [...config.args, fixed] }, async (names, call) => {
      assert.deepEqual(names, ["smart_query_saved"]);
      assert.equal((await call(names[0])).outcome, "observed");
    });
  }
  await clientSession({ ...config, args: [...config.args, question, "--with-details"] }, async (names, call) => {
    assert.deepEqual(names.sort(), ["smart_query_saved", "vercel_artifact_growth_by_label", "vercel_build_stage_regression"]);
    assert.equal((await call("smart_query_saved")).planSha256, preview.planSha256);
    assert.equal((await call("vercel_artifact_growth_by_label")).answer.knownGrowth, 30);
  });
}

try {
  const { stdout: html } = await exec(
    process.execPath,
    ["--import", "tsx", "studio/pack.mjs"],
    { ...options, cwd: runtime },
  );
  await exec(
    "npm",
    [
      "install",
      "--prefix",
      cwd,
      "--offline",
      "--ignore-scripts",
      "--no-save",
      archive,
    ],
    options,
  );
  const installed = join(cwd, "node_modules", "hugr-mcp");
  assert.equal(
    await readFile(join(installed, "lib/studio.html"), "utf8"),
    html,
  );
  const launcher = join(installed, "bin/hugr-mcp.mjs");
  assert.match(
    (await exec("npx", ["hugr-mcp", "--help"], options)).stdout,
    /^  studio  /m,
  );
  await assert.rejects(
    exec(process.execPath, [launcher, "studio", "private-argument"], options),
    (e) =>
      e.code === 1 && e.stdout === "" && !e.stderr.includes("private-argument"),
  );
  const sample = await exercise("npx", ["hugr-mcp", "studio"], html);
  // Only this second process sees the fake transport. It cannot call a network provider.
  const live = await exercise(
    process.execPath,
    ["--import", preload, launcher, "studio"],
    html,
    workEnv,
  );
  await queryChecks(launcher, sample, live);
  console.log(
    JSON.stringify({
      offlineInstall: true,
      npxStudio: true,
      sourceParity: true,
      missingCredentialsBlocked: true,
      simulatedChange: -17,
      reviewConsumed: true,
      persistedMcp: true, agentTemplates: 24, deepTemplates: 15, expandedTemplates: 8, semanticContracts: 7, reviewed: true, demand: true, fixedPlan: true, history: true,
    }),
  );
} finally {
  await rm(cwd, { recursive: true, force: true });
}
