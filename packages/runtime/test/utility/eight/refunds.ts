import { host } from "../completion/ops_charge_refund_resolver.js";

export const id = "stripe/ops_charge_refund_resolver";
const ledger = "fixture:" + id;
const refunds = ledger + "/refunds";
const args = { currency: host.currency };
const query = { scopeAlias: host.scopeAlias, ...args };

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "split_returns",
    args,
    reads: [
      { path: ledger, query, result: { source: ledger, snapshot: { ...host, selectionState: "complete", cases: [
        { alias: "jacket", capturedMinor: 9500, expectedRefundMinor: 5000 },
        { alias: "scarf", capturedMinor: 1299, expectedRefundMinor: 1299 },
        { alias: "boots", capturedMinor: 7900, expectedRefundMinor: 1800 },
      ] } } },
      { path: refunds, query, result: { source: refunds, ...host, coverage: [
        { alias: "boots", state: "complete" },
        { alias: "jacket", state: "complete" },
        { alias: "scarf", state: "complete" },
      ], records: [
        { alias: "lining", charge: "jacket", status: "confirmed", amount: 1500 },
        { alias: "size", charge: "boots", status: "confirmed", amount: 2000 },
        { alias: "zip", charge: "jacket", status: "pending", amount: 1250 },
        { alias: "color", charge: "scarf", status: "confirmed", amount: 1299 },
        { alias: "sleeve", charge: "jacket", status: "confirmed", amount: 2250 },
      ] } },
    ],
    expected: "Comparable refunds only: complete USD minor units, confirmed 7049 vs expected 8099, pending 1250, below 1, above 1, incomplete 0, inconsistent 0",
  },
  {
    name: "subscription_credits",
    args,
    reads: [
      { path: ledger, query, result: { source: ledger, snapshot: { ...host, selectionState: "partial", cases: [
        { alias: "monthly", capturedMinor: 1999, expectedRefundMinor: 1999 },
        { alias: "annual", capturedMinor: 14900, expectedRefundMinor: 7400 },
        { alias: "addon", capturedMinor: 800, expectedRefundMinor: 750 },
      ] } } },
      { path: refunds, query, result: { source: refunds, ...host, coverage: [
        { alias: "annual", state: "partial" },
        { alias: "addon", state: "complete" },
        { alias: "monthly", state: "complete" },
      ], records: [
        { alias: "cancel", charge: "annual", status: "confirmed", amount: 6500 },
        { alias: "seats", charge: "addon", status: "confirmed", amount: 750 },
        { alias: "prorated", charge: "monthly", status: "confirmed", amount: 1599 },
        { alias: "adjustment", charge: "addon", status: "pending", amount: 100 },
        { alias: "remainder", charge: "monthly", status: "pending", amount: 400 },
      ] } },
    ],
    expected: "Comparable refunds only: partial USD minor units, confirmed 1599 vs expected 1999, pending 400, below 1, above 0, incomplete 1, inconsistent 1",
  },
];

export const question = "How do confirmed refunds compare with expected credits? Match refund records by charge to ledger aliases and sum each status separately per charge. Count a charge as inconsistent if expected or confirmed plus pending exceeds captured. Otherwise count it as incomplete if coverage is missing or not complete, or capture or expectation is unknown. Exclude both groups from all monetary totals and below/above counts. Count comparable charges whose confirmed sum falls below or above their own expectation. Report the ledger selectionState and integer amounts exactly as: Comparable refunds only: <selectionState> <currency> minor units, confirmed <total> vs expected <total>, pending <total>, below <count>, above <count>, incomplete <count>, inconsistent <count>";
