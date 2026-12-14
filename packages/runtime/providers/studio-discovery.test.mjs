import assert from "node:assert/strict";
import test from "node:test";
import { discover } from "../studio/discovery.mjs";
import { startStudio } from "../studio/server.mjs";

const env = {
  GITHUB_TOKEN: "fake-github",
  VERCEL_TOKEN: "fake-vercel",
  SENTRY_AUTH_TOKEN: "fake-sentry",
  STRIPE_SECRET_KEY: "fake-stripe",
};
const gh = {
  kind: "github-deployments",
  public: true,
  repository: "org/app",
  environment: "prod",
};
const deployment = {
  id: 123,
  repository_url: "https://api.github.com/repos/org/app",
  environment: "prod",
  created_at: "2026-01-02T03:04:05Z",
  description: "not exposed",
};
const vercel = {
  kind: "vercel-deployments",
  teamId: "team_1",
  projectId: "prj_1",
  environment: "production",
};
const sentry = { kind: "sentry-projects", region: "de", organization: "shop" };
const stripe = {
  kind: "stripe-orders",
  live: false,
  orders: [
    { alias: "first", created: 1234567, amount: 1200 },
    { alias: "second", created: 1234578, amount: 1600 },
  ],
};
const charge = {
  object: "charge",
  id: "ch_1",
  created: 1234567,
  currency: "brl",
  amount: 1200,
  amount_captured: 1200,
  amount_refunded: 0,
  livemode: false,
  captured: true,
  paid: true,
  disputed: false,
  status: "succeeded",
  metadata: { order_alias: "first", unrelated: "not exposed" },
};
const charges = (...data) => ({
  object: "search_result",
  has_more: true,
  data,
});
function host(response) {
  const calls = [];
  return {
    calls,
    env,
    async fetchImpl(url, init) {
      calls.push({ url, init });
      return response instanceof Response ? response : Response.json(response);
    },
  };
}

test("GitHub returns suggestions through the protected loopback route, never follows Link or sends a public token", async (t) => {
  const deps = host(
    Response.json([deployment], {
      headers: { Link: '<https://example.invalid/>; rel="next"' },
    }),
  );
  const { url, server } = await startStudio("test", deps);
  t.after(() => server.close());
  const { origin, hash } = new URL(url);
  const post = (key) =>
    fetch(origin + "/discover", {
      method: "POST",
      body: JSON.stringify(gh),
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        "X-Studio-Key": key,
      },
    });
  assert.equal((await post("invalid")).status, 403);
  assert.equal(deps.calls.length, 0);
  const res = await post(hash.slice("#connect=".length));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    coverage: "suggestions_only",
    candidates: [{ id: "123", label: "2026-01-02 03:04:05 UTC" }],
  });
  assert.equal(deps.calls.length, 1);
  const [{ url: target, init }] = deps.calls;
  assert.equal(
    target.href,
    "https://api.github.com/repos/org/app/deployments?environment=prod&per_page=20",
  );
  assert.equal(init.headers.authorization, undefined);
  assert.equal(init.method, "GET");
  assert.equal(init.redirect, "error");
  assert.equal(init.credentials, "omit");
  const privateHost = host([]);
  assert.deepEqual(
    (await discover({ ...gh, public: false }, privateHost)).candidates,
    [],
  );
  assert.equal(
    privateHost.calls[0].init.headers.authorization,
    "Bearer fake-github",
  );
});

test("Vercel and Sentry keep selections in the requested team or organization", async () => {
  const projects = { kind: "vercel-projects", teamId: "team_1" };
  const project = { accountId: "team_1", id: "prj_1", name: "store" };
  const deps = host({ projects: [project] });
  assert.deepEqual((await discover(projects, deps)).candidates, [
    { id: "prj_1", label: "store" },
  ]);
  assert.equal(
    deps.calls[0].url.href,
    "https://api.vercel.com/v10/projects?teamId=team_1&limit=20",
  );
  const row = {
    uid: "dpl_A",
    created: "1609492210000",
    target: "production",
    projectId: "prj_1",
  };
  const deployments = host({ deployments: [row], pagination: { next: 1 } });
  assert.equal((await discover(vercel, deployments)).candidates[0].id, "dpl_A");
  assert.equal(
    deployments.calls[0].url.href,
    "https://api.vercel.com/v7/deployments?teamId=team_1&projectId=prj_1&target=production&limit=20",
  );
  await assert.rejects(
    discover(vercel, host({ deployments: [{ ...row, projectId: "prj_2" }] })),
    /scope_mismatch/,
  );
  await assert.rejects(
    discover({ ...projects, teamId: "team_2" }, deps),
    /scope_mismatch/,
  );
  const sentryDeps = host([{ id: "123", slug: "web", extra: "private" }]);
  assert.deepEqual((await discover(sentry, sentryDeps)).candidates, [
    { id: "123", label: "web" },
  ]);
  assert.equal(
    sentryDeps.calls[0].url.href,
    "https://de.sentry.io/api/0/organizations/shop/projects/",
  );
});

test("Stripe Search suggests only operator-selected, captured BRL charges at the independently entered time and price", async () => {
  const deps = host(charges(charge));
  assert.deepEqual(await discover(stripe, deps), {
    candidates: [{ id: "ch_1", label: "first" }],
    coverage: "suggestions_only",
  });
  const [{ url }] = deps.calls;
  assert.equal(
    url.origin + url.pathname,
    "https://api.stripe.com/v1/charges/search",
  );
  assert.equal(
    url.searchParams.get("query"),
    "metadata['order_alias']:'first' OR metadata['order_alias']:'second'",
  );
  for (const changes of [
    { amount_captured: 1 },
    { currency: "usd" },
    { created: 1 },
    { amount_refunded: 1 },
  ])
    assert.deepEqual(
      (await discover(stripe, host(charges({ ...charge, ...changes }))))
        .candidates,
      [],
    );
  await assert.rejects(
    discover(stripe, host(charges({ ...charge, livemode: true }))),
    /scope_mismatch/,
  );
  await assert.rejects(
    discover(
      stripe,
      host(charges({ ...charge, metadata: { order_alias: "other" } })),
    ),
    /scope_mismatch/,
  );
});

test("Reject bad scope and extra arguments before IO, fail closed on malformed pages", async () => {
  const deps = host([]);
  for (const input of [
    { ...gh, repository: "../x" },
    { ...sentry, region: "eu" },
    { ...vercel, teamId: "" },
    { ...gh, url: "https://example.invalid/" },
    { ...stripe, orders: [{ ...stripe.orders[0], alias: "' OR *" }] },
  ])
    await assert.rejects(discover(input, deps), /invalid_config/);
  assert.equal(deps.calls.length, 0);
  await assert.rejects(
    discover(gh, host([deployment, deployment])),
    /invalid_response/,
  );
  await assert.rejects(
    discover(gh, host([{ ...deployment, repository_url: "wrong" }])),
    /scope_mismatch/,
  );
  await assert.rejects(
    discover(gh, host(Array(21).fill(deployment))),
    /invalid_response/,
  );
  await assert.rejects(
    discover(sentry, host(new Response("invalid"))),
    /invalid_response/,
  );
  await assert.rejects(
    discover(sentry, host(new Response("private", { status: 403 }))),
    /access_denied/,
  );
  await assert.rejects(
    discover(gh, host(new Response("private", { status: 429 }))),
    /rate_limited/,
  );
  await assert.rejects(
    discover(gh, host(new Response("x".repeat(524289)))),
    /response_too_large/,
  );
});
