import assert from "node:assert/strict";
import test from "node:test";
import { writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalServer } from "../src/server.ts";
import { library, recipeFor, checkout } from "../studio/model.mjs";
import { examples } from "../studio/samples.mjs";
import { planRecipe, readDocument, snapshot } from "./recipes.mjs";
import { liveTemplate } from "./recipe-template.mjs";
const read = (name) => readDocument(join(examples, name + ".json"));
const orders = await read("orders.host"),
  cloud = await read("cloud.host"),
  shop = await read("shop.host");
const payments = {
  stripe: (await read("stripe")).rows,
  abacatepay: (await read("abacatepay")).rows,
};
const rows = await readDocument(join(examples, shop.sources.json.file));
const aws = (await read("focus-aws")).periods.before.records,
  azure = (await read("focus-azure")).periods.after.records;
const offset = Math.floor(Date.now() / 1000) - 3600 - orders.after[1];
const mark = "private-marker";
const headers = [
  "BillingAccountId",
  "ResourceId",
  "ChargeCategory",
  "ChargeClass",
  "ChargePeriodStart",
  "ChargePeriodEnd",
  "BillingCurrency",
  "BilledCost",
];
const csv = (items) =>
  [
    ["extra", ...headers].join(","),
    ...items.map((item) =>
      [
        '"internal, ""value"""',
        ...headers.map((k) =>
          k.startsWith("ChargePeriod")
            ? new Date(item[k] * 1000).toISOString()
            : item[k],
        ),
      ].join(","),
    ),
  ].join("\r\n") + "\r\n";
