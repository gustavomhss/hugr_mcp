import test from "node:test";
import assert from "node:assert/strict";
import { startStudio } from "../studio/server.mjs";
import { selection, restoreSelection } from "../studio/selection.mjs";
import { planRecipe, snapshot } from "./recipes.mjs";
import {
  templates,
  metrics,
  recipeFor,
  readRecipe,
  checkout,
} from "../studio/model.mjs";
import { sampleHost, examples } from "../studio/samples.mjs";
import { roles, signals } from "./coincidence.mjs";

const end = Math.floor(Date.now() / 60000) * 60 - 120;
const iso = (t) => new Date(t * 1000).toISOString().slice(0, 19);
const choices = (mask) =>
  Object.fromEntries(
    roles.map((k, i) => [k, signals[k].providers[(mask >> i) & 1]]),
  );
function values() {
  const form = new FormData();
  for (const [k, v] of Object.entries({
    scope: "store",
    end: iso(end),
    minutes: "5",
    cohorts: "slow, fast",
    currency: "USD",
    environment: "production",
    route: "checkout",
    same: "on",
    brl: "on",
    oneTime: "on",
    unadjusted: "on",
    equivalent: "on",
    mode: "test",
    "deploy.github.repository": "owner/repo",
    "deploy.github.deploymentIds": "99, 100",
    "deploy.github.public": "on",
    "deploy.vercel.teamId": "team_test",
    "deploy.vercel.projectId": "prj_test",
    "deploy.vercel.deploymentIds": "dpl_test",
    "latency.sentry.region": "us",
    "latency.sentry.organization": "store",
    "latency.sentry.projectId": "123",
    "latency.sentry.transaction": "POST /checkout",
    "latency.cloudwatch.region": "us-east-1",
    "latency.cloudwatch.accountId": "123456789012",
    "latency.cloudwatch.namespace": "Service",
    "latency.cloudwatch.metric": "Latency",
    "failures.stripe.dedicated": "on",
    "failures.mercadopago.dedicated": "on",
    "failures.mercadopago.collectorId": "123",
    "rest.rest.complete": "on",
    "graphql.graphql.complete": "on",
    "aws.aws.account": "billing",
    "aws.aws.resource": "resource",
    "aws.aws.region": "us-east-1",
    "aws.aws.accountId": "123456789012",
    "aws.aws.bucket": "reports",
    "aws.aws.key": "file.csv",
    "aws.aws.versionId": "current1",
    "azure.azure.account": "billing",
    "azure.azure.resource": "resource",
    "azure.azure.storageAccount": "costs",
    "azure.azure.container": "reports",
    "azure.azure.key": "file.csv",
    "azure.azure.etag": "0xABCD",
  }))
    form.set(k, v);
  for (const i of [1, 2]) {
    form.append("row", String(i));
    for (const [key, value] of Object.entries({
      alias: "ord" + i,
      created: iso(end - 700 + i * 300),
      at: iso(end - 690 + i * 300),
      amount: "100",
      posted: "90",
      stripe: "ch_" + i,
      abacatepay: "bill_" + i,
    }))
      form.set("order." + i + "." + key, value);
  }
  return form;
}
test("Studio maps both binding orders and all 16 checkout provider combinations without altering the recipe", () => {
  for (const t of templates) {
    const [a, b] = metrics[t.metric].sources;
    for (let i = 0; i < (t.metric === "checkout" ? 16 : 4); i++) {
      const c = {
        ...t,
        first: i & 1 ? a : b,
        second: i & 2 ? a : b,
        choices: choices(i),
      };
      if (c.op === "reconcile" && c.first === c.second) continue;
      const host = selection(c, values()),
        recipe = recipeFor(c);
      const reopened = { ...readRecipe(JSON.stringify(recipe)), choices: {} };
      const data = restoreSelection(reopened, host);
      assert.deepEqual(selection(reopened, data), host);
      assert.deepEqual(recipe, recipeFor(t));
      const plan = planRecipe(recipe, host);
      assert.equal(plan.online, true);
      assert.equal(plan.summary.reads, Object.keys(host.sources).length);
      assert.deepEqual(host.before, [end - 600, end - 300]);
      if (t.metric === "orders")
        assert.deepEqual(
          Object.keys(host.orders[0].ids),
          Object.keys(host.sources),
        );
      if (t.metric === "checkout")
        assert.equal(host.ledger.postings[1].order, "ord2");
    }
  }
});
test("Operational checkout subsets work without orders, postings or payment verification", async () => {
  for (const selected of [
    ["latency", "failures"],
    ["deploy", "latency"],
    ["deploy", "failures"],
    ["deploy", "latency", "failures"],
  ]) {
    const c = { ...checkout, selected, choices: choices(15) },
      recipe = recipeFor(c);
    assert.deepEqual(recipeFor(readRecipe(JSON.stringify(recipe))), recipe);
    const host = selection(c, values());
    const reopened = { ...readRecipe(JSON.stringify(recipe)), choices: {} };
    const data = restoreSelection(reopened, host);
    assert.deepEqual(selection(reopened, data), host);
    assert.equal(host.ledger, undefined);
    assert.equal(planRecipe(recipe, host).summary.reads, selected.length);
    const offline = await sampleHost(c);
    assert.equal(offline.ledger, undefined);
    const tool = await snapshot(recipe, offline, examples);
    const response = await tool.invoke({}, new AbortController().signal);
    assert.deepEqual(
      response.structuredContent.findings.checks.map((x) => x.key),
      selected,
    );
  }
});
const question = templates.find((t) => t.id === "verified_change");
const config = { ...question, first: "csv", second: "json" };
const body = { recipe: recipeFor(config), host: selection(config, values()) };
async function session(t, html = "<p>Local</p>", expectedPeriod = 300) {
  const calls = [];
  const secret = "private-secret";
  const { server, url } = await startStudio(html, {
    env: {
      HUGR_WORK_REST_URL: "https://work.invalid/events",
      HUGR_WORK_GRAPHQL_URL: "https://audit.invalid/graphql",
      HUGR_WORK_REST_TOKEN: secret,
      HUGR_WORK_GRAPHQL_TOKEN: secret,
    },
    fetchImpl: async (url, init) => {
      calls.push(url.host);
      assert.equal(init.headers.authorization, "Bearer " + secret);
      const query =
        init.method === "POST"
          ? JSON.parse(init.body).variables
          : Object.fromEntries(url.searchParams);
      const start = Number(query.start),
        period = (Number(query.end) - start) / 2;
      assert.equal(query.scope, "store");
      assert.equal(period, expectedPeriod);
      const rows = ["slow", "fast"].flatMap((cohort) =>
        [0, 1].map((i) => ({
          id: cohort + i,
          scope: "store",
          cohort,
          at: start + i * period,
          numerator: i ? 42 : 59,
          denominator: 100,
        })),
      );
      const page = { rows, nextCursor: null };
      return Response.json(
        init.method === "POST" ? { data: { cohortEvidence: page } } : page,
      );
    },
  });
  t.after(() => server.close());
  const { origin, hash } = new URL(url);
  const post = async (path, input = body, headers = {}) => {
    const res = await fetch(origin + path, {
      method: "POST",
      headers: {
        origin,
        "x-studio-key": hash.slice(9),
        "content-type": "application/json",
        ...headers,
      },
      body: typeof input === "string" ? input : JSON.stringify(input),
    });
    const raw = await res.text();
    assert.doesNotMatch(
      raw,
      /private-secret|work\.invalid|audit\.invalid|private-path/,
    );
    return JSON.parse(raw);
  };
  return { post, calls, origin, url };
}
test("Local review performs no IO and a single approval runs exactly the reviewed question", async (t) => {
  const { post, calls } = await session(t);
  const review = await post("/review");
  assert.equal(review.requests, 8);
  assert.deepEqual(calls, []);
  const headers = { "x-studio-review": review.id };
  const report = await post("/run", body, headers);
  assert.equal(report.findings.delta, -34);
  assert.equal(report.findings.collection.mode, "api");
  assert.equal((await post("/run", body, headers)).error, "review_required");
  assert.deepEqual(calls, ["work.invalid", "audit.invalid"]);
});
test("Reject foreign sessions, unreviewed edits, file selections and private fields without provider reads", async (t) => {
  const { post, calls, origin } = await session(t);
  const page = await fetch(origin);
  assert.equal(await page.text(), "<p>Local</p>");
  assert.equal(page.headers.get("cache-control"), "no-store");
  for (const headers of [
    { origin: "https://foreign.invalid" },
    { "x-studio-key": "" },
    { "content-type": "text/plain" },
  ])
    assert.equal((await post("/review", body, headers)).error, "reconnect");
  const { id } = await post("/review");
  const edited = structuredClone(body);
  edited.host.scope = "other";
  assert.equal(
    (await post("/run", edited, { "x-studio-review": id })).error,
    "review_required",
  );
  edited.host.sources.rest.file = "private-path";
  assert.equal((await post("/review", edited)).error, "invalid_host");
  assert.equal(
    (await post("/review", { ...body, host: await sampleHost(config) })).error,
    "invalid_host",
  );
  assert.ok(
    (
      await post("/review", {
        ...body,
        recipe: { ...body.recipe, scope: "private-path" },
      })
    ).error,
  );
  assert.ok((await post("/review", '{"id":1,"id":2}')).error);
  assert.equal((await post("/review", "x".repeat(65537))).error, "too_large");
  assert.deepEqual(calls, []);
});

