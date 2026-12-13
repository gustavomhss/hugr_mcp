import assert from "node:assert/strict";
import test from "node:test";
import { collectors } from "./stripe.mjs";
import { tasks } from "./stripe.tasks.mjs";

const capability = "stripe/account_capability_inspector";
const cancellation = "stripe/cancellation_spike_analysis";
const entitlement = "stripe/entitlement_rollout_verifier";
const payment = "stripe/payment_failure_triage";

async function run(id, change = () => {}, calls = []) {
  const { config, collect, scope } = collectors[id];
  const { options, mock, now, query } = tasks[id];
  const host = config.parse(options);
  const data = await collect(host, {
    now, async get(path, params) {
      calls.push(path);
      const { body } = await mock({ path, query: params });
      change(body, path);
      return { body };
    },
  });
  assert.doesNotMatch(JSON.stringify(data), /pi_A|acct_A|cus_A|prod_A|company.tax_id|price_A|feat_A|card_payments/);
  assert.deepEqual(scope(host, now, data), query);
  const { analyze } = await import("@hugr/stripe/decision/" + id.split("/")[1]);
  return analyze(query, data);
}

test("current requirements do not need history or imply a change", async () => {
  const due = await run(capability, b => { b.data[0].requirements.current_deadline = null; });
  assert.equal(due.status, "partial");
  assert.equal(due.baselineAt, null);
  assert.equal(due.requirements[0].earliestObservedDeadline, 1700000200);
  assert.ok(due.requirements[0].links.every(link => link.change === "unconfirmed"));
  const empty = await run(capability, b => { b.data = []; });
  assert.equal(empty.status, "complete");
  assert.deepEqual(empty.requirements, []);
  await assert.rejects(run(capability, b => { b.has_more = true; }));
  await assert.rejects(run(capability, b => { b.data[0].account = "acct_B"; }));
  await assert.rejects(run(capability, b => { delete b.data[0].requirements.currently_due; }));
});

test("rolling cancellation excludes the open boundary and respects the minimum population", async () => {
  const ended = await run(cancellation, b => { b.data[0].ended_at = tasks[cancellation].now; });
  assert.equal(ended.recent.cancellations, 0);
  assert.equal(ended.decision, "below_threshold");
  const small = await run(cancellation, b => { b.data.pop(); });
  assert.equal(small.decision, "too_small");
  assert.equal(small.deltaBps, null);
  await assert.rejects(run(cancellation, b => { b.data[0].test_clock = "clock_A"; }));
  await assert.rejects(run(cancellation, b => { b.data[0].items.data[0].price.id = "price_B"; }));
});

test("a derived product must be validated before lookup and agree with every subscription", async () => {
  const calls = [];
  await assert.rejects(run(entitlement, b => { b.product = "prod_A/../other"; }, calls));
  assert.deepEqual(calls, ["/v1/prices/price_A"]);
  await assert.rejects(run(entitlement, (b, path) => {
    if (path === "/v1/subscriptions") b.data[0].items.data[0].price.product = "prod_B";
  }));
  await assert.rejects(run(entitlement, (b, path) => {
    if (path.endsWith("/features")) b.data[0].entitlement_feature.id = "feat_B";
  }));
  await assert.rejects(run(entitlement, (b, path) => {
    if (path.endsWith("/active_entitlements")) b.data.push({
      object: "entitlements.active_entitlement", id: "ent_A", feature: "feat_A", livemode: false, customer: "cus_B",
    });
  }));
});

test("a single intent must precede the exclusive window end and own every attempt", async () => {
  const calls = [];
  await assert.rejects(run(payment, b => { b.created = tasks[payment].now; }, calls));
  assert.deepEqual(calls, ["/v1/payment_intents/pi_A"]);
  await assert.rejects(run(payment, b => { if (b.data) b.data[0].payment_intent = "pi_B"; }));
  const pending = await run(payment, b => { if (b.data) b.data[0].status = "pending"; });
  assert.equal(pending.recovered, 0);
  assert.equal(pending.inconclusive, 1);
});

test("short options cannot mix selectors or omit the independent cancellation policy", () => {
  for (const [id, change] of [
    [capability, { automatic: true }], [capability, { baselineAt: 1 }],
    [cancellation, { fixedLifetimePrice: false }], [cancellation, { rolling: { duration: 604800 } }],
    [entitlement, { customers: "all" }], [entitlement, { product: "prod_A" }],
    [payment, { customer: "cus_A" }], [payment, { windowStart: 10 }],
  ]) assert.equal(collectors[id].config.safeParse({ ...tasks[id].options, ...change }).success, false);
});
