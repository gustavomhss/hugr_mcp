// Loaded only by refund-status-smoke.mjs. No real provider access.
import assert from "node:assert/strict";
const now = 1700000000;
Date.now = () => now * 1000;
const charge = "ch_demo";
const refund = (id, status, amount, seconds) => ({
  object: "refund", charge, currency: "usd", id, status, amount, created: now - seconds,
});
globalThis.fetch = async (url, init) => {
  assert.equal(url.origin, "https://api.stripe.com");
  assert.equal(init.method, "GET");
  assert.equal(init.headers.authorization, "Basic " + Buffer.from("synthetic:").toString("base64"));
  if (url.pathname === "/v1/charges/" + charge) {
    return Response.json({ object: "charge", id: charge, currency: "usd", amount_captured: 1000,
      captured: true, status: "succeeded", created: now - 300, livemode: false });
  }
  assert.equal(url.pathname, "/v1/refunds");
  const next = url.searchParams.has("starting_after");
  assert.deepEqual(Object.fromEntries(url.searchParams), next
    ? { charge, limit: "30", starting_after: "re_failed" } : { charge, limit: "32" });
  const data = next ? [refund("re_confirmed", "succeeded", 350, 180)]
    : [refund("re_pending", "pending", 200, 30), refund("re_failed", "failed", 450, 100)];
  return Response.json({ object: "list", url: "/v1/refunds", has_more: !next, data });
};
