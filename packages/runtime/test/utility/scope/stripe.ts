// Two adjacent test-mode creation cohorts, one GET each. At most five newest
// rows per cohort. Status is observed at read time, never a historical decision.
// https://docs.stripe.com/api/issuing/authorizations/list
// https://docs.stripe.com/api/issuing/authorizations/object
import { type Read, ReadFailure } from "../replay.js";

export const host = { accountAlias: "test-cohorts", livemode: false, startAt: 1700000000, cohortSeconds: 3600 };
const args = { startAt: host.startAt, cohortSeconds: host.cohortSeconds };
const path = "/v1/issuing/authorizations";
const early = { "created[gte]": "1700000000", "created[lt]": "1700003600", limit: "5" };
const late = { "created[gte]": "1700003600", "created[lt]": "1700007200", limit: "5" };
function row(key: string, offset: number, status: string) {
  return { id: "iauth_" + key, object: "issuing.authorization", livemode: false,
    created: host.startAt + offset, status, metadata: { note: "private-fixture" } };
}
function page(query: typeof early, data: unknown[], has_more = false): Read {
  return { path, query, result: { object: "list", url: path, data, has_more } };
}
const first = page(early, [row("A", 3599, "closed"), row("B", 500, "expired"), row("C", 0, "closed")]);
const second = page(late, [row("D", 7199, "pending"), row("E", 4000, "reversed"), row("F", 3600, "pending")]);

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "adjacent_cohorts", args, reads: [first, second],
    expected: "test snapshot only closed/expired/pending/reversed earlier:2/1/0/0 later:0/0/2/1" },
  { name: "empty_cohorts", args, reads: [page(early, []), page(late, [])],
    expected: "test snapshot only closed/expired/pending/reversed earlier:0/0/0/0 later:0/0/0/0" },
  { name: "newest_five", args, reads: [first, page(late, [
    row("G", 7100, "closed"), row("H", 7000, "closed"), row("I", 6500, "expired"),
    row("J", 6200, "pending"), row("K", 5000, "reversed")], true)],
    expected: "test snapshot only closed/expired/pending/reversed earlier:2/1/0/0 later:2/1/1/1(partial, total unknown)" },
  { name: "outside_window", args, reads: [page(early, [row("L", 3600, "closed")]), second],
    expected: "test snapshot only closed/expired/pending/reversed earlier:unavailable:scope_mismatch later:0/0/2/1" },
  { name: "duplicate_across_cohorts", args, reads: [first, page(late, [row("A", 4000, "closed")])],
    expected: "test snapshot only closed/expired/pending/reversed earlier:unavailable:duplicate later:unavailable:duplicate" },
  { name: "later_timeout", args, reads: [first, { path, query: late, result: new ReadFailure("timeout") }],
    expected: "test snapshot only closed/expired/pending/reversed earlier:2/1/0/0 later:unavailable:timeout" },
];
