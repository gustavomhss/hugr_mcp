// Synthetic account, one currency, a half-open creation window and two pages
// of three at most. Per-row arithmetic only. No boundary balances supplied.
// https://docs.stripe.com/api/balance_transactions/list
// https://docs.stripe.com/api/balance_transactions/object
import { type Read, ReadFailure } from "../replay.js";

export const host = { accountAlias: "test-shop", livemode: false, currency: "usd",
  windowStart: 1700000000, windowEnd: 1700003600 };
const args = { windowStart: host.windowStart, currency: host.currency };
const path = "/v1/balance_transactions";
const query = { currency: "usd", "created[gte]": "1700000000", "created[lt]": "1700003600", limit: "3" };
function row(id: string, offset: number, amount: number, fee: number, net: number, status = "available") {
  return { object: "balance_transaction", id, created: host.windowStart + offset,
    currency: host.currency, status, amount, fee, net };
}
function page(data: unknown[], has_more = false, after?: string): Read {
  return { path, query: after ? { ...query, starting_after: after } : query,
    result: { object: "list", url: path, has_more, data } };
}
const first = [row("txn_A", 3599, 1000, 45, 955, "pending"), row("txn_B", 800, -300, 0, -300),
  row("txn_C", 500, 800, 40, 760)];
const next = [row("txn_D", 500, -200, 0, -200), row("txn_E", 0, 500, 20, 480)];

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "signed_postings", args, reads: [
    page([{ ...first[0], description: "private-fixture" }, ...first.slice(1)], true),
    page(next, false, "txn_C")],
    expected: "usd minor units, test postings only: 5 rows amount:1800 fees:105 net:1695 (available:740 pending:955)" },
  { name: "empty_window", args, reads: [page([])],
    expected: "usd minor units, test postings only: 0 rows amount:0 fees:0 net:0 (available:0 pending:0)" },
  { name: "offsetting_errors", args, reads: [page([row("txn_F", 200, 800, 30, 771), row("txn_G", 100, 800, 30, 769)])],
    expected: "usd minor units, test postings only: unavailable:net_mismatch" },
  { name: "page_limit", args, reads: [page(first, true),
    page([row("txn_H", 500, 100, 5, 95, "pending"), ...next], true, "txn_C")],
    expected: "usd minor units, test postings only: partial:page_limit total unknown, 6 rows amount:1900 fees:110 net:1790 (available:740 pending:1050)" },
  { name: "wrong_currency", args, reads: [page([{ ...first[0], currency: "eur" }])],
    expected: "usd minor units, test postings only: unavailable:scope_mismatch" },
  { name: "cursor_timeout", args, reads: [page(first, true),
    { path, query: { ...query, starting_after: "txn_C" }, result: new ReadFailure("timeout") }],
    expected: "usd minor units, test postings only: partial:timeout total unknown, 3 rows amount:1500 fees:85 net:1415 (available:460 pending:955)" },
];
