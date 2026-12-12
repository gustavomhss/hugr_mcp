// Synthetic host projection, attested selection and aliases. No provider API.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Count primary field observations for selected intents labeled as requiring action.";
export const limitation = /Field presence only/;
export const host = { scopeAlias: "action-fields", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:stripe/action-fields";
const query = args;
const base = { ...host, basis: "supplied_payment_action_observations", selectionState: "complete" };
const first = { alias: "one", status: "requires_action", paymentMethod: { kind: "none" },
  nextAction: { kind: "redirect_to_url", redirectUrl: "present", returnUrl: "absent" } };
const second = { ...first, alias: "two", nextAction: { kind: "none" } };
const third = { ...second, alias: "three", status: "other" };
function projection(snapshot: unknown, extra = {}): Read {
  return { path, query, result: { snapshot, ...extra } };
}

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "separate_status", args, reads: [
    projection({ ...base, rows: [first, second, third] }, { note: "private-fixture" })],
    expected: "Field presence only. complete selection, 1 present, 1 absent, 0 unresolved, 1 other status" },
  { name: "partial", args, reads: [
    projection({ ...base, selectionState: "partial", rows: [first, { ...second, status: "unknown" }] })],
    expected: "Field presence only. partial selection, 1 present, 0 absent, 1 unresolved, 0 other status" },
  { name: "missing", args, reads: [
    projection({ ...base, selectionState: "unavailable", rows: [] })],
    expected: "Field presence only. selection unavailable" },
  { name: "duplicate", args, reads: [
    projection({ ...base, rows: [first, first] })],
    expected: "Field presence only. unavailable (malformed)" },
  { name: "wrong_selection", args, reads: [
    projection({ ...base, scopeAlias: "elsewhere", rows: [second] })],
    expected: "Field presence only. unavailable (scope_mismatch)" },
  { name: "timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Field presence only. unavailable (timeout)" },
];
