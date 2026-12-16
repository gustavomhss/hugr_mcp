import assert from "node:assert/strict";
import test from "node:test";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectDecisions } from "../session.mjs";

const id = "stripe/webhook_delivery_lag_vs_edge";
const now = 1700000000, endpointId = "we_PRIVATE";
const options = { live: false, endpointId, destination: "shop", duration: 100, followUp: 100,
  delayThreshold: 10, completeThrough: now, complete: true,
  attemptLog: { endpointId, livemode: false, rows: [
    { event: "evt_A", attempt: 1, at: now - 290, status: 200 },
    { event: "evt_B", attempt: 2, at: now - 150, status: 204 },
    { event: "evt_B", attempt: 1, at: now - 198, status: 500 },
    { event: "evt_C", attempt: 1, at: now, status: 200 },
  ] },
};
async function run({ input = options, mutate = () => {}, calls = [], connection = {}, init } = {}) {
  const registry = await collectDecisions({ version: 1, sources: [{ id, connection, options: input }] }, {
    env: { STRIPE_SECRET_KEY: "synthetic" }, clock: () => now * 1000,
    async fetchImpl(url, request) {
      checkRequest(id, url, request);
      assert.equal(url.origin, "https://api.stripe.com");
      assert.equal(url.search, "");
      assert.equal(request.headers["stripe-account"], connection.connectedAccount);
      calls.push(url.pathname);
      const key = url.pathname.split("/").at(-1);
      const row = key === endpointId ?
        { id: key, object: "webhook_endpoint", created: now - 400, url: "PRIVATE", livemode: false } :
        { id: key, object: "event", created: now - ({ evt_A: 300, evt_B: 200, evt_C: 180 }[key] ?? 150),
          livemode: false, pending_webhooks: 0, data: { object: { name: "PRIVATE" } } };
      mutate(row);
      return Response.json(row, init);
    },
  });
  const [tool] = registry.values(), signal = new AbortController().signal;
  assert.equal((await tool.invoke({ endpointId }, signal)).isError, true);
  const { structuredContent } = await tool.invoke({}, signal);
  assert.equal(structuredContent.findings.kind, "hybrid");
  assert.ok(Buffer.byteLength(JSON.stringify(structuredContent)) <= 20000);
  assert.doesNotMatch(JSON.stringify(structuredContent), /PRIVATE|evt_|acct_|synthetic/);
  return structuredContent.findings.answer;
}

test("Stripe supplies creation times once per event while only scoped receiver outcomes count", async () => {
  const calls = [];
  const result = await run({ calls, connection: { connectedAccount: "acct_demo" },
    mutate: row => { if (row.object === "event") row.account = "acct_demo"; } });
  assert.deepEqual(calls, ["/v1/webhook_endpoints/" + endpointId, "/v1/events/evt_A", "/v1/events/evt_B", "/v1/events/evt_C"]);
  assert.equal(result.baselineStart, now - 300);
  assert.equal(result.baseline.delayed, 0);
  assert.equal(result.recent.firstAttempts[0].recoverySeconds, 48);
  assert.equal(result.recent.retryDelays, 1);
  assert.equal(result.recent.pending, 1);
  assert.equal(result.excludedAfterFollowUp, 1);
  assert.equal(result.deadlineTrend.result, "higher_miss_rate");
  const partial = await run({ input: { ...options, complete: false } });
  assert.equal(partial.deadlineTrend.result, "partial");
  assert.equal(partial.recent.pending, null);
  const empty = await run({ input: { ...options, attemptLog: { ...options.attemptLog, rows: [] } } });
  assert.equal(empty.deadlineTrend.result, "empty_cohort");
});

test("Stripe rejects identity, mode, chronology, expiry, pagination and access failures", async () => {
  for (const [key, changes] of [
    [endpointId, { id: "we_other" }], [endpointId, { created: now - 299 }], [endpointId, { livemode: true }],
    ["evt_A", { id: "evt_other" }], ["evt_A", { created: now - 289 }], ["evt_A", { created: now - 500 }],
    ["evt_B", { created: "1700000000" }], ["evt_B", { livemode: true }], ["evt_B", { object: "charge" }],
    ["evt_B", { account: "acct_other" }], ["evt_C", { has_more: true }], ["evt_C", { context: "foreign" }],
  ]) await assert.rejects(run({ mutate: row => { if (row.id === key) Object.assign(row, changes); },
    connection: { connectedAccount: "acct_demo" } }), { code: "invalid_observation" });
  await assert.rejects(run({ init: { headers: { link: "next" } } }), { code: "invalid_observation" });
  for (const [status, code] of [[403, "access_denied"], [404, "not_found"], [429, "rate_limited"]])
    await assert.rejects(run({ init: { status } }), { code });
  const calls = [];
  for (const patch of [{ completeThrough: now + 1 }, { completeThrough: now - 30 * 86400 + 300 }]) {
    const input = { ...options, ...patch, attemptLog: { ...options.attemptLog, rows: [] } };
    await assert.rejects(run({ input, calls }), { code: "invalid_observation" });
  }
  assert.deepEqual(calls, []);
});

test("Stripe bounds receiver evidence before reads and accepts the full request budget", async () => {
  const calls = [], { attemptLog } = options;
  const rows = Array.from({ length: 32 }, (_, i) => ({
    event: "evt_" + i, attempt: 1, at: now - 148, status: 201,
  }));
  for (const patch of [{ rows }, { rows: [rows[0], rows[0]] }, { endpointId: "we_other" }, { livemode: true }])
    await assert.rejects(run({ calls, input: { ...options, attemptLog: { ...attemptLog, ...patch } } }),
      { code: "invalid_config" });
  assert.deepEqual(calls, []);
  const result = await run({ calls, input: { ...options, attemptLog: { ...attemptLog, rows: rows.slice(1) } } });
  assert.equal(calls.length, 32);
  assert.equal(result.recent.additionalFirstAttempts, 7);
});