// Exercise the bundled form in the hosted Linux browser, with an isolated
// profile and injected provider responses. No provider account is needed.
if (
  (process.env.GITHUB_ACTIONS === "true" && process.platform === "linux") ||
  process.env.HUGR_STUDIO_CHROME
) {
  test("Chrome runs a reviewed query on desktop and mobile", async (t) => {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { bundle } = await import("../studio/bundle.mjs");
    const html = await bundle({ local: true });
    function exercise() {
      const el = (id) => document.getElementById(id);
      function stage(name) {
        document.documentElement.dataset.stage = name;
      }
      const select = (id, v) => {
        el(id).value = v;
        el(id).dispatchEvent(new Event("change", { bubbles: true }));
      };
      stage("launch");
      if (location.hash) throw Error();
      el("liveMode").click();
      stage("orders");
      el("add").click();
      if (document.querySelectorAll(".order").length !== 2) throw Error();
      select("metric", "checkout");
      stage("checkout");
      document.querySelector('input[data-key="revenue"]').click();
      if (el("orders")) throw Error();
      select("source_deploy", "github");
      if (!document.querySelector('[name="deploy.github.repository"]'))
        throw Error();
      select("metric", "cloud");
      stage("cost");
      if (!document.querySelector('[name="azure.azure.etag"]')) throw Error();
      select("metric", "shop");
      el("verify").click();
      el("swap").click();
      stage("work");
      const form = el("selection");
      form.elements.scope.value = "store";
      form.elements.cohorts.value = "slow, fast";
      for (const b of form.querySelectorAll('input[type="checkbox"]'))
        b.click();
      if (!form.checkValidity()) throw Error();
      const observe = new MutationObserver(() => {
        if (el("feedback").className === "problem") {
          stage("problem-" + el("feedback").textContent.slice(0, 100));
          observe.disconnect();
          return;
        }
        if (!el("run").hidden) {
          stage("run");
          el("run").click();
        } else if (!el("report").hidden) {
          observe.disconnect();
          stage("report");
          if (!el("report").textContent.includes("Change · -34")) throw Error();
          el("edit").click();
          if (document.documentElement.scrollWidth > innerWidth + 1) {
            stage("overflow");
            return;
          }
          el("demoMode").click();
          if (el("selection") || el("previewPane").hidden) throw Error();
          stage("passed");
        }
      });
      observe.observe(el("livePane"), {
        subtree: true,
        childList: true,
        attributes: true,
      });
      stage("review");
      el("check").click();
    }
    const { url, calls } = await session(
      t,
      html + "<script>(" + exercise.toString() + ")()</script>",
      86400,
    );
    for (const width of [1280, 390]) {
      const dir = await mkdtemp(join(tmpdir(), "studio-browser-"));
      t.after(() => rm(dir, { recursive: true, force: true }));
      const { stdout } = await promisify(execFile)(
        process.env.HUGR_STUDIO_CHROME || "google-chrome",
        [
          "--headless",
          "--disable-background-networking",
          "--no-first-run",
          "--disable-dev-shm-usage",
          "--user-data-dir=" + dir,
          "--window-size=" + width + ",850",
          "--virtual-time-budget=10000",
          "--dump-dom",
          url,
        ],
        { timeout: 45000, maxBuffer: 1024 * 1024 },
      );
      assert.equal(
        stdout.match(/<html[^>]*data-stage="([^"]+)"/)?.[1],
        "passed",
        "Studio viewport " +
          width +
          " · " +
          stdout.match(/<html[^>]*data-stage="([^"]+)"/)?.[1],
      );
    }
    assert.deepEqual(calls, [
      "audit.invalid",
      "work.invalid",
      "audit.invalid",
      "work.invalid",
    ]);
  });
}
