import { host } from "../completion/schema_deploy_gate.js";

export const id = "supabase/schema_deploy_gate";
const args = { scopeAlias: host.scopeAlias };
const query = { ...args, capturedAt: String(host.capturedAt) };
const plan = "fixture:schema_deploy_gate";
const applications = "fixture:migration_applications";

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "billing_rollout",
    args,
    reads: [
      { path: plan, query, result: { ...host, source: plan, selectionState: "complete",
        aliases: ["invoices", "charges", "tax_rates", "receipts", "refunds", "credits", "audit_log"] } },
      { path: applications, query, result: { ...host, source: applications, coverage: "complete", rows: [
        { alias: "audit_log", state: "applied" },
        { alias: "charges", state: "applied" },
        { alias: "credits", state: "confirmed_not_applied" },
        { alias: "invoices", state: "applied" },
        { alias: "receipts", state: "applied" },
        { alias: "refunds", state: "applied" },
        { alias: "tax_rates", state: "confirmed_not_applied" },
      ] } },
    ],
    expected: "Execution order unknown. complete selection, applied 5/7, prefix 2, gaps 2, applied after gap 3, unknown 0",
  },
  {
    name: "warehouse_rollout",
    args,
    reads: [
      { path: plan, query, result: { ...host, source: plan, selectionState: "complete",
        aliases: ["sites", "bins", "vendors", "stock", "transfers", "returns"] } },
      { path: applications, query, result: { ...host, source: applications, coverage: "partial", rows: [
        { alias: "stock", state: "confirmed_not_applied" },
        { alias: "returns", state: "applied" },
        { alias: "sites", state: "applied" },
        { alias: "transfers", state: "unknown" },
        { alias: "vendors", state: "applied" },
      ] } },
    ],
    expected: "Execution order unknown. partial selection, applied 3/6, prefix 1, gaps 1, applied after gap 1, unknown 2",
  },
];

export const question = "How much of the planned migration sequence is confirmed applied? Match application records by alias in plan order. Use the full plan length as the denominator. Selection is partial if either source is partial, otherwise complete. Count consecutive applied entries from the start as the prefix. Missing records and explicit unknowns stop the prefix and count as unknown. Only confirmed_not_applied counts as a gap. Count each applied entry following any confirmed gap once. Reply exactly: Execution order unknown. <selection> selection, applied <count>/<total>, prefix <count>, gaps <count>, applied after gap <count>, unknown <count>";
