import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./stripe.mjs";
import { examples } from "./stripe.examples.mjs";

const capability = "stripe/account_capability_inspector";
const cancellation = "stripe/cancellation_spike_analysis";
const entitlement = "stripe/entitlement_rollout_verifier";
const refund = "stripe/ops_charge_refund_resolver";
const payment = "stripe/payment_failure_triage";

async function run(id, alter = () => {}) {
  const { options, now, query, mock } = examples[id];
  const { config, scope, collect } = collectors[id];
  const host = config.parse(options);
  for (const [k, v] of Object.entries(scope(host, now))) assert.equal(query[k], v);
  const data = await collect(host, {
    now, async get(path, query) {
      const body = structuredClone((await mock({ path, query })).body);
      alter(body, path, query);
      return { body };
    },
  });
  assert.doesNotMatch(JSON.stringify(data), /cus_A|ch_A|prod_A|pi_A|company.tax_id|acct_A|sub_A|re_A/);
  const { analyze } = await import("@hugr/stripe/decision/" + id.split("/")[1]);
  return analyze(query, data);
}

test("Stripe shared requirements track capability deadlines", async () => {
  assert.equal((await run(capability)).requirements[0].links[0].change, "earlier");
  await assert.rejects(run(capability, b => { b.account = "acct_B"; }));
  await assert.rejects(run(capability, b => { delete b.requirements.currently_due; }));
});

test("Stripe cohort uses effective ends only", async () => {
  assert.equal((await run(cancellation)).decision, "threshold_met");
  const scheduled = await run(cancellation, b => Object.assign(b.data[0], {
    status: "active", ended_at: null, cancel_at_period_end: true, canceled_at: examples[cancellation].now - 5,
  }));
  assert.equal(scheduled.recent.cancellations, 0);
  await assert.rejects(run(cancellation, b => { b.data[0].items.has_more = true; }));
  await assert.rejects(run(cancellation, b => { b.data[0].items.data[0].subscription = "sub_B"; }));
  await assert.rejects(run(cancellation, b => { b.data[0].items.data[0].price.livemode = true; }));
  await assert.rejects(run(cancellation, b => { b.data[0].ended_at = null; }));
});

test("Stripe entitlement needs complete exact-customer evidence", async () => {
  assert.deepEqual((await run(entitlement)).confirmedAbsent, ["member"]);
  const found = await run(entitlement, (b, path) => {
    if (path.includes("active_entitlements")) b.data.push({
      object: "entitlements.active_entitlement", id: "ent_A", livemode: false, feature: "feat_A", lookup_key: "search",
    });
  });
  assert.equal(found.recipients[0].result, "present");
  await assert.rejects(run(entitlement, (b, path) => {
    if (path.includes("active_entitlements")) b.has_more = true;
  }));
  await assert.rejects(run(entitlement, (b, path) => {
    if (path.endsWith("subscriptions")) b.data[0].customer = "cus_B";
  }));
});

test("Stripe refund compares independent requests and does not infer unknown states", async () => {
  assert.equal((await run(refund)).uncoveredMinor, 100);
  const unknown = await run(refund, b => { if (b.data) b.data[0].status = "requires_action"; });
  assert.equal(unknown.decision, "unknown");
  const absent = await run(refund, b => { if (b.data) b.data[0].status = null; });
  assert.equal(absent.decision, "unknown");
  await assert.rejects(run(refund, b => { if (b.data) delete b.data[0].status; }));
  await assert.rejects(run(refund, b => { if (b.data) b.data[0].charge = "ch_B"; }));
  await assert.rejects(run(refund, b => { if (b.object === "charge") b.livemode = true; }));
});

test("Stripe linked attempts page by charge ID and fail closed on overlaps", async () => {
  assert.equal((await run(payment)).recovered, 1);
  const paginated = await run(payment, (b, path, q) => {
    if (path !== "/v1/charges") return;
    if (q.starting_after) {
      assert.equal(q.starting_after, "ch_B");
      b.data.shift();
    } else {
      b.has_more = true;
      b.data.pop();
    }
  });
  assert.equal(paginated.recovered, 1);
  await assert.rejects(run(payment, b => { if (b.data) b.has_more = true; }));
  await assert.rejects(run(payment, b => { if (b.data) b.data[0].payment_intent = "pi_B"; }));
  await assert.rejects(run(payment, b => { if (b.data) delete b.has_more; }));
  assert.equal((await run(payment, b => { if (b.data) b.data = []; })).orders[0].outcome, "noAttempts");
});

test("Stripe host selection is bounded, unique and cannot change endpoints", () => {
  const { options } = examples[payment];
  const { config } = collectors[payment];
  assert.throws(() => config.parse({ ...options, orders: [...options.orders, ...options.orders] }));
  assert.throws(() => config.parse({ ...options, orders: [{ id: "pi_A/../B", alias: "sale" }] }));
  assert.throws(() => config.parse({ ...options, url: "https://example.com" }));
});
