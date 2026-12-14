import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { examples } from "../studio/samples.mjs";
import { planRecipe, readDocument } from "./recipes.mjs";
import { checkoutSnapshot, probeLive } from "./recipe-checkout.mjs";
import { signals, roles } from "./coincidence.mjs";

const recipe = await readDocument(join(examples, "checkout-overlap.json"));
const base = await readDocument(join(examples, "checkout.host.json"));
const now = base.asOf;
const samples = {};
for (const k of roles)
  for (const p of signals[k].providers)
    samples[k + p] = (
      await readDocument(join(examples, "checkout", k + "-" + p + ".json"))
    ).rows;

function selection(mask = 0) {
  const host = structuredClone(base);
  Object.assign(host, { asOf: "now", synthetic: false, scope: "orders" });
  for (const [i, k] of roles.entries()) {
    const provider = signals[k].providers[(mask >> i) & 1];
    const api =
      k === "revenue"
        ? {}
        : {
            vercel: {
              teamId: "team_test",
              projectId: "prj_test",
              deploymentIds: ["dpl_test"],
            },
            github: {
              repository: "owner/repo",
              public: true,
              deploymentIds: ["99"],
            },
            sentry: {
              region: "us",
              organization: "shop",
              projectId: "123",
              transaction: "POST /checkout",
            },
            cloudwatch: {
              namespace: "Service",
              region: "sa-east-1",
              accountId: "123456789012",
              metric: "Latency",
            },
            stripe: { dedicatedCheckoutAttested: true },
            mercadopago: {
              collectorId: "123",
              dedicatedCheckoutAttested: true,
            },
          }[provider];
    host.sources[k] = { provider, coverage: "complete", api };
  }
  return host;
}

