import test from "node:test";
import assert from "node:assert/strict";
import { prepareConnection, CollectionFailure } from "./transport.mjs";
import { collectDecisions } from "./session.mjs";
import { examples } from "./stripe.examples.mjs";

const id = "stripe/ops_charge_refund_resolver";
const { now, options } = examples[id];
const env = { STRIPE_SECRET_KEY: "local_only" };
const signal = new AbortController().signal;
const open = (fetchImpl, extra = {}) =>
  prepareConnection(id, {}, { env, fetchImpl, ...extra })(now, signal);
const code = value => err => err instanceof CollectionFailure && err.message === value;
const ok = () => Response.json({ ok: true });

test("preflight rejects any invalid selection or missing credentials before the first read", async () => {
  let calls = 0;
  const deps = { env, fetchImpl: () => { calls++; return ok(); } };
  const good = { id, options };
  for (const bad of [good, { id: "missing", options }, { ...good, url: "http://invalid" },
    { ...good, connection: { token: "private" } }, { ...good, options: { ...options, extra: 1 } }]) {
    await assert.rejects(collectDecisions({ version: 1, sources: [good, bad] }, deps), code("invalid_config"));
  }
  await assert.rejects(collectDecisions({ version: 1, sources: [good] }, { ...deps, env: {} }), code("not_configured"));
  assert.equal(calls, 0);
});

test("operator-owned endpoints, repeated query parameters and safe credential placement", async () => {
  for (const [provider, name, connection, host] of [
    ["pagerduty", "PAGERDUTY_API_TOKEN", { region: "eu" }, "api.eu.pagerduty.com"],
    ["pagerduty", "PAGERDUTY_API_TOKEN", { region: "us" }, "api.pagerduty.com"],
    ["sentry", "SENTRY_AUTH_TOKEN", { region: "global" }, "sentry.io"],
    ["sentry", "SENTRY_AUTH_TOKEN", { region: "de" }, "de.sentry.io"],
    ["sentry", "SENTRY_AUTH_TOKEN", { region: "us" }, "us.sentry.io"],
    ["stripe", "STRIPE_SECRET_KEY", { connectedAccount: "acct_ABC" }, "api.stripe.com"],
    ["cloudflare", "CLOUDFLARE_API_TOKEN", {}, "api.cloudflare.com"],
    ["supabase", "SUPABASE_ACCESS_TOKEN", {}, "api.supabase.com"],
    ["vercel", "VERCEL_TOKEN", {}, "api.vercel.com"],
  ]) {
    let request;
    const io = await prepareConnection(provider + "/test", connection, {
      env: { [name]: "private" }, fetchImpl: (url, init) => { request = { url, init }; return ok(); },
    })(now, signal);
    const { body } = await io.get("/items", { field: ["x", "a&b"] });
    assert.deepEqual(body, { ok: true });
    assert.equal(request.url.href, "https://" + host + "/items?field=x&field=a%26b");
    const { headers, method, redirect } = request.init;
    assert.equal(headers.authorization, provider === "stripe" ? "Basic " + Buffer.from("private:").toString("base64")
      : provider === "pagerduty" ? "Token token=private" : "Bearer private");
    if (provider === "stripe") assert.equal(headers["stripe-account"], connection.connectedAccount);
    if (provider === "pagerduty") {
      assert.equal(headers.accept, "application/vnd.pagerduty+json;version=2");
      assert.equal(headers["content-type"], "application/json");
    } else assert.equal(headers.accept, "application/json");
    assert.equal(method, "GET");
    assert.equal(redirect, "error");
  }
});

test("no external URL, redirect, embedded query, traversal or service credential in errors", async () => {
  let calls = 0;
  const io = await open(() => { calls++; throw Error("private"); });
  for (const path of ["//example.org", "https://example.org", "/../other", "/%2E%2e/other",
    "/a?b=c", "/a#f", "/a%2fb", "/a%252fb", "/a\\b"]) {
    await assert.rejects(io.get(path), code("invalid_request"));
  }
  assert.equal(calls, 0);
  await assert.rejects(io.get("/valid"), code("upstream_failed"));
});

test("classifies HTTP failures and rejects malformed JSON, invalid UTF-8 and oversized streams", async () => {
  for (const [status, error] of [[302, "upstream_failed"], [401, "access_denied"], [403, "access_denied"],
    [404, "not_found"], [429, "rate_limited"], [503, "upstream_failed"]]) {
    const io = await open(() => new Response("private upstream body", { status }));
    await assert.rejects(io.get("/items"), code(error));
  }
  for (const body of ["", "{", Uint8Array.of(34, 255, 34)]) {
    const io = await open(() => new Response(body));
    await assert.rejects(io.get("/items"), code("invalid_response"));
  }
  const oversized = await open(() => new Response(" ".repeat(2 * 1024 * 1024 + 1)));
  await assert.rejects(oversized.get("/items"), code("response_too_large"));
});

