// Synthetic host projection of a normalized offline snapshot. No Stripe endpoint.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Count explicitly linked pending authorizations for a card alias.";
export const limitation = /Supplied references only/;
export const host = {
  "scopeAlias": "demo",
  "focalCardAlias": "blue",
  "capturedAt": 1700086400
};
const args = { focalCardAlias: host.focalCardAlias };
const path = "fixture:stripe/card_cancellation_verifier";
const query = { scopeAlias: "demo", focalCardAlias: "blue" };
const linked = { alias: "first", cardRef: { state: "known", alias: "blue" },
  createdAt: null, approved: null, status: "pending" };
const closed = { ...linked, alias: "second", status: "closed" };
const other = { ...linked, alias: "third", cardRef: { state: "known", alias: "red" } };
const data = { cardState: "complete", authorizationsState: "complete",
  card: { result: "found", returnedAlias: "blue", status: "inactive", createdAt: null },
  authorizations: [linked, closed, other] };
const snapshot = { ...host, basis: "supplied_card_authorization_evidence" };
function sample(fields: object, extra: object = {}): Read {
  return { path, query, result: { source: path, snapshot: { ...snapshot, ...fields }, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "linked", args, reads: [sample(data, { note: "private-fixture" })],
    expected: "Supplied references only: card matched/inactive, complete selection, pending 1/2 comparable, unresolved 0, observed_pending" },
  { name: "missing", args, reads: [sample({ ...data, authorizationsState: "partial", authorizations: [closed, { ...linked, cardRef: { state: "unknown" } }] })],
    expected: "Supplied references only: card matched/inactive, partial selection, pending 0/1 comparable, unresolved 1, unknown" },
  { name: "other_only", args, reads: [sample({ ...data, cardState: "unavailable", card: { result: "unknown" }, authorizations: [other] })],
    expected: "Supplied references only: card unknown/unknown, complete selection, pending unknown (0 comparable), unresolved 0, no_pending_in_supplied_set" },
  { name: "wrong_scope", args, reads: [sample({ ...data, scopeAlias: "other" })],
    expected: "Supplied references only: unknown (scope_mismatch)" },
  { name: "source_failure", args, reads: [{ path, query, result: new ReadFailure("unavailable") }],
    expected: "Supplied references only: unknown (unavailable)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Supplied references only: unknown (timeout)" },
];