const mark = "private-value";
function fake(mutate = () => {}) {
  const calls = [];
  const env = Object.fromEntries(
    [
      "GITHUB_TOKEN",
      "VERCEL_TOKEN",
      "SENTRY_AUTH_TOKEN",
      "MERCADOPAGO_ACCESS_TOKEN",
      "STRIPE_SECRET_KEY",
      "ABACATEPAY_API_KEY",
      "AWS_ACCESS_KEY_ID",
      "AWS_SECRET_ACCESS_KEY",
    ].map((k) => [k, mark]),
  );
  async function run(bin, args, options) {
    const [service, op] = args;
    assert.equal(bin, "aws");
    assert.equal(options.env.GITHUB_TOKEN, undefined);
    calls.push(op);
    if (service === "sts")
      return { stdout: JSON.stringify({ Account: "123456789012" }) };
    assert.equal(op, "get-metric-statistics");
    const query = JSON.parse(args.at(-1));
    assert.deepEqual(query.Dimensions, [
      { Name: "Route", Value: "checkout" },
      { Name: "Environment", Value: "production" },
    ]);
    assert.equal(query.Period, 1);
    const body = { Datapoints: structuredClone(samples.latencycloudwatch) };
    mutate(op, body);
    return { stdout: JSON.stringify(body) };
  }
  async function fetchImpl(url, opts) {
    const { pathname: path, searchParams: q, hostname } = url;
    calls.push(path);
    assert.equal(opts.method, "GET");
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    const headers = {};
    let body;
    if (hostname === "api.github.com") {
      assert.equal(opts.headers.authorization, undefined);
      if (path === "/repos/owner/repo/deployments/99")
        body = { id: 99, sha: "a".repeat(40), environment: "production" };
      else {
        assert.equal(path, "/repos/owner/repo/deployments/99/statuses");
        if (q.get("page") === "1") {
          headers.link = '<https://unused.invalid/wrong>; rel="next"';
          body = [{ ...samples.deploygithub[0], id: 8, state: "waiting" }];
        } else body = [{ ...samples.deploygithub[0], id: 9 }];
      }
    } else {
      assert.equal(opts.headers.authorization, "Bearer " + mark);
      if (hostname === "api.vercel.com") {
        assert.equal(path, "/v13/deployments/dpl_test");
        assert.equal(q.get("teamId"), "team_test");
        body = {
          ...samples.deployvercel[0],
          id: "dpl_test",
          ownerId: "team_test",
          projectId: "prj_test",
        };
        if (q.get("withGitRepoInfo") !== "true") delete body.gitSource;
      } else if (hostname === "us.sentry.io") {
        assert.equal(path, "/api/0/organizations/shop/events/");
        assert.equal(q.get("project"), "123");
        assert.match(q.get("query"), /transaction:"POST \/checkout"/);
        assert.equal(q.get("environment"), "production");
        const data = samples.latencysentry.map((r, i) => ({
          ...r,
          transaction: "POST /checkout",
          environment: "production",
          "span.op": "http.server",
          "transaction.span_id": String(i).padStart(16, "0"),
          timestamp: new Date(r.at * 1000).toISOString(),
        }));
        const next = q.get("cursor");
        headers.link = next
          ? '<https://unused.invalid>; rel="next"; results="false"'
          : '<https://unused.invalid>; rel="next"; results="true"; cursor="next"';
        body = {
          data: next ? data.slice(20) : data.slice(0, 20),
          meta: {
            dataScanned: "full",
            units: { "span.duration": "millisecond" },
          },
        };
      } else if (hostname === "api.mercadopago.com") {
        assert.equal(path, "/v1/payments/search");
        assert.equal(Date.parse(q.get("end_date")), base.after[1] * 1000 - 1);
        const offset = Number(q.get("offset"));
        body = {
          paging: { total: 40, offset },
          results: samples.failuresmercadopago
            .slice(offset, offset + 20)
            .map((r, i) => ({ ...r, id: 1 + i + offset, collector_id: 123 })),
        };
      } else if (hostname === "api.abacatepay.com") {
        assert.equal(path, "/v2/checkouts/list");
        body = {
          success: true,
          error: null,
          pagination: { hasMore: false },
          data: samples.revenueabacatepay.filter((r) => r.id === q.get("id")),
        };
      } else {
        assert.equal(hostname, "api.stripe.com");
        if (path === "/v1/charges") {
          assert.equal(q.get("created[gte]"), String(base.before[0]));
          assert.equal(q.get("created[lt]"), String(base.after[1]));
          const offset = q.get("starting_after") === "ch_19" ? 20 : 0;
          body = {
            object: "list",
            has_more: !offset,
            data: samples.failuresstripe
              .slice(offset, offset + 20)
              .map((r, i) => ({ ...r, id: "ch_" + (offset + i) })),
          };
        } else
          body = samples.revenuestripe.find(
            (r) => path === "/v1/charges/" + r.id,
          );
      }
    }
    const copy = structuredClone(body);
    if (!Array.isArray(copy)) copy.private = mark;
    mutate(path, copy, headers);
    return Response.json(copy, { headers });
  }
  return { env, run, fetchImpl, calls };
}

const open = (host, deps) =>
  checkoutSnapshot(planRecipe(recipe, host, now), undefined, deps);
const invoke = async (tool, args = {}) =>
  tool.invoke(args, new AbortController().signal);
