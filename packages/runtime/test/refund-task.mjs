import assert from "node:assert/strict";
const now = 1700000000;
const charge = "ch_demo";
const refund = (id, status, amount, seconds) => ({
  object: "refund", charge, currency: "usd", id, status, amount, created: now - seconds,
});
export const refundTask = {
  now, options: { mode: "refunds_only", id: charge, live: false },
  query: { chargeId: "c5945c6c0b11437e", asOf: now },
  question: "How much was successfully refunded and how much remains pending?",
  requires: "Select a captured charge and account mode. Internal approval and bank credit are separate.",
  expected: { coverage: "complete", confirmedMinor: 350, pendingMinor: 200, "rows.1.state": "failed",
    "exposure.remainingCaptureMinor": 450 },
  async mock({ path, query }) {
    if (path === "/v1/charges/" + charge) {
      assert.deepEqual(query, {});
      return { body: { object: "charge", id: charge, currency: "usd", amount_captured: 1000,
        amount: 1000, amount_refunded: 350, refunded: false, paid: true, disputed: false,
        billing_details: {}, metadata: {},
        captured: true, status: "succeeded", created: now - 300, livemode: false } };
    }
    assert.equal(path, "/v1/refunds");
    const next = Object.hasOwn(query, "starting_after");
    assert.deepEqual(query, next
      ? { charge, limit: "30", starting_after: "re_failed" } : { charge, limit: "32" });
    const data = next ? [refund("re_confirmed", "succeeded", 350, 180)]
      : [refund("re_pending", "pending", 200, 30), refund("re_failed", "failed", 450, 100)];
    return { body: { object: "list", url: "/v1/refunds", has_more: !next, data } };
  },
};
