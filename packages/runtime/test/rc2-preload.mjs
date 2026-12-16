// Only used in the synthetic packaged-client regression check.
import assert from "node:assert/strict";

Date.now = () => process.env.CHARGES ? 1741651200000 : 1700000640000;
globalThis.fetch = async (url, init) => {
  assert.equal(init.method, "GET");
  assert.equal(new URL(url).origin + new URL(url).pathname, "https://api.vercel.com/v1/billing/charges");
  const charge = (ChargePeriodStart, ChargePeriodEnd, BilledCost) => ({
    ChargePeriodStart, ChargePeriodEnd, BilledCost, SkuId: "sku1", BillingCurrency: "USD",
    BillingAccountId: "org_parent", SubAccountId: "team_example",
  });
  const prior = charge("2025-03-08T08:00:00Z", "2025-03-09T08:00:00Z", 10);
  const current = charge("2025-03-09T08:00:00Z", "2025-03-10T07:00:00Z", 6);
  const rows = [prior, current];
  if (process.env.CHARGES === "reordered") rows.push(Object.fromEntries(Object.entries(current).reverse()));
  return new Response(rows.map(row => JSON.stringify(row)).join("\n") + "\n");
};
