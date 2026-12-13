import { test } from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./stripe.mjs";
import { tasks } from "./stripe.examples.mjs";
import { CollectionFailure } from "../transport.mjs";

const now = 1700000000, money = { live: false, currency: "usd" };
const list = (url, data) => ({ body: { object: "list", url, data, has_more: false } });
const event = (type, object, created, previous_attributes) => ({
  id: "evt_" + object.id + created, object: "event", type, livemode: false, created,
  data: { object: { livemode: false, ...object }, previous_attributes },
});
async function run(name, options, get, history, at = now) {
  const entry = collectors["stripe/" + name];
  const o = entry.config.parse(options);
  assert.ok((entry.kinds ?? [entry.kind]).includes(entry.kindFor?.(o) ?? entry.kind));
  const answer = entry.answer.parse(await entry.collect(o, { now: at, get, history }));
  assert.doesNotMatch(JSON.stringify(answer), /evt_|tmr_|tml_|idp_|ipi_|iauth_|du_|il_|si_|price_|ch_|pi_/);
  return answer;
}
function changes(name, options, data, currentIntent) {
  return run(name, { ...money, stripeEvents: true, ...options }, (path, query) => {
    if (currentIntent && path === "/v1/payment_intents/" + currentIntent.id)
      return { body: { ...currentIntent, livemode: false, next_action: null } };
    if (path !== "/v1/events") return tasks["stripe/" + name].mock({ path, query });
    assert.equal(query["created[lt]"], String((options.cutoff ?? now) + 1));
    assert.ok(data.every(e => query["types[]"].includes(e.type)));
    return list(path, data);
  });
}
test("card metadata changes cannot date cancellation, wrong nested mode and expired range fail", async () => {
  const e = event("issuing_card.updated", { id: "ic_A", object: "issuing.card", status: "canceled" }, now - 7200);
  const audit = (since = now - 86400) => changes("card_cancellation_verifier", { since, card: "ic_A" }, [e]);
  assert.equal((await audit()).canceledAt, null);
  e.data.previous_attributes = { status: "active" };
  assert.equal((await audit()).pending[1].relation, "after");
  await assert.rejects(audit(now - 30 * 86400));
  e.data.object.livemode = true;
  await assert.rejects(audit());
});
test("cutoff uses event amount and excludes missing histories without current-state substitution", async () => {
  const e = event("charge.dispute.closed", { id: "du_A", object: "dispute", created: now - 3600,
    amount: 24, status: "won", currency: "usd" }, now - 150);
  const audit = () => changes("dispute_portfolio_review", { since: now - 7200, cutoff: now - 100 }, [e]);
  const a = await audit();
  assert.equal(a.wonMinor, 24);
  assert.equal(a.decisions[1].result, "no_history");
  e.created = now;
  await assert.rejects(audit());
});
test("only a charge-linked PaymentIntent milestone counts, successful intent cannot imply user return", async () => {
  const pi = { id: "pi_A", object: "payment_intent", latest_charge: "ch_A", currency: "usd", status: "succeeded" };
  const events = [
    event("payment_intent.payment_failed", { ...pi, id: "pi_B", latest_charge: "ch_B", status: "requires_payment_method" }, now - 60),
    event("payment_intent.succeeded", pi, now - 80),
  ];
  const audit = options => changes("payment_3ds_diagnosis", { attempt: "ch_A", ...options }, events, pi);
  const a = await audit({});
  assert.deepEqual(a.lastStages, ["succeeded"]);
  assert.equal(a.currentStatus, "succeeded");
  assert.equal(a.chronologyConflict, false);
  assert.equal(a.returnEvidence, "unknown");
  assert.equal((await audit({ returnsComplete: true,
    events: [{ attempt: "ch_A", at: now - 90, stage: "returned" }] })).returnEvidence, "observed");
  events[1].data.object.id = "pi_other";
  await assert.rejects(audit({}));
});
const slot = () => ({ save(value) { this.value = value; }, bootstrap() { throw Error("bootstrap"); } });
test("a complete assigned roster bootstraps. An unassigned reader is reported without replacing it", async () => {
  const h = slot(), reader = { object: "terminal.reader", id: "tmr_A", livemode: false, location: "tml_1" };
  const audit = at => run("terminal_fleet_audit", { live: false, comparePrevious: true }, path => list(path, [reader]), h, at);
  await assert.rejects(audit(now), /bootstrap/);
  h.previous = { at: now, value: h.value };
  reader.location = null;
  assert.equal((await audit(now + 1)).readers[0].result, "unassigned");
  assert.equal(h.value[0].store, "tml_1");
  reader.location = "tml_2";
  assert.equal((await audit(now + 2)).readers[0].result, "moved");
});
test("payments checkpoints use available plus pending, reject wrong scope and missing balances", async () => {
  const h = slot(), current = { object: "balance", livemode: false, available: [{ currency: "usd", amount: 10 }],
    pending: [{ currency: "usd", amount: 2 }] };
  const get = (path, q) => {
    if (path === "/v1/balance") return { body: current };
    assert.equal(path, "/v1/balance_transactions");
    assert.equal(q["created[gte]"], String(now + 1));
    assert.equal(q.currency, "usd");
    return list(path, ["issuing", "payments"].map(balance_type => ({ object: "balance_transaction",
      id: "txn_" + balance_type, balance_type, created: now + 4, net: 5, currency: "usd" })));
  };
  const audit = at => run("balance_fund_flow_reconciliation", { ...money, trackBalances: 2 }, get, h, at);
  await assert.rejects(audit(now), /bootstrap/);
  h.previous = { at: now, value: h.value };
  current.available[0].amount = 15;
  const a = await audit(now + 4);
  assert.equal(a.opening.balanceMinor, 12);
  assert.equal(a.overallDifferenceMinor, 0);
  assert.deepEqual(await run("balance_fund_flow_reconciliation", { ...money, balanceTransactions: true,
    opening: a.opening, checkpoints: [{ at: now + 4, balanceMinor: 17 }] }, get, undefined, now + 4), a);
  current.livemode = true;
  await assert.rejects(audit(now + 5));
  current.livemode = false;
  current.pending = [];
  await assert.rejects(audit(now + 5));
});
test("finalized subscription lines use subtotal and ignore prorations, never substitute amount", async () => {
  const invoice = { id: "in_A", object: "invoice", currency: "usd", livemode: false, status: "paid",
    status_transitions: { finalized_at: now }, parent: { type: "subscription_details",
      subscription_details: { subscription: "sub_A" } } };
  const lines = [true, false].map(proration => ({ id: "il_" + proration, object: "line_item", invoice: "in_A",
    currency: "usd", livemode: false, amount: 20, subtotal: 19,
    parent: { type: "subscription_item_details", subscription_item_details: { subscription: "sub_A",
      subscription_item: "si_A", proration } }, pricing: { type: "price_details",
        price_details: { price: "price_A", product: "prod_A" } } }));
  const audit = () => run("price_migration_verifier", { ...money, changeAt: now - 60, subscription: "sub_A",
    targetPrice: "price_A", unitMinor: 10, expectedItems: [{ item: "si_A", quantity: 2 }] }, (path,q) => {
    if (path === "/v1/invoices") { assert.equal(q.subscription, "sub_A"); return list(path, [invoice]); }
    assert.equal(path, "/v1/invoices/in_A/lines");
    return list(path, lines);
  });
  const a = await audit();
  assert.equal(a.items[0].differenceMinor, -1);
  assert.equal(a.excluded[0].reason, "adjustment");
  delete lines[1].subtotal;
  await assert.rejects(audit());
});
test("Issuing reads shared references once, halts on mismatch, surfaces 404 and fails on denial", async () => {
  let tx = "ipi_A", error, calls;
  const audit = () => {
    calls = [];
    return run("transaction_dispute_evidence_chain", { live: false, since: now - 10 }, path => {
      calls.push(path);
      if (path === "/v1/issuing/disputes") return list(path, [1,2].map(n => ({ object: "issuing.dispute",
        id: "idp_" + n, transaction: "ipi_A", created: now, livemode: false })));
      if (path === "/v1/issuing/transactions/ipi_A") return { body: { object: "issuing.transaction",
        id: tx, authorization: "iauth_A", livemode: false } };
      assert.equal(path, "/v1/issuing/authorizations/iauth_A");
      if (error) throw new CollectionFailure(error);
      return { body: { object: "issuing.authorization", id: "iauth_A", livemode: false } };
    });
  };
  assert.equal((await audit()).verified.length, 2);
  assert.equal(calls.length, 3);
  error = "not_found";
  assert.equal((await audit()).pending[0].reason, "inconclusive");
  error = "access_denied";
  await assert.rejects(audit(), /access_denied/);
  tx = "ipi_B";
  assert.equal((await audit()).pending[0].reason, "wrong_reference");
  assert.equal(calls.length, 2);
});
test("HTTP logs derive cohorts at the coverage watermark and group retries, reject mode drift", async () => {
  const httpLog = [302, 204].map((status,i) => ({ destination: "shop", event: "evt_A", created: now - 200,
    at: now - 195 + i * 10, status, livemode: false }));
  const audit = () => run("webhook_delivery_lag_vs_edge", { live: false, destination: "shop", duration: 100,
    followUp: 100, delayThreshold: 10, completeThrough: now, complete: false, httpLog });
  const a = await audit();
  assert.equal(a.baselineStart, now - 300);
  assert.equal(a.recent.delayed, 1);
  assert.equal(a.recent.pending, null);
  httpLog[1].livemode = true;
  await assert.rejects(audit());
});
