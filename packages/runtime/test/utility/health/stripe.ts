// Synthetic test-mode Terminal reader list for one scoped account and location.
// Two pages of five at most. A null networking status is unknown.
// https://docs.stripe.com/api/terminal/readers/list
// https://docs.stripe.com/api/terminal/readers/object
import { type Read, ReadFailure } from "../replay.js";

export const host = { accountAlias: "demo-shop", location: "tml_Shop", livemode: false };
const args = { location: host.location };
const path = "/v1/terminal/readers";
const query = { location: host.location, limit: "5" };
function reader(id: string, status: string | null) {
  return { id, object: "terminal.reader", location: host.location, livemode: false, status, label: "private-fixture" };
}
function page(data: unknown[], has_more = false, after?: string): Read {
  return { path, query: after ? { ...query, starting_after: after } : query,
    result: { object: "list", url: path, data, has_more } };
}
const first = page([reader("tmr_A", "online"), reader("tmr_B", "offline"), reader("tmr_C", "online"),
  reader("tmr_D", null), reader("tmr_E", "online")], true);

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "mixed_two_pages", args, reads: [first, page([reader("tmr_F", "offline"), reader("tmr_G", "online")], false, "tmr_E")],
    expected: "total:7 online:4 offline:2 unknown:1" },
  { name: "empty_location", args, reads: [page([])], expected: "total:0 online:0 offline:0 unknown:0" },
  { name: "unknown_status", args, reads: [page([reader("tmr_M", null)])], expected: "total:1 online:0 offline:0 unknown:1" },
  { name: "page_limit", args, reads: [first, page(["F", "G", "H", "I", "J"].map(id => reader("tmr_" + id, "offline")), true, "tmr_E")],
    expected: "partial:page_limit observed:10 online:3 offline:6 unknown:1" },
  { name: "wrong_location", args, reads: [page([{ ...reader("tmr_A", "online"), location: "tml_Other" }])],
    expected: "unavailable:scope_mismatch" },
  { name: "cursor_timeout", args, reads: [first, { path, query: { ...query, starting_after: "tmr_E" }, result: new ReadFailure("timeout") }],
    expected: "partial:timeout observed:5 online:3 offline:1 unknown:1" },
];
