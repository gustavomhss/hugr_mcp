import { examples } from "./stripe.examples.mjs";

const capability = "stripe/account_capability_inspector";
const cancellation = "stripe/cancellation_spike_analysis";
const entitlement = "stripe/entitlement_rollout_verifier";
const payment = "stripe/payment_failure_triage";
const { now } = examples[capability];

export const tasks = {
  [capability]: {
    ...examples[capability],
    question: "Which requirement is shared across requested capabilities and when is its first deadline?",
    requires: "Connected account ID and platform read access. Changes need a separate earlier observation.",
    options: { mode: "current_due", id: "acct_A", capabilities: "requested" },
    query: { account: "a1933afe14abca7e" },
    async mock({ path }) {
      if (path !== "/v1/accounts/acct_A/capabilities") throw Error("unexpected account");
      const row = (id, deadline) => ({
        object: "capability", id, requested: true, account: "acct_A", status: "inactive",
        requirements: { currently_due: ["company.tax_id"], current_deadline: deadline },
      });
      return { headers: new Headers(), body: { object: "list", url: path, has_more: false,
        data: [row("transfers", now + 100), row("card_payments", now + 200)] } };
    },
    expected: {
      mode: "current_due", status: "complete", baselineAt: null, currentAt: 1700000000,
      "workload.byDeadline.0.cumulativeDistinct": 1, "workload.byDeadline.1.reusedLinks": 1,
      requirements: [{ requirement: "qfec36c0d0898d82", earliestObservedDeadline: 1700000100, links: [
        { capability: "c5fda1233c5b0ca4", previousDeadline: null, currentDeadline: 1700000200, change: "unconfirmed" },
        { capability: "ccfa8b077a8f9387", previousDeadline: null, currentDeadline: 1700000100, change: "unconfirmed" },
      ] }],
    },
  },
  [cancellation]: {
    ...examples[cancellation],
    question: "Did the cancellation rate increase by at least 5 percentage points in the last week?",
    requires: "Price ID, fixed lifetime price assumption, window length, minimum population and threshold.",
    options: { account: "shop", live: false, price: "price_A", fixedLifetimePrice: true,
      rolling: { duration: 604800, minimumPopulation: 2, thresholdBps: 500 } },
    query: { plan: "p80062f3237200f0", baselineStart: 1698790400, recentStart: 1699395200,
      duration: 604800, minimumPopulation: 2, thresholdBps: 500 },
    async mock(request) {
      const response = await examples[cancellation].mock(request);
      const [ended] = response.body.data;
      ended.start_date = now - 1500000;
      const items = { ...ended.items, url: "/v1/subscription_items?subscription=sub_B",
        data: [{ ...ended.items.data[0], id: "si_B", subscription: "sub_B" }] };
      response.body.data.push({ ...ended, id: "sub_B", items, status: "active", ended_at: null });
      return response;
    },
    expected: { decision: "threshold_met", "baseline.population": 2, "baseline.cancellations": 0,
      "recent.population": 2, "recent.cancellations": 1, deltaBps: 5000,
      "sensitivity.recentNeeded": 1, "sensitivity.fewerToFallBelow": 1 },
  },
  [entitlement]: {
    ...examples[entitlement],
    question: "Does this active subscriber lack the feature attached to the price's product?",
    requires: "Customer, price and feature IDs. Application access needs a separate check.",
    options: { account: "shop", live: false, price: "price_A", product: "from_price", featureId: "feat_A", customers: "cus_A" },
    query: { feature: "ff2c33177cd9e733", asOf: now },
    expected: { status: "complete", eligible: 1, comparable: 1, "absenceBounds.minPercentOfEligible": 100, confirmedAbsent: ["c99491d32c7bcfab"], unknown: [] },
  },
  [payment]: {
    ...examples[payment],
    question: "Did this PaymentIntent recover after a failed charge?",
    requires: "One PaymentIntent ID. Charge attempts do not establish settlement.",
    options: { live: false, paymentIntent: "pi_A" },
    query: { windowStart: 1699999930, windowEnd: now, cutoff: now },
    expected: { coverage: "complete", "retryReview.recovered.0.elapsedSeconds": 30, recovered: 1, failedAttempts: 1, resolvedAttempts: 2,
      orders: [{ order: "of38785f0924a051", outcome: "recovered", failed: 1, succeeded: 1, pending: 0 }] },
  },
};