test("All 16 live selections preserve the Studio decision and bind a single read-only snapshot", async () => {
  for (let mask = 0; mask < 16; mask++) {
    const host = selection(mask),
      deps = fake();
    const plan = planRecipe(recipe, host, now);
    assert.equal(plan.summary.collection, "api");
    assert.equal(plan.summary.budgetUpperBound.chargeMinor, null);
    const tool = await open(host, deps);
    const count = deps.calls.length;
    assert.ok(count > 0 && count <= plan.summary.budgetUpperBound.requests);
    const result = await invoke(tool);
    const { findings: f } = result.structuredContent;
    assert.equal(f.status, "coincided");
    assert.deepEqual(f.collection, { mode: "api", asOf: now, ledger: true });
    assert.deepEqual(
      f.checks.map((c) => [c.before, c.after]),
      [
        [120000, 84000],
        [0, 1],
        [180, 720],
        [1, 4],
      ],
    );
    assert.doesNotMatch(
      JSON.stringify(result),
      /private-value|ch_A|bill_A|prj_test|owner\/repo/,
    );
    assert.equal((await invoke(tool, { api: {} })).isError, true);
    assert.deepEqual(await invoke(tool), result);
    assert.equal(deps.calls.length, count);
  }
});
test("API selection and credentials are checked before IO, independent of recipe order", async () => {
  const deps = fake();
  delete deps.env.MERCADOPAGO_ACCESS_TOKEN;
  await assert.rejects(open(selection(), deps), /not_configured/);
  for (const change of [
    (h) => (h.synthetic = true),
    (h) => (h.sources.deploy.file = "x"),
    (h) => (h.sources.deploy.api.url = "x"),
    (h) => (h.sources.failures.api.dedicatedCheckoutAttested = false),
    (h) => (h.ledger.orders[1].ids.stripe = "wrong"),
    (h) => (h.sources.deploy.api.deploymentIds = ["dpl_test", "dpl_test"]),
    (h) => (h.sources.latency.api.transaction = 'x" OR y'),
  ]) {
    const h = selection();
    change(h);
    await assert.rejects(async () => open(h, deps), /invalid_host/);
  }
  assert.equal(deps.calls.length, 0);
  await assert.rejects(
    checkoutSnapshot(planRecipe(recipe, selection(), now), "."),
    /collection_mode_mismatch/,
  );
  await assert.rejects(
    checkoutSnapshot(planRecipe(recipe, base, now), ".", fake()),
    /collection_mode_mismatch/,
  );
  await assert.rejects(probeLive(selection(), fake(), now), /invalid_host/);
  assert.throws(
    () => planRecipe(recipe, selection(4), now + 10800),
    /invalid_window/,
  );
});
test("A single probe needs only that connection and never asserts a correlation", async () => {
  const h = selection(2),
    deps = fake();
  delete h.ledger;
  h.sources = { deploy: h.sources.deploy };
  deps.env = {};
  const result = await probeLive(h, deps, now);
  assert.equal(result.observation.firstAt, h.after[0] + 8);
  assert.equal(result.status, undefined);
  assert.equal(deps.calls.length, 3);
  h.sources.deploy.api.public = false;
  await assert.rejects(probeLive(h, deps, now), /not_configured/);
});
test("No financial ledger is required for a deployment and latency query", async () => {
  const h = selection(),
    r = structuredClone(recipe);
  delete h.ledger;
  for (const key of ["revenue", "failures"]) {
    delete h.sources[key];
    delete r.inputs[key];
  }
  const deps = fake();
  deps.env = { SENTRY_AUTH_TOKEN: mark, VERCEL_TOKEN: mark };
  const tool = await checkoutSnapshot(planRecipe(r, h, now), undefined, deps);
  assert.equal(
    (await invoke(tool)).structuredContent.findings.collection.ledger,
    false,
  );
});
test("Reject scope drift, aggregates, truncated pages and conflicts", async () => {
  for (const [mask, target, mutate, error] of [
    [
      0,
      "/v13/deployments/dpl_test",
      (b) => (b.projectId = "prj_other"),
      /scope_mismatch/,
    ],
    [
      2,
      "/repos/owner/repo/deployments/99",
      (b) => (b.environment = "qa"),
      /scope_mismatch/,
    ],
    [
      0,
      "/v1/payments/search",
      (b) => (b.results[0].collector_id = 999),
      /scope_mismatch/,
    ],
    [0, "/v1/payments/search", (b) => (b.paging.total = 401), /read_limit/],
    [
      0,
      "/api/0/organizations/shop/events/",
      (b) => (b.meta.dataScanned = "partial"),
      /incomplete_sentry/,
    ],
    [
      4,
      "get-metric-statistics",
      (b) => (b.Datapoints[0].SampleCount = 2),
      /invalid_response/,
    ],
    [8, "/v1/charges", (b) => (b.data[0].livemode = true), /scope_mismatch/],
    [
      8,
      "/v1/charges",
      (b) => (b.data[0].id = b.data[1].id),
      /conflicting_evidence/,
    ],
    [
      1,
      "/v2/checkouts/list",
      (b) => (b.pagination.hasMore = true),
      /incomplete_evidence/,
    ],
  ]) {
    const deps = fake((path, b) => {
      if (path === target) mutate(b);
    });
    await assert.rejects(open(selection(mask), deps), error);
  }
});
test("Unresolved attempts, incomplete coverage and refunded revenue block the answer", async () => {
  for (const key of ["failures", "deploy", "revenue"]) {
    const deps = fake((path, b) => {
      if (key === "failures" && path === "/v1/payments/search")
        b.results[0].status = "pending";
      if (key === "revenue" && path === "/v1/charges/ch_A")
        b.amount_refunded = 1;
    });
    const h = selection();
    if (key === "deploy") h.sources.deploy.coverage = "partial";
    const f = (await invoke(await open(h, deps))).structuredContent.findings;
    assert.equal(f.status, "inconclusive");
    assert.equal(f.checks.find((c) => c.key === key).state, "unknown");
  }
});
test("Rolling host freezes both completed intervals at plan time and never mixes explicit bounds", async () => {
  const r = await readDocument(join(examples, "checkout-health.json")),
    h = await readDocument(join(examples, "checkout-health.host.json"));
  h.sources.latency.api.organization = "shop";
  const { summary } = planRecipe(r, h, now);
  assert.equal(summary.after[1], Math.floor(now / 60) * 60 - 120);
  assert.equal(summary.before[0], summary.after[1] - 600);
  assert.throws(
    () => planRecipe(r, { ...h, before: base.before, after: base.after }, now),
    /invalid_host/,
  );
  const tool = await checkoutSnapshot(
    planRecipe(
      r,
      { ...h, live: false, windowMinutes: 2, lagMinutes: 1 },
      base.after[1] + 77,
    ),
    undefined,
    fake(),
  );
  const f = (await invoke(tool)).structuredContent.findings;
  assert.equal(f.status, "coincided");
  assert.deepEqual(f.before, base.before);
  assert.deepEqual(f.after, base.after);
});