const card = (provider, id) => payments[provider].find((r) => r.id === id);
function io() {
  const env = {
    STRIPE_SECRET_KEY: mark,
    ABACATEPAY_API_KEY: mark,
    AWS_ACCESS_KEY_ID: "fake",
    AWS_SECRET_ACCESS_KEY: "fake",
    AZURE_STORAGE_ACCESS_TOKEN: mark,
    HUGR_WORK_REST_URL: "https://work.invalid/events",
    HUGR_WORK_REST_TOKEN: mark,
    HUGR_WORK_GRAPHQL_URL: "https://audit.invalid/graphql",
    HUGR_WORK_GRAPHQL_TOKEN: mark,
  };
  const calls = [];
  const mock = {
    env,
    calls,
    aws: csv(aws),
    azure: csv(azure),
    rest: structuredClone(rows),
    graphql: structuredClone(rows),
  };
  mock.run = async (bin, args, options) => {
    calls.push("aws");
    assert.equal(bin, "aws");
    assert.equal(options.env.STRIPE_SECRET_KEY, undefined);
    assert.deepEqual(args.slice(0, 2), ["s3api", "get-object"]);
    assert.equal(
      args[args.indexOf("--expected-bucket-owner") + 1],
      "123456789012",
    );
    assert.ok(args.includes("--version-id=version1"));
    assert.ok(args.includes("bytes=0-1048576"));
    mock.path = args.at(-1);
    await writeFile(mock.path, mock.aws);
    const n = Buffer.byteLength(mock.aws);
    return {
      stdout: JSON.stringify({
        length: n,
        range: "bytes 0-" + (n - 1) + "/" + n,
        version: "version1",
        ...mock.awsMeta,
      }),
    };
  };
  mock.fetchImpl = async (url, init) => {
    calls.push(url.hostname);
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.headers.authorization, "Bearer " + mark);
    const graph = url.host === "audit.invalid";
    assert.equal(init.method, graph ? "POST" : "GET");
    if (mock.status) return new Response(mark, { status: mock.status });
    if (url.host === "api.stripe.com") {
      const row = card("stripe", url.pathname.split("/").at(-1));
      return Response.json({
        ...row,
        created: row.created + offset,
        private: mark,
        ...mock.charge,
      });
    }
    if (url.host === "api.abacatepay.com") {
      assert.equal(url.pathname, "/v2/checkouts/list");
      const row = card("abacatepay", url.searchParams.get("id"));
      return Response.json({
        success: true,
        error: null,
        pagination: { hasMore: false },
        data: [
          {
            ...row,
            createdAt: new Date(
              Date.parse(row.createdAt) + offset * 1000,
            ).toISOString(),
            ...mock.bill,
          },
        ],
      });
    }
    if (url.host === "costs.blob.core.windows.net") {
      assert.equal(url.pathname, "/reports/azure.csv");
      assert.equal(init.headers["if-match"], '"0xABCD"');
      return new Response(mock.azure, {
        headers: {
          etag: '"0xABCD"',
          "content-length": String(Buffer.byteLength(mock.azure)),
          ...mock.azureHeaders,
        },
      });
    }
    const key = graph ? "graphql" : "rest";
    const q = graph
      ? JSON.parse(init.body).variables
      : Object.fromEntries(url.searchParams);
    if (graph)
      assert.match(JSON.parse(init.body).query, /^query CohortEvidence/);
    else assert.equal(url.href.split("?")[0], env.HUGR_WORK_REST_URL);
    assert.equal(q.scope, shop.scope);
    assert.equal(Number(q.start), 0);
    assert.equal(Number(q.end), 120);
    assert.deepEqual(
      graph ? q.cohorts : url.searchParams.getAll("cohorts"),
      shop.cohorts,
    );
    const next = graph ? q.after : q.cursor;
    const page = {
      rows: next ? mock[key].slice(2) : mock[key].slice(0, 2),
      nextCursor: next && !mock.cycle ? null : "page2",
    };
    return Response.json(graph ? { data: { cohortEvidence: page } } : page);
  };
  return mock;
}
function selection(entry) {
  const r = recipeFor(entry);
  const h = liveTemplate(r);
  h.synthetic = false;
  for (const s of Object.values(h.sources)) s.coverage = "complete";
  if (entry.metric === "orders") {
    Object.assign(h, {
      ...structuredClone(orders),
      bindings: h.bindings,
      sources: h.sources,
      scope: "store",
      asOf: "now",
      synthetic: false,
    });
    for (const key of ["before", "after"])
      h[key] = orders[key].map((t) => t + offset);
    for (const row of h.orders) row.created += offset;
  } else if (entry.metric === "cloud") {
    Object.assign(h, {
      ...structuredClone(cloud),
      sources: h.sources,
      bindings: h.bindings,
      synthetic: false,
    });
    for (const [k, s] of Object.entries(h.sources)) {
      s.account = cloud.sources[k].account;
      s.resource = cloud.sources[k].resource;
    }
    h.sources.aws.api = {
      bucket: "reports",
      region: "us-east-1",
      key: "aws.csv",
      versionId: "version1",
      accountId: "123456789012",
    };
    h.sources.azure.api = {
      storageAccount: "costs",
      container: "reports",
      key: "azure.csv",
      etag: "0xABCD",
    };
  } else
    Object.assign(h, {
      scope: shop.scope,
      cohorts: shop.cohorts,
      before: shop.before,
      after: shop.after,
    });
  return [r, h];
}
const pair = (id) => selection(library.find((e) => e.id === id));
const open = ([r, h], deps) => snapshot(r, h, undefined, deps);
const report = async (pair, deps) => {
  const tool = await open(pair, deps);
  return (await tool.invoke({}, new AbortController().signal)).structuredContent
    .findings;
};
test("All seven exported v1 questions collect once per selected provider, with the original answer", async () => {
  for (const entry of library) {
    const [r, h] = selection(entry),
      deps = io();
    const { summary } = planRecipe(r, h);
    assert.equal(summary.collection, "api");
    assert.equal(
      summary.budgetUpperBound.requests,
      { orders: 4, cloud: 2, shop: 8 }[entry.metric],
    );
    assert.equal(summary.budgetUpperBound.chargeMinor, null);
    const f = await report([r, h], deps);
    assert.equal(f.collection.mode, "api");
    assert.equal(f.recipeSha256, summary.recipeSha256);
    assert.equal(f.status, entry.op === "reconcile" ? "equal" : "different");
    assert.equal(
      f.delta,
      entry.op === "reconcile"
        ? 0
        : { orders: 1100, cloud: -24000000, shop: -34 }[entry.metric],
    );
    assert.equal(deps.calls.length, entry.metric === "cloud" ? 2 : 4);
    assert.doesNotMatch(
      JSON.stringify(f),
      /private-marker|ch_A|bill_A|demo-account|demo-resource|\.invalid|version1|internal/,
    );
    if (deps.path) await assert.rejects(access(deps.path), { code: "ENOENT" });
  }
});
test("Generated drafts and mixed file/API sources cannot start a collection", async () => {
  const deps = io();
  for (const entry of [checkout, ...library]) {
    const recipe = recipeFor(entry);
    const draft = liveTemplate(recipe);
    await assert.rejects(open([recipe, draft], deps), /invalid_host/);
  }
  const [r, h] = pair("paid_orders");
  await assert.rejects(snapshot(r, h, examples), /collection_mode_mismatch/);
  await assert.rejects(
    snapshot(r, orders, examples, deps),
    /collection_mode_mismatch/,
  );
  h.sources.stripe.file = "bad.json";
  await assert.rejects(open([r, h], deps), /invalid_host/);
  assert.deepEqual(deps.calls, []);
});
test("Fail preflight before opening any earlier source", async () => {
  for (const [id, name] of [
    ["verified_change", "HUGR_WORK_GRAPHQL_TOKEN"],
    ["cloud_cost", "AZURE_STORAGE_ACCESS_TOKEN"],
    ["verified_orders", "ABACATEPAY_API_KEY"],
  ]) {
    const deps = io();
    delete deps.env[name];
    await assert.rejects(open(pair(id), deps), /not_configured/);
    assert.deepEqual(deps.calls, []);
  }
  const deps = io();
  deps.env.HUGR_WORK_GRAPHQL_URL = deps.env.HUGR_WORK_REST_URL;
  await assert.rejects(open(pair("verified_change"), deps), /same_source/);
  const [r, h] = pair("paid_orders");
  h.orders[1].ids.abacatepay = "wrong";
  await assert.rejects(open([r, h], deps), /invalid_host/);
  assert.deepEqual(deps.calls, []);
});
test("Live comparisons with a single provider read once and reject missing payment proof", async () => {
  const [r, h] = pair("paid_orders");
  h.bindings.after[0] = "stripe";
  delete h.sources.abacatepay;
  const deps = io();
  delete deps.env.ABACATEPAY_API_KEY;
  assert.equal((await report([r, h], deps)).delta, 1100);
  assert.equal(deps.calls.length, 2);
  for (const d of [
    { bill: { status: "PENDING", paidAmount: null } },
    { charge: { amount_refunded: 1 } },
    { bill: { externalId: "wrong" } },
  ]) {
    const f = await report(pair("verified_orders"), Object.assign(io(), d));
    assert.equal(f.status, "inconclusive");
    assert.equal(f.delta, null);
  }
});
test("Conflicting counts, missing cohorts, cyclic pagination and provider errors cannot yield an unqualified change", async () => {
  const deps = io();
  deps.graphql[3].numerator--;
  assert.equal(
    (await report(pair("verified_change"), deps)).status,
    "conflict",
  );
  deps.graphql.pop();
  assert.equal(
    (await report(pair("verified_change"), deps)).status,
    "inconclusive",
  );
  await assert.rejects(
    open(pair("work_change"), Object.assign(io(), { cycle: true })),
    /pagination_cycle/,
  );
  for (const [status, error] of [
    [403, /access_denied/],
    [429, /rate_limited/],
    [500, /upstream_failed/],
  ]) {
    await assert.rejects(
      open(pair("work_change"), Object.assign(io(), { status })),
      error,
    );
  }
});
test("FOCUS rejects stale, truncated, wrong-account, wrong-basis and malformed exports", async () => {
  for (const [data, error] of [
    [{ awsMeta: { version: "other" } }, /scope_mismatch/],
    [{ awsMeta: { range: "bytes 0-100/9999" } }, /incomplete_evidence/],
    [{ azureHeaders: { etag: '"other"' } }, /incomplete_evidence/],
    [{ azureHeaders: { "content-length": "12345" } }, /incomplete_evidence/],
    [{ azureHeaders: { "content-length": "1048577" } }, /response_too_large/],
    [{ aws: csv(aws).replace("aws-demo-account", "other") }, /scope_mismatch/],
    [{ aws: csv(aws).replace("Usage", "Purchase") }, /incompatible_basis/],
    [
      { aws: csv(aws).replace("BilledCost", "EffectiveCost") },
      /invalid_response/,
    ],
    [{ aws: csv(aws).replace("90.00", "90.0000001") }, /invalid_response/],
    [{ aws: csv(aws).replace("USD", "EUR") }, /incompatible_currency/],
    [{ aws: csv([...aws, ...Array(48).fill(aws[0])]) }, /read_limit/],
    [
      { aws: csv([{ ...aws[0], ChargePeriodEnd: cloud.after[1] }]) },
      /window_mismatch/,
    ],
  ]) {
    const deps = Object.assign(io(), data);
    await assert.rejects(open(pair("cloud_cost"), deps), error);
    await assert.rejects(access(deps.path), { code: "ENOENT" });
  }
  const result = await report(
    pair("cloud_cost"),
    Object.assign(io(), { aws: csv([]) }),
  );
  assert.equal(result.status, "inconclusive");
  assert.equal(result.delta, null);
});
test("MCP exposes one frozen v1 question and no refresh or provider arguments", async () => {
  const deps = io(),
    tool = await open(pair("verified_change"), deps);
  const server = createLocalServer(new Map([[tool.descriptor.name, tool]]));
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "v1", version: "1" });
  try {
    await server.connect(b);
    await client.connect(a);
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((x) => x.name),
      ["sq_verified_change"],
    );
    const call = (args) =>
      client.callTool({ name: "sq_verified_change", arguments: args });
    const first = await call({});
    assert.equal(first.structuredContent.findings.delta, -34);
    assert.deepEqual(await call({}), first);
    assert.ok((await call({ endpoint: "x" })).isError);
    assert.equal(deps.calls.length, 4);
  } finally {
    await client.close();
    await server.close();
  }
});
test("Partial HTTP responses and unsupported object selections are blocked", async () => {
  const deps = io();
  deps.fetchImpl = async () =>
    Response.json({ rows, nextCursor: null }, { status: 206 });
  await assert.rejects(open(pair("work_change"), deps), /invalid_response/);
  for (const [key, value] of [
    ["versionId", "null"],
    ["key", "billing/../other.csv"],
    ["accountId", "wrong"],
  ]) {
    const [recipe, host] = pair("cloud_cost");
    host.sources.aws.api[key] = value;
    await assert.rejects(open([recipe, host], deps), /invalid_host/);
  }
  const [r, h] = pair("cloud_cost");
  h.sources.azure.confirmedZero = ["after"];
  await assert.rejects(open([r, h], deps), /invalid_host/);
  assert.deepEqual(deps.calls, []);
});
test("Missing AWS CLI, denied reads and Azure object changes give bounded errors", async () => {
  for (const [error, reason] of [
    [{ code: "ENOENT" }, /not_configured/],
    [{ stderr: "AccessDenied " + mark }, /access_denied/],
    [{ stderr: "NoSuchVersion " + mark }, /not_found/],
  ]) {
    const deps = io();
    deps.run = async () => {
      throw error;
    };
    await assert.rejects(open(pair("cloud_cost"), deps), reason);
    assert.deepEqual(deps.calls, []);
  }
  await assert.rejects(
    open(pair("cloud_cost"), Object.assign(io(), { status: 412 })),
    /scope_mismatch/,
  );
});
