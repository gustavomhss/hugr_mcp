// Test-only HTTP boundary for the extracted investigation launcher.
import assert from "node:assert/strict";

let calls = 0;
globalThis.fetch = async (url, init) => {
  assert.equal(++calls, 1);
  assert.equal(url.origin, "https://api.stripe.com");
  assert.equal(url.pathname, "/v1/charges");
  assert.equal(init.method, "GET");
  assert.equal(init.headers.authorization, "Basic " + Buffer.from("synthetic:").toString("base64"));
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    "created[gte]": "1699999440", "created[lt]": "1700000640", customer: "cus_fixture", limit: "100",
  });
  // A pending charge in the recent window must not enter its mean.
  const data = Array.from({ length: 16 }, (_, i) => ({
    object: "charge", id: "ch_" + i, created: 1700000095 - 10 * i,
    currency: "usd", livemode: true, customer: "cus_fixture",
    status: i === 0 ? "pending" : "succeeded", amount_captured: i === 0 ? 0 : 100,
  }));
  return Response.json({ object: "list", url: "/v1/charges", has_more: false, data });
};