test("no retry on exhaustion, rate limits, or cancelled collection", async () => {
  let calls = 0;
  const io = await open(() => { calls++; return ok(); });
  for (let i = 0; i < 32; i++) await io.get("/page");
  await assert.rejects(io.get("/page"), code("read_limit"));
  const controller = new AbortController();
  const pending = await prepareConnection(id, {}, { env, fetchImpl: (_, init) => {
    calls++;
    controller.abort();
    init.signal.throwIfAborted();
  } })(now, controller.signal);
  await assert.rejects(pending.get("/page"), code("timeout"));
  await assert.rejects(pending.get("/page"), code("timeout"));
  assert.equal(calls, 33);
});

test("AWS pins account before reads, strips process config, bounds CLI operations and arguments", async () => {
  const accountId = "123456789012", region = "eu-west-1";
  const requests = [];
  let account = "999999999999";
  const connect = prepareConnection("aws-rds/db_cost_optimizer", { accountId, region }, {
    env: { AWS_ACCESS_KEY_ID: "id", AWS_SECRET_ACCESS_KEY: "secret", AWS_ENDPOINT_URL: "private",
      AWS_PROFILE: "private", AWS_SESSION_TOKEN: "session", STRIPE_SECRET_KEY: "private" },
    run: async (file, args, opts) => {
      requests.push({ file, args, opts });
      return { stdout: args[0] === "sts" ? JSON.stringify({ Account: account }) : "" };
    },
  });
  await assert.rejects(connect(now, signal), code("scope_mismatch"));
  assert.equal(requests.length, 1);
  account = accountId;
  const io = await connect(now, signal);
  for (const pair of [["lambda", "invalid"], ["iam", "get-role/"], ["--profile", "x"]]) {
    await assert.rejects(io.aws(...pair), code("invalid_request"));
  }
  assert.equal(requests.length, 2);
  assert.deepEqual(await io.aws("lambda", "get-function-concurrency", { FunctionName: "sample" }), {});
  await assert.rejects(io.aws("ce", "get-cost-and-usage", {}), code("invalid_response"));
  for (const { file, args, opts } of requests) {
    assert.equal(file, "aws");
    assert.equal(args[3], args[0] === "ce" ? "us-east-1" : region);
    assert.equal(opts.env.AWS_SESSION_TOKEN, "session");
    assert.equal(opts.env.AWS_CONFIG_FILE, "/dev/null");
    assert(!JSON.stringify(opts.env).includes("private"));
    assert(!JSON.stringify(args).includes("secret"));
    assert.equal(opts.shell, undefined);
    assert(args.includes("--no-paginate"));
  }
});

test("a failed provider operation cannot yield a registry or surface raw payloads", async () => {
  const config = { version: 1, sources: [{ id, options }] };
  for (const [fetchImpl, reason] of [[() => Response.json({ token: "private" }), "invalid_observation"],
    [() => new Response("private", { status: 429 }), "rate_limited"]]) {
    await assert.rejects(collectDecisions(config, { env, fetchImpl, clock: () => now * 1000 }),
      e => code(reason)(e) && e.id === id && !JSON.stringify(e).includes("private"));
  }
});

test("one host session combines multiple sources and never refreshes on a client call", async () => {
  const items = ["stripe/account_capability_inspector", "stripe/cancellation_spike_analysis"]
    .map(key => [key, examples[key]]);
  const config = { version: 1, sources: items.map(([id, sample]) => ({ id, options: sample.options })) };
  let calls = 0;
  const registry = await collectDecisions(config, {
    env, clock: () => now * 1000,
    async fetchImpl(url) {
      calls++;
      const sample = url.pathname.startsWith("/v1/accounts/") ? examples["stripe/account_capability_inspector"]
        : examples["stripe/cancellation_spike_analysis"];
      const { body, headers } = await sample.mock({ path: url.pathname, query: Object.fromEntries(url.searchParams) });
      return Response.json(body, { headers });
    },
  });
  assert.equal(registry.size, 2);
  const startup = calls;
  for (const tool of registry.values()) {
    const result = await tool.invoke(examples[tool.id].query, signal);
    assert(!result.isError);
  }
  assert.equal(calls, startup);
});

