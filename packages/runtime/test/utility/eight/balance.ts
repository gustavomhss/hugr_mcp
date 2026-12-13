import { host } from "../acquisition/stripe.js";
import type { Read } from "../replay.js";

export const id = "stripe/balance_fund_flow_reconciliation";
const args = { windowStart: host.windowStart, currency: host.currency };
const path = "/v1/balance_transactions";

function posting(id: string, offset: number, status: "available" | "pending", amount: number, fee: number, net: number) {
  return { object: "balance_transaction", id, created: host.windowStart + offset, currency: host.currency,
    status, amount, fee, net };
}

function page(data: ReturnType<typeof posting>[], has_more: boolean, after?: string): Read {
  return {
    path,
    query: { currency: host.currency, "created[gte]": String(host.windowStart), "created[lt]": String(host.windowEnd),
      limit: "3", ...(after ? { starting_after: after } : {}) },
    result: { object: "list", url: path, has_more, data },
  };
}

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "mixed_settlement_status",
    args,
    reads: [
      page([
        posting("txn_K97", 3560, "pending", 4250, 153, 4097),
        posting("txn_K96", 2921, "available", -1700, 0, -1700),
        posting("txn_K95", 1840, "available", 12750, 400, 12350),
      ], true),
      page([
        posting("txn_K94", 1840, "pending", -525, 0, -525),
        posting("txn_K93", 125, "available", 2300, 97, 2203),
      ], false, "txn_K95"),
    ],
    expected: "usd minor units, test postings only: 5 rows amount:17075 fees:650 net:16425 (available:12853 pending:3572)",
  },
  {
    name: "outflow_with_more_postings",
    args,
    reads: [
      page([
        posting("txn_R81", 3510, "available", -18000, 0, -18000),
        posting("txn_R80", 3290, "pending", 6400, 216, 6184),
        posting("txn_R79", 2753, "available", -1295, 0, -1295),
      ], true),
      page([
        posting("txn_R78", 2680, "available", 3200, 123, 3077),
        posting("txn_R77", 2250, "pending", -485, 0, -485),
        posting("txn_R76", 1997, "pending", 925, 57, 868),
      ], true, "txn_R79"),
    ],
    expected: "usd minor units, test postings only: partial:page_limit total unknown, 6 rows amount:-9255 fees:396 net:-9651 (available:-16218 pending:6567)",
  },
];

export const question = "What net movement do the test account's postings show for this window? Count every observed posting across both pages, including distinct IDs with the same timestamp. Check that each net equals amount minus fee. Sum signed amounts, fees and nets in minor units, splitting net by status. Reply exactly '<currency> minor units, test postings only: <count> rows amount:<amount> fees:<fees> net:<net> (available:<available> pending:<pending>)'. If the second page indicates more results, insert 'partial:page_limit total unknown, ' immediately before the count and report only observed sums.";
