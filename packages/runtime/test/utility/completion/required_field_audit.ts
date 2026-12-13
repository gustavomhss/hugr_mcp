// Independent local manifest and sparse presence records. No field values.
import { type Read, ReadFailure } from "../replay.js";

export const description = "Count missing and unknown handoff fields across selected services.";
export const limitation = /presence only/;
export const host = { scopeAlias: "shift-blue", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const query = { scopeAlias: "shift-blue", capturedAt: "1700003600" };
const base = { ...host, requiredFields: ["owner", "runbook"] };
const cart = { alias: "cart", teamAlias: "blue" };
const orders = { alias: "orders", teamAlias: null };
const manifest = { ...base, services: [cart, orders] };
const gap = { service: "cart", field: "runbook", state: "missing" };
const labels = { ...host, records: [
  { ...gap, service: "orders" }, gap,
  { service: "cart", field: "owner", state: "present" },
  { service: "orders", field: "owner", state: "missing" },
] };
const fields = (result: unknown): Read => ({ path: "fixture:pd-field-manifest", query, result });
const presence = (result: unknown): Read => ({ path: "fixture:pd-field-presence", query, result });

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "handoff_gaps", args, reads: [fields({ ...manifest, note: "private-fixture" }), presence(labels)],
    expected: "presence only, missing 3/4 known, unknown 0, gaps cart/runbook,orders/owner,orders/runbook" },
  { name: "partial_matrix", args, reads: [
    fields({ ...base, services: [cart] }), presence({ ...host, records: [gap] })],
    expected: "presence only, missing 1/1 known, unknown 1, gaps cart/runbook" },
  { name: "no_observations", args, reads: [
    fields({ ...base, services: [orders] }), presence({ ...host, records: [] })],
    expected: "presence only, unknown 2, no known fields" },
  { name: "misaligned", args, reads: [
    fields(manifest), presence({ ...host, records: [{ ...gap, field: "extra" }] })],
    expected: "presence only, unknown (malformed)" },
  { name: "missing_projection", args, reads: [fields(new ReadFailure("not_found"))],
    expected: "presence only, unknown (not_found)" },
  { name: "timeout", args, reads: [fields(manifest), presence(new ReadFailure("timeout"))],
    expected: "presence only, unknown (timeout)" },
];
