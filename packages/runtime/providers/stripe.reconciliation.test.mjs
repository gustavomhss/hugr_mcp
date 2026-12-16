import assert from "node:assert/strict";
import test from "node:test";
import { analyze as access } from "@hugr/stripe/decision/entitlement_rollout_verifier";
import { analyze as reconcile, diagnostic } from "@hugr/stripe/decision/ops_charge_refund_resolver";
import { analyze as recover, answer } from "@hugr/stripe/decision/payment_failure_triage";
import { collectors } from "./stripe.mjs";
import { examples } from "./stripe.examples.mjs";
import { CollectionFailure } from "./transport.mjs";

const entitlement = "stripe/entitlement_rollout_verifier";
const refund = "stripe/ops_charge_refund_resolver";
const payment = "stripe/payment_failure_triage";
const { now } = examples[payment];
const list = (url, data, has_more = false) => ({ body: { object: "list", url, data, has_more } });
const collect = (id, options, get) => collectors[id].collect(collectors[id].config.parse(options), { now, get });

async function cohort(error, failEligibility = false) {
  const sample = examples[entitlement];
  const options = { ...sample.options, customers: "active_for_price" };
  return collect(entitlement, options, async (path, query) => {
    if (path === "/v1/subscriptions") {
      if (failEligibility) throw error;
      const { body } = await sample.mock({ path, query: { ...query, customer: "cus_A" } });
      return list(path, ["A","B","C"].map(key => {
        const sub = structuredClone(body.data[0]);
        sub.customer = "cus_" + key;
        sub.id = sub.items.data[0].subscription = "sub_" + key;
        sub.items.data[0].id = "si_" + key;
        return sub;
      }));
    }
    if (!path.endsWith("/active_entitlements")) return sample.mock({ path, query });
    if (query.customer === "cus_C") return list(path, []);
    const entry = { object: "entitlements.active_entitlement", id: "ent_A", feature: "feat_A",
      livemode: false, customer: query.customer };
    if (query.customer === "cus_A") return list(path, [entry]);
    if (query.starting_after) throw error;
    return list(path, [{ ...entry, id: "ent_B" }], true);
  });
}

test("one interrupted entitlement lookup discards its prefix and keeps comparable neighbors", async () => {
  for (const code of ["timeout", "rate_limited", "upstream_failed"]) {
    const data = await cohort(new CollectionFailure(code));
    assert.deepEqual(data.observations.rows.map(r => r.result), ["present", code, "confirmed_absent"]);
    assert.equal(data.observations.coverage, "partial");
    const result = access(examples[entitlement].query, data);
    assert.equal(result.status, "partial");
    assert.equal(result.eligible, 3);
    assert.equal(result.comparable, 2);
    assert.equal(result.absentPercentOfComparable, 50);
    assert.deepEqual(result.unknown, [data.observations.rows[1].recipient]);
    assert.deepEqual(result.confirmedAbsent, [data.observations.rows[2].recipient]);
  }
});

test("eligibility failures, access denial and invalid responses never become partial lookups", async () => {
  await assert.rejects(cohort(new CollectionFailure("timeout"), true), /timeout/);
  for (const code of ["access_denied", "invalid_response", "read_limit", "not_found"])
    await assert.rejects(cohort(new CollectionFailure(code)), { code });
  await assert.rejects(cohort(Error("timeout")), /timeout/);
});

test("refund modes count action amounts toward capture without inflating pending", async () => {
  const sample = examples[refund];
  for (const amount of [700, 800]) {
    const get = async (path, query) => {
      const res = await sample.mock({ path, query });
      if (path === "/v1/refunds") res.body.data.push({
        ...res.body.data[0], id: "re_B", status: "requires_action", amount,
      });
      return res;
    };
    const ledger = reconcile(sample.query, await collect(refund, sample.options, get));
    const data = await collect(refund, { mode: "refunds_only", live: false, id: sample.options.id }, get);
    const result = diagnostic.analyze({ chargeId: data.chargeId, asOf: now }, data);
    const over = amount > 700;
    assert.equal(ledger.issues.includes("exceeds_capture"), over);
    assert.equal(ledger.requiresActionMinor, amount);
    assert.equal(result.coverage, over ? "inconsistent" : "complete");
    assert.equal(result.confirmedMinor, over ? null : 300);
    assert.equal(result.pendingMinor, over ? null : 0);
    assert.equal(result.observedConfirmedMinor, 300);
    assert.equal(result.observedPendingMinor, 0);
    assert.deepEqual(result.requiresActionIds, [data.rows[1].id]);
  }
});

test("reconciliation retains open action amounts until the same refund reaches a terminal state", async () => {
  const sample = examples[refund];
  const data = await collect(refund, sample.options, async (path, query) => {
    const res = await sample.mock({ path, query });
    if (path === "/v1/refunds") res.body.data.push({
      ...res.body.data[0], id: "re_B", status: "requires_action", amount: 100,
    });
    return res;
  });
  const result = reconcile(sample.query, data);
  const row = data.refunds.rows[1];
  assert.match(row.id, /^r[a-f0-9]{15}$/);
  assert.deepEqual(result.requiresActionRows, [{ id: row.id, amountMinor: 100 }]);
  assert.deepEqual(result.requiresActionIds, [row.id]);
  assert.deepEqual(result.issues, ["requires_action"]);
  assert.equal(result.approvedMinor, 400);
  assert.equal(result.confirmedMinor, 300);
  assert.equal(result.requiresActionMinor, 100);
  assert.equal(result.pendingMinor, 0);
  assert.equal(result.uncoveredMinor, null);
  assert.equal(result.decision, "unknown");
  data.through++;
  data.refunds.rows.push({ ...row, at: data.through, state: "confirmed" });
  assert.deepEqual(reconcile(sample.query, data), result);
  const later = reconcile({ ...sample.query, asOf: data.through }, data);
  assert.equal(later.decision, "matched");
  assert.equal(later.confirmedMinor, 400);
  assert.equal(later.uncoveredMinor, 0);
  assert.deepEqual(later.issues, []);
});