test("A full GitHub status page with no Link must not suppress a later success", async () => {
  const h = selection(2);
  const deps = fake((path, rows, headers) => {
    if (!path.endsWith("/statuses") || !headers.link) return;
    delete headers.link;
    rows.splice(
      0,
      1,
      ...Array.from({ length: 100 }, (_, i) => ({ ...rows[0], id: 100 + i })),
    );
  });
  const f = (await invoke(await open(h, deps))).structuredContent.findings;
  assert.equal(f.status, "coincided");
  assert.equal(f.checks.find((x) => x.key === "deploy").after, 1);
});
test("Reject ambiguous GitHub pagination and duplicated non-success statuses", async () => {
  for (const link of [
    '<https://ignored.invalid>; rel="nex"',
    '<a>; rel="next", <b>; rel="next"',
  ]) {
    await assert.rejects(
      open(
        selection(2),
        fake((path, rows, headers) => {
          if (headers.link) headers.link = link;
        }),
      ),
      /incomplete_evidence/,
    );
  }
  await assert.rejects(
    open(
      selection(2),
      fake((path, rows, headers) => {
        if (headers.link) rows.push({ ...rows[0] });
      }),
    ),
    /conflicting_evidence/,
  );
});
test("Missing Vercel revision data cannot confirm a deploy", async () => {
  await assert.rejects(
    open(
      selection(),
      fake((path, body) => {
        if (path.startsWith("/v13/deployments/")) delete body.gitSource;
      }),
    ),
    /incomplete_evidence/,
  );
});
