const now = 1700000000;
const plan = { account: "shop", live: false, price: "price_A", plan: "basic" };
const subscription = {
  object: "subscription", id: "sub_A", start_date: now - 100, ended_at: null, status: "active",
  livemode: false, customer: "cus_A",
  items: { object: "list", url: "/v1/subscription_items?subscription=sub_A", has_more: false, data: [{
    object: "subscription_item", id: "si_A", subscription: "sub_A",
    price: { object: "price", id: plan.price, product: "prod_A", livemode: false },
  }] },
};
const response = body => ({ body, headers: new Headers() });
const list = (url, data) => response({ object: "list", url, data, has_more: false });
export const examples = {
  "stripe/account_capability_inspector": {
    now, options: { account: "shop", id: "acct_A", baselineAt: now - 100,
      capabilities: [{ id: "card_payments", alias: "cards", previousDue: ["company.tax_id"], previousDeadline: now + 200 }] },
    query: { account: "shop" },
    async mock({ path }) {
      if (path === "/v1/accounts/acct_A/capabilities/card_payments") return response({
        object: "capability", id: "card_payments", account: "acct_A", requested: true, status: "inactive",
        requirements: { currently_due: ["company.tax_id"], current_deadline: now + 100 },
      });
      throw Error("unexpected capability");
    },
  },
  "stripe/cancellation_spike_analysis": {
    now, options: { ...plan, fixedLifetimePrice: true },
    query: { plan: "basic", baselineStart: now - 20, recentStart: now - 10, duration: 10,
      minimumPopulation: 1, thresholdBps: 100 },
    async mock({ path, query }) {
      if (path === "/v1/subscriptions" && query.status === "all" && query.price === plan.price)
        return list(path, [{ ...subscription, status: "canceled", ended_at: now - 1 }]);
      throw Error("unexpected lifetime");
    },
  },
  "stripe/entitlement_rollout_verifier": {
    now, options: { ...plan, product: "prod_A", featureId: "feat_A", feature: "search",
      customers: [{ id: "cus_A", alias: "member" }] },
    query: { feature: "search", asOf: now },
    async mock({ path, query }) {
      if (path === "/v1/prices/price_A") return response({
        object: "price", id: plan.price, product: "prod_A", livemode: false,
      });
      if (path === "/v1/products/prod_A/features") return list(path, [{
        object: "product_feature", id: "prodft_A", livemode: false,
        entitlement_feature: { object: "entitlements.feature", id: "feat_A", livemode: false },
      }]);
      if (query.customer === "cus_A") {
        if (path === "/v1/subscriptions" && query.price === plan.price && query.status === "active")
          return list(path, [subscription]);
        if (path === "/v1/entitlements/active_entitlements") return list(path, []);
      }
      throw Error("unexpected customer");
    },
  },
  "stripe/ops_charge_refund_resolver": {
    now, options: { account: "shop", live: false, charge: "sale", id: "ch_A", capturedAt: now - 90,
      requests: [{ id: "request", amountMinor: 400, currency: "usd", state: "approved", at: now - 80 }] },
    query: { chargeId: "sale", asOf: now },
    async mock({ path, query }) {
      if (path === "/v1/charges/ch_A") return response({ object: "charge", id: "ch_A", captured: true, status: "succeeded",
        amount_captured: 1000, currency: "usd", created: now - 100, livemode: false });
      if (path === "/v1/refunds" && query.charge === "ch_A") return list(path, [{
        object: "refund", id: "re_A", charge: "ch_A", currency: "usd", created: now - 50, amount: 300, status: "succeeded",
      }]);
      throw Error("unexpected charge");
    },
  },
  "stripe/payment_failure_triage": {
    now, options: { live: false, orders: [{ id: "pi_A", alias: "sale" }] },
    query: { windowStart: now - 100, windowEnd: now, cutoff: now },
    async mock({ path, query }) {
      if (path === "/v1/payment_intents/pi_A") return response({
        object: "payment_intent", id: "pi_A", created: now - 70, livemode: false,
      });
      if (path === "/v1/charges" && query.payment_intent === "pi_A") {
        const charge = { object: "charge", livemode: false, payment_intent: "pi_A" };
        return list(path, [
          { ...charge, id: "ch_B", created: now - 20, status: "succeeded" },
          { ...charge, id: "ch_A", created: now - 50, status: "failed" },
        ]);
      }
      throw Error("unexpected intent");
    },
  },
};
