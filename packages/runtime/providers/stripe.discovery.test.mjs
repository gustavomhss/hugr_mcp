import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "@hugr/stripe/decision/account_capability_inspector";
import { collectors } from "./stripe.mjs";
import { examples } from "./stripe.examples.mjs";

const capability = "stripe/account_capability_inspector";
const cancellation = "stripe/cancellation_spike_analysis";
const refund = "stripe/ops_charge_refund_resolver";
const { now } = examples[capability];
const list = (url, data, has_more = false) => ({ body: { object: "list", url, data, has_more } });
const collect = (id, options, io = {}) => collectors[id].collect(collectors[id].config.parse(options), {
  now, get: (path, query) => examples[id].mock({ path, query }), ...io,
});

const automatic = { account: "shop", id: "acct_A", automatic: true, capabilities: "requested" };
const cards = { id: "card_payments", object: "capability", requested: true, account: "acct_A",
  requirements: { currently_due: ["company.tax_id"], current_deadline: now + 100 } };
const capabilitiesPath = "/v1/accounts/acct_A/capabilities";
const discover = (history, data, has_more = false) => collect(capability, automatic, {
  history, get(path, query) {
    assert.equal(path, capabilitiesPath);
    assert.equal(query, undefined);
    return list(path, data, has_more);
  },
});

test("requested capabilities seed, compare only matching sets and reseed on membership change", async () => {
  let saved;
  const history = {
    previous: null, save(value) { saved = value; }, bootstrap() { throw Error("bootstrap"); },
  };
  const old = { ...cards, requirements: { ...cards.requirements, current_deadline: now + 200 } };
  await assert.rejects(discover(history, [old, { ...cards, requested: false, id: "transfers" }]), /bootstrap/);
  assert.equal(saved.length, 1);
  const options = structuredClone(examples[capability].options);
  options.capabilities[0].alias = saved[0].capability;
  history.previous = { at: options.baselineAt, value: saved };
  const data = await discover(history, [cards]);
  assert.deepEqual(data, await collect(capability, options));
  assert.equal(analyze(examples[capability].query, data).requirements[0].links[0].change, "earlier");
  assert.doesNotMatch(JSON.stringify(data), /card_payments|acct_A|company|tax_id/);
  await assert.rejects(discover(history, [{ ...cards, id: "transfers" }]), /bootstrap/);
  assert.notEqual(saved[0].capability, options.capabilities[0].alias);
  const { historyKey } = collectors[capability];
  assert.notDeepEqual(historyKey(automatic), historyKey({ ...automatic, capabilities: options.capabilities }));
});

test("incomplete, unscoped, duplicate or out-of-bounds capability lists never seed", async () => {
  let writes = 0;
  const history = { previous: null, save() { writes++; } };
  for (const rows of [[], [cards, cards], [{ ...cards, account: "acct_B" }], [{ ...cards, requested: false }],
    [{ ...cards, requirements: {} }], Array.from({ length: 7 }, (_, i) => ({ ...cards, id: "card_" + i }))]) {
    await assert.rejects(discover(history, rows));
  }
  await assert.rejects(discover(history, [cards], true));
  assert.equal(writes, 0);
});

const { price, ...plan } = examples[cancellation].options;
const lookup = { ...plan, priceLookupKey: "monthly" };
const match = { object: "price", id: price, type: "recurring", active: true, livemode: false, lookup_key: "monthly" };
test("one exact current recurring price yields the explicit cohort", async () => {
  const data = await collect(cancellation, lookup, { get(path, query) {
    if (path === "/v1/prices") {
      assert.deepEqual(query, { "lookup_keys[]": "monthly", active: "true", type: "recurring", limit: "1" });
      return list(path, [match]);
    }
    return examples[cancellation].mock({ path, query });
  } });
  assert.deepEqual(data, await collect(cancellation, examples[cancellation].options));
  assert.doesNotMatch(JSON.stringify(data), /monthly|price_A/);
});

const { id, ...ledger } = examples[refund].options;
const intent = { ...ledger, paymentIntent: "pi_A" };
const charge = { ...(await examples[refund].mock({ path: "/v1/charges/" + id })).body,
  status: "succeeded", payment_intent: intent.paymentIntent };
test("one captured payment after a failed attempt keeps the independent capture time and approvals", async () => {
  const calls = [];
  const data = await collect(refund, intent, { get(path, query) {
    calls.push(path);
    if (path === "/v1/charges") {
      if (!query.starting_after) {
        assert.deepEqual(query, { payment_intent: "pi_A", limit: "50" });
        return list(path, [charge], true);
      }
      assert.deepEqual(query, { payment_intent: "pi_A", limit: "50", starting_after: id });
      return list(path, [{ ...charge, id: "ch_B", status: "failed", captured: false, amount_captured: 0 }]);
    }
    return examples[refund].mock({ path, query });
  } });
  assert.deepEqual(calls, ["/v1/charges", "/v1/charges", "/v1/refunds"]);
  assert.deepEqual(data, await collect(refund, examples[refund].options));
  assert.equal(data.charges.rows[0].at, ledger.capturedAt);
  assert.doesNotMatch(JSON.stringify(data), /ch_A|ch_B|pi_A/);
});

test("mixed selectors, missing evidence and inconsistent or ambiguous lookups fail before dependent reads", async () => {
  for (const [key, options] of [[cancellation, { ...lookup, price }], [refund, { ...intent, id }],
    [refund, { ...intent, capturedAt: undefined }], [refund, { ...intent, requests: undefined }],
    [capability, { ...automatic, automatic: false }]]) assert.equal(collectors[key].config.safeParse(options).success, false);
  for (const [key, options, path, invalid] of [
    [cancellation, lookup, "/v1/prices", [[], [match, match], ...[
      { lookup_key: "other" }, { active: false }, { type: "one_time" }, { livemode: true },
    ].map(v => [{ ...match, ...v }])]],
    [refund, intent, "/v1/charges", [[], [charge, { ...charge, id: "ch_B" }], [charge, charge], ...[
      { payment_intent: "pi_B" }, { captured: false }, { status: "pending" }, { livemode: true },
      { created: ledger.capturedAt + 1 }, { amount_captured: 0 },
    ].map(v => [{ ...charge, ...v }])]],
  ]) {
    for (const rows of invalid) {
      const calls = [];
      await assert.rejects(collect(key, options, { get(p) { calls.push(p); return list(path, rows); } }));
      assert.deepEqual(calls, [path]);
    }
  }
});
