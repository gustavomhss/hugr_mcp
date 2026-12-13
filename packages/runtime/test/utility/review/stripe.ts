// One simulated test-mode GET, unexpanded account, up to 12 aliases per category.
// Compare lists within one response only. No chronology or readiness inference.
// https://docs.stripe.com/api/capabilities/retrieve
// https://docs.stripe.com/api/capabilities/object
import { type Read, ReadFailure } from "../replay.js";

export const host = { account: "acct_TestReview", capability: "transfers", livemode: false };
const args = { capability: host.capability };
const path = "/v1/accounts/acct_TestReview/capabilities/transfers";
const empty = { currently_due: [], past_due: [], eventually_due: [], pending_verification: [] };
const capability = {
  object: "capability", account: host.account, id: host.capability, status: "active", requested: true,
  requirements: empty, future_requirements: empty,
};
function get(patch: object): Read {
  return { path, result: { ...capability, ...patch } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "overlapping_categories", args, reads: [get({
    status: "inactive",
    requirements: { currently_due: ["field_a", "field_b"], past_due: ["field_a"],
      eventually_due: ["field_a", "field_b"], pending_verification: [], errors: [{ reason: "private-fixture" }] },
    future_requirements: { currently_due: ["field_b", "field_c"], past_due: [],
      eventually_due: ["field_b", "field_c", "field_d"], pending_verification: ["field_e"] },
  })], expected: "inactive current/future/shared currently_due:2/2/1 past_due:1/0/0 eventually_due:2/3/1 pending_verification:0/1/0 snapshot only" },
  { name: "explicit_empty", args, reads: [get({})],
    expected: "active current/future/shared currently_due:0/0/0 past_due:0/0/0 eventually_due:0/0/0 pending_verification:0/0/0 snapshot only" },
  { name: "future_missing", args, reads: [get({ future_requirements: null })],
    expected: "active current/future/shared currently_due:0/?/? past_due:0/?/? eventually_due:0/?/? pending_verification:0/?/? snapshot only, ? unknown" },
  { name: "one_list_missing", args, reads: [get({ status: "pending", requirements: {
    currently_due: [], eventually_due: [], pending_verification: ["field_c"] },
  })], expected: "pending current/future/shared currently_due:0/0/0 past_due:?/0/? eventually_due:0/0/0 pending_verification:1/0/0 snapshot only, ? unknown" },
  { name: "account_mismatch", args, reads: [get({ account: "acct_Other" })], expected: "unavailable:scope_mismatch" },
  { name: "timeout", args, reads: [{ path, result: new ReadFailure("timeout") }], expected: "unavailable:timeout" },
];
