const now = 1700000000, base = { now, query: {} }, scope = { live: false, currency: "usd" };
const range = { ...scope, since: now - 86400 };
const response = body => ({ body, headers: new Headers() });
function list(path, data) {
  return response({ object: "list", url: path, has_more: false, data: data.map(r => ({ livemode: false, ...r })) });
}
const dispute = (id, amount, status) => ({
  id, amount, status, object: "dispute", currency: "usd", created: now - 3600, charge: "ch_A",
});
function charges(recent) {
  const n = recent ? 8 : 2;
  return Array.from({ length: 10 }, (_, i) => ({
    object: "charge", id: "ch_" + (recent ? "R" : "B") + i, currency: "usd", created: now - (recent ? 60 : 160),
    payment_method_details: { type: "card", card: { brand: i < n ? "visa" : "mastercard" } },
    outcome: { network_status: i < n / 2 ? "declined_by_network" : "approved_by_network" },
  }));
}
function deliveries(recent) {
  const started = now - (recent ? 200 : 300);
  return Array.from({ length: 100 }, (_, i) => ({
    destination: "checkout", delivery: (recent ? "R" : "B") + i, started,
    at: started + (i < (recent ? 4 : 10) ? 15 : 5), success: !recent || i < 50,
  }));
}
export const tasks = {
  "stripe/authorization_pattern_analysis": {
    ...base, question: "Did declines rise because brand mix changed?",
    requires: "Choose currency and adjacent windows. Only known card network decisions are compared.",
    options: { ...scope, baselineStart: now - 200, duration: 100 },
    expected: { "baseline.declineRate": 0.1, "recent.declineRate": 0.4, recentAtBaselineWeights: 0.1,
      "commonAttribution.mixEffect": 3, "commonAttribution.withinBrandEffect": 0 },
    async mock({ path }) {
      if (path !== "/v1/charges") throw Error("unexpected");
      return list(path, [...charges(true), ...charges(false)]);
    },
  },
  "stripe/balance_fund_flow_reconciliation": {
    ...base, question: "Did an interval diverge even though closing balance reconciles?",
    requires: "Provide one ledger with net movements and observed balances for a single currency.",
    options: { ...scope, opening: { at: now - 300, balanceMinor: 100 },
      checkpoints: [{ at: now - 200, balanceMinor: 115 }, { at: now, balanceMinor: 150 }],
      entries: [{ entry: "E1", at: now - 200, netMinor: 20 }, { entry: "E2", at: now, netMinor: 30 }] },
    expected: { overallDifferenceMinor: 0, firstDifferenceAt: 1699999800, "intervals.0.differenceMinor": -5,
      "excursions.0.peakMinor": -5, "excursions.0.reconciledAt": now },
  },
  "stripe/card_cancellation_verifier": {
    ...base, question: "Which pending authorizations came before or after the cancellation?",
    requires: "Supply dated card state changes. Creation times cannot establish when settlement occurred.",
    options: { ...range, card: "ic_A", history: [{ card: "ic_A", at: now - 7200, state: "canceled" }] },
    expected: { "pending.0.relation": "after", "pending.1.relation": "after", "pending.2.relation": "before",
      "afterExposure.minCount": 2, "afterExposure.firstCertainDelaySeconds": 3600, "afterExposure.maxMinor": null },
    async mock({ path, query }) {
      if (path !== "/v1/issuing/authorizations" || query.card !== "ic_A") throw Error("unexpected");
      return list(path, [0, 3600, 10800].map(offset => ({ id: "iauth_" + offset, object: "issuing.authorization",
        currency: "usd", card: { id: "ic_A", object: "issuing.card", livemode: false, status: "canceled" },
        created: now - offset, status: "pending" })));
    },
  },
  "stripe/dispute_portfolio_review": {
    ...base, question: "How much of decided dispute value had been lost by cutoff?",
    requires: "Select creation dates and currency. Provide dated revisions for any historical cutoff.",
    options: { ...range, cutoff: now - 100, revisions: [
      { dispute: "du_A", at: now - 600, currency: "usd", amountMinor: 60, status: "needs_response" },
      { dispute: "du_A", at: now - 300, currency: "usd", amountMinor: 60, status: "lost" },
      { dispute: "du_B", at: now - 500, currency: "usd", amountMinor: 40, status: "won" },
    ] },
    expected: { decidedMinor: 100, lossShare: 0.6, openMinor: 0,
      "openScenarios.lossShareIfAllWon": 0.6, "openScenarios.majorityLossWitness": [] },
    async mock({ path }) {
      if (path !== "/v1/disputes") throw Error("unexpected");
      return list(path, [dispute("du_A", 60, "lost"), dispute("du_B", 40, "won")]);
    },
  },
  "stripe/fraud_coverage_gap_analysis": {
    ...base, question: "Which disputes had an earlier warning for the same charge?",
    requires: "Choose currency and dispute creation start. Earlier warnings do not prove prevention.",
    options: { ...range }, expected: { withPrior: 1, "disputes.0.leadSeconds": 10800, "disputes.0.after": 1,
      "firstDisputeWindows.frontier.0.seconds": 10800 },
    async mock({ path }) {
      if (path === "/v1/disputes") return list(path, [dispute("du_A", 60, "lost")]);
      if (path !== "/v1/radar/early_fraud_warnings") throw Error("unexpected");
      return list(path, [0, 7200, 14400].map(t => ({ id: "issfr_" + t, object: "radar.early_fraud_warning",
        charge: "ch_A", created: now - t })));
    },
  },
  "stripe/payment_3ds_diagnosis": {
    ...base, question: "Did the selected payment attempt open and return from customer action?",
    requires: "Provide a charge ID and charge-linked app events. Return telemetry may be incomplete.",
    options: { ...scope, attempt: "ch_A", returnsComplete: false, events: [
      { attempt: "ch_A", at: now - 100, stage: "required" }, { attempt: "ch_A", at: now - 90, stage: "opened" },
      { attempt: "ch_B", at: now - 30, stage: "succeeded" },
    ] },
    expected: { lastStages: ["opened"], returnEvidence: "unknown", currentActionPresent: true, excludedAttempts: 1,
      "handoff.review": "check_return_coverage", "handoff.requirementToOpen.maxSeconds": 10 },
    async mock({ path }) {
      if (path === "/v1/charges/ch_A") return response({ object: "charge", id: "ch_A", currency: "usd",
        livemode: false, payment_intent: "pi_A", created: now - 200 });
      if (path !== "/v1/payment_intents/pi_A") throw Error("unexpected");
      return response({ object: "payment_intent", id: "pi_A", livemode: false, currency: "usd", latest_charge: "ch_A",
        status: "requires_action", next_action: { type: "redirect_to_url", redirect_to_url: { url: "https://example.invalid" } } });
    },
  },
  "stripe/price_migration_verifier": {
    ...base, question: "Was the first regular line on the new price billed as expected?",
    requires: "Supply target unit price, quantities and invoice lines with adjustments identified.",
    options: { ...scope, price: "new", unitMinor: 10, changeAt: now - 300, items: [{ item: "A", quantity: 2 }],
      lines: [5, 19, 20].map((subtotalMinor, i) => ({ line: "L" + i, item: "A", at: now - 200 + i,
        type: i ? "regular" : "adjustment", price: "new", subtotalMinor })) },
    expected: { "items.0.differenceMinor": -1, "items.0.result": "wrong_subtotal", "excluded.0.reason": "adjustment",
      "subtotalExposure.underMinor.min": "1" },
  },
  "stripe/terminal_fleet_audit": {
    ...base, question: "Are any readers assigned to the wrong store despite matching totals?",
    requires: "Provide dated expected reader and location IDs. Registration does not establish physical presence.",
    options: { live: false, expectedAt: now - 100, expected: [{ reader: "tmr_X", store: "tml_A" }, { reader: "tmr_Y", store: "tml_B" }] },
    expected: { missing: 0, "readers.0.result": "moved", "readers.1.result": "moved",
      "storeBalance.maskedMismatches": 2, "storeBalance.shortfall": 0 },
    async mock({ path }) {
      if (path !== "/v1/terminal/readers") throw Error("unexpected");
      return list(path, [{ object: "terminal.reader", id: "tmr_X", location: "tml_B" },
        { object: "terminal.reader", id: "tmr_Y", location: "tml_A" }]);
    },
  },
  "stripe/transaction_dispute_evidence_chain": {
    ...base, question: "Which first missing references block multiple Issuing disputes?",
    requires: "Supply lookup requests and returned references with stable local aliases.",
    options: { live: false, disputes: [{ dispute: "D1", transaction: "T1" }, { dispute: "D2", transaction: "T1" }],
      transactions: [{ requested: "T1", returned: null, authorization: null }], authorizations: [] },
    expected: { verified: [], pending: [{ kind: "transaction", reference: "T1", returned: null,
      reason: "inconclusive", disputes: ["D1", "D2"] }] },
  },
  "stripe/webhook_delivery_lag_vs_edge": {
    ...base, question: "Is the apparent delay improvement accompanied by more unresolved deliveries?",
    requires: "Provide destination delivery attempts including failed ones and an equal follow-up horizon.",
    options: { live: false, destination: "checkout", baselineStart: now - 300, duration: 100, followUp: 100,
      delayThreshold: 10, completeThrough: now, complete: true, attempts: [...deliveries(false), ...deliveries(true)] },
    expected: { "baseline.delayedShare": 0.1, "recent.delayedShare": 0.08, "recent.pending": 50 },
  },
};