const orders = ["A","B"].map(alias => ({ id: "pi_" + alias, alias }));
const links = orders.map(({ id }) => ({ paymentIntent: id, commercialOrder: "X" }));
const payments = (orderLinks, second = now - 10) =>
  collect(payment, { live: false, orders, orderLinks }, (path, query) => {
    if (!query) return { body: {
      object: "payment_intent", id: path.split("/").at(-1), created: now - 80, livemode: false,
    } };
    const a = query.payment_intent === "pi_A";
    return list(path, [{ object: "charge", id: a ? "ch_A" : "ch_B", payment_intent: query.payment_intent,
      created: a ? now - 30 : second, status: a ? "failed" : "succeeded", livemode: false,
      customer: "cus_same", amount: 100 }]);
  });
const recovery = data => answer.parse(recover(examples[payment].query, data));

test("one commercial recovery across two PaymentIntents preserves both intent outcomes", async () => {
  const data = await payments(links);
  assert.doesNotMatch(JSON.stringify(data), /pi_A|pi_B|cus_same|ch_A|ch_B/);
  const result = recovery(data);
  assert.equal(result.intentCount, 2);
  assert.equal(result.recovered, 0);
  assert.equal(result.failedOnly, 1);
  assert.deepEqual(result.orders[0].failureTimes, [now - 30]);
  assert.equal(result.commercial.recovered, 1);
  assert.deepEqual(result.commercial.orders, [{ order: "X", outcome: "recovered", failed: 1, succeeded: 1, pending: 0 }]);
  assert.deepEqual(recovery({ ...data, orders: data.orders.reverse(), events: data.events.reverse() }), result);
  assert.equal(recovery(await payments(links, now - 30)).commercial.orders[0].outcome, "ambiguousSequence");
  assert.equal(recovery(await payments(links, now - 31)).commercial.recovered, 0);
});

test("missing, conflicting or out-of-scope links cannot group similar charges", async () => {
  for (const mapping of [undefined, links.slice(0, 1)]) {
    const result = recovery(await payments(mapping));
    assert.equal(result.commercial, null);
    assert.equal(result.failedOnly, 1);
    assert.equal(result.intentCount, 2);
  }
  const linked = await payments(links);
  assert.equal(recovery({ ...linked, eventsComplete: false }).commercial, null);
  linked.orders.push({ ...linked.orders[0], commercialOrder: "Y" });
  assert.equal(recovery(linked).commercial, null);
  assert.throws(() => payments([...links, { ...links[0], commercialOrder: "Y" }]));
  await assert.rejects(payments([{ paymentIntent: "pi_other", commercialOrder: "X" }]), /inconsistent/);
});

test("a retry through another intent is separated from multiple successful attempts", async () => {
  const data = await payments(links);
  const success = data.events.find(e => e.state === "succeeded");
  data.events.push(success, { ...success, event: "e3", attempt: "a3", at: now - 1 });
  const result = recovery(data);
  assert.deepEqual(result.retryReview, { unit: "commercialOrder", repeatedSuccesses: ["X"],
    recovered: [{ order: "X", firstFailureAt: now - 30, firstSuccessAt: now - 10,
      elapsedSeconds: 20, failedOnlyIntents: ["A"] }] });
  assert.equal(result.duplicateEvents, 1);
  assert.equal(recovery({ ...data, eventsComplete: false }).retryReview, undefined);
  assert.deepEqual(recovery(await payments(links, now - 30)).retryReview.recovered, []);
  assert.deepEqual(recovery(await payments(links.slice(0, 1))).retryReview,
    { unit: "intent", repeatedSuccesses: [], recovered: [] });
});

test("rechecking a subscriber with two subscriptions can narrow the subscription bounds first", async () => {
  const data = await cohort(new CollectionFailure("timeout"));
  const q = examples[entitlement].query;
  const [a, b, c] = data.subscriptions.rows;
  data.subscriptions.rows.push({ ...c, id: "alsoC" });
  data.observations.rows.find(r => r.recipient === c.recipient).result = "unknown";
  assert.deepEqual(access(q, data).absenceBounds, {
    minRecipients: 0, maxRecipients: 2, minSubscriptions: 0, maxSubscriptions: 3,
    minPercentOfEligible: 0, maxPercentOfEligible: 200 / 3,
    recheckBySubscriptionCount: [c.recipient, b.recipient],
  });
  data.observations.rows.push({ feature: q.feature, recipient: a.recipient, at: q.asOf, result: "confirmed_absent" });
  assert.equal(access(q, data).absenceBounds.maxPercentOfEligible, 100);
  assert.equal(access(q, data).absenceBounds.minPercentOfEligible, 0);
  data.subscriptions.coverage = "partial";
  assert.equal(access(q, data).absenceBounds, undefined);
});
