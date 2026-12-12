// Synthetic local handoff projection. No PagerDuty API or live data.
import { type Read, ReadFailure } from "../replay.js";

export const description = "List observed dependents and cycles in a synthetic on-call sketch.";
export const limitation = /supplied paths only/;
export const host = { scopeAlias: "shift-blue", capturedAt: 1700003600 };
const args = { scopeAlias: host.scopeAlias };
const path = "fixture:pd-dependency-sketch";
const query = { scopeAlias: "shift-blue", capturedAt: "1700003600" };
const base = { ...host, basis: "supplied_selected_service_dependencies", selectionState: "complete", focusAliases: ["stock"] };
const stock = { alias: "stock", state: "complete", dependsOn: [] };
const cart = { alias: "cart", state: "complete", dependsOn: ["stock", "orders"] };
const orders = { alias: "orders", state: "complete", dependsOn: ["cart"] };

export const cases: { name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string }[] = [
  { name: "handoff_sketch", args, reads: [{ path, query,
    result: { snapshot: { ...base, services: [stock, orders, cart, { ...stock, alias: "mail" }] }, note: "private-fixture" } }],
    expected: "supplied paths only, complete, direct cart, all cart,orders, no observed path mail, cycles 1" },
  { name: "partial_sketch", args, reads: [{ path, query,
    result: { snapshot: { ...base, services: [stock, { ...cart, state: "partial", dependsOn: ["stock"] }, { ...orders, state: "unavailable", dependsOn: [] }] } } }],
    expected: "supplied paths only, partial, direct cart, all cart, no observed path orders, cycles 0" },
  { name: "focus_alone", args, reads: [{ path, query,
    result: { snapshot: { ...base, services: [stock] } } }],
    expected: "supplied paths only, complete, no non-focus services, cycles 0" },
  { name: "dangling_alias", args, reads: [{ path, query,
    result: { snapshot: { ...base, services: [stock, cart] } } }],
    expected: "supplied paths only, unknown (malformed)" },
  { name: "missing_projection", args, reads: [{ path, query,
    result: new ReadFailure("not_found") }],
    expected: "supplied paths only, unknown (not_found)" },
  { name: "timeout", args, reads: [{ path, query,
    result: new ReadFailure("timeout") }],
    expected: "supplied paths only, unknown (timeout)" },
];