test("EC2 inventory reads require verified STS identity and exactly the allowed operation", async () => {
  const accountId = "123456789012", region = "us-west-2";
  const calls = [];
  const open = prepareConnection("aws-ec2/instance_health_triage", { accountId, region }, {
    env: { AWS_ACCESS_KEY_ID: "synthetic", AWS_SECRET_ACCESS_KEY: "synthetic" },
    async run(_, args) {
      calls.push(args.slice(0, 4));
      return { stdout: JSON.stringify(args[0] === "sts" ? { Account: accountId } : { Reservations: [] }) };
    },
  });
  const io = await open(now, signal);
  for (const pair of [["ec2", "describe-images"], ["ec2", "start-instances"], ["ec2x", "describe-instances"]]) {
    await assert.rejects(io.aws(...pair), code("invalid_request"));
  }
  assert.deepEqual(await io.aws("ec2", "describe-instances", { Filters: [{ Name: "tag:Service", Values: ["shop"] }] }),
    { Reservations: [] });
  assert.deepEqual(calls, [
    ["sts", "get-caller-identity", "--region", region], ["ec2", "describe-instances", "--region", region],
  ]);
});

test("only the two reviewed Supabase projections accept a single typed parameter", async () => {
  const { supabaseQueries } = await import("./tasks/supabase-queries.mjs");
  const ref = "a".repeat(20);
  const calls = [];
  const connect = name => prepareConnection("supabase/" + name, {}, {
    env: { SUPABASE_ACCESS_TOKEN: "test_only" },
    fetchImpl: (url, init) => { calls.push({ url, init }); return Response.json([{ observation: {} }]); },
  })(now, signal);
  for (const [tool, projection, value] of [
    ["storage_compliance_snapshot", "storage", "reports"],
    ["session_compromise_assessment", "login", "a232af3d-e2d1-4b64-88cd-0287645a890e"],
  ]) {
    const io = await connect(tool);
    const result = await io.supabaseRead(ref, projection, [value]);
    assert.deepEqual(result.body, [{ observation: {} }]);
    const { url, init } = calls.pop();
    assert.equal(url.href, "https://api.supabase.com/v1/projects/" + ref + "/database/query/read-only");
    assert.equal(init.method, "POST");
    assert.equal(init.headers["content-type"], "application/json");
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    const payload = JSON.parse(init.body);
    assert.deepEqual(payload, { query: supabaseQueries[projection], parameters: [value], disable_statement_timeout: false });
    assert.match(payload.query, /^SELECT /);
    assert.match(payload.query, /\$1::/);
    for (const params of [[], [value, value], [{ value }], ["invalid value"]])
      await assert.rejects(io.supabaseRead(ref, projection, params), code("invalid_request"));
    for (const other of ["storage", "login", "query"].filter(key => key !== projection))
      await assert.rejects(io.supabaseRead(ref, other, [value]), code("invalid_request"));
    await assert.rejects(io.supabaseRead("unknown", projection, [value]), code("invalid_request"));
    assert.equal(calls.length, 0);
  }
  assert.equal((await connect("test")).supabaseRead, undefined);
});

test("Vercel cache reads accept metadata larger than the body cap and share the read budget", async () => {
  const path = "/v8/artifacts/cache_1", query = { teamId: "team_one" };
  let calls = 0;
  const connect = name => prepareConnection("vercel/" + name, {}, {
    env: { VERCEL_TOKEN: "test_only" },
    fetchImpl: (url, init) => {
      calls++;
      assert.equal(init.method, "HEAD");
      assert.equal(url.href, "https://api.vercel.com" + path + "?teamId=team_one");
      assert.equal(init.headers["accept-encoding"], "identity");
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      return new Response(null, { status: calls === 1 ? 404 : 200, headers: { "content-length": "123456789" } });
    },
  })(now, signal);
  const io = await connect("artifact_storage_audit");
  await assert.rejects(io.head(path, query), code("not_found"));
  for (let i = 1; i < 32; i++) assert.equal((await io.head(path, query)).headers.get("content-length"), "123456789");
  await assert.rejects(io.head(path, query), code("read_limit"));
  assert.equal((await connect("test")).head, undefined);
  const fresh = await connect("artifact_storage_audit");
  await assert.rejects(fresh.head("/v8/artifacts", query), code("invalid_request"));
  await assert.rejects(fresh.head(path, {}), code("invalid_request"));
  await assert.rejects(fresh.head(path, { ...query, extra: true }), code("invalid_request"));
  assert.equal(calls, 32);
});
