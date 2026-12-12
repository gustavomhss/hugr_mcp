import { type Read, ReadFailure } from "../replay.js";

// https://supabase.com/docs/guides/platform/billing-on-supabase (organization scope only).
// Local fixture port, no Supabase API. One synthetic ledger for a fixed [start,end)
// interval in epoch seconds. XTS minor units are test integers. Add-ons are subsets
// of gross usage charges. No rates, credits, refunds or net billing are modeled.
export const host = {
  scopeAlias: "demo", periodStart: 1_767_225_600, periodEnd: 1_769_904_000,
  projects: ["alpha", "beta", "gamma"],
};
const args = { periodStart: 1_767_225_600 };
const path = "fixture:project-usage-ledger";
const query = { scopeAlias: "demo", periodStart: "1767225600", periodEnd: "1769904000", projects: "alpha,beta,gamma" };
const alpha = { alias: "alpha", chargeState: "complete", observedGrossMinor: 170, observedAddonMinor: 35, budgetMinor: 150 };
const beta = { alias: "beta", chargeState: "complete", observedGrossMinor: 80, observedAddonMinor: 30, budgetMinor: 80 };
const gamma = { alias: "gamma", chargeState: "complete", observedGrossMinor: 0, observedAddonMinor: 0, budgetMinor: 60 };
const ledger = {
  scopeAlias: "demo", periodStart: 1_767_225_600, periodEnd: 1_769_904_000, currency: "XTS",
  basis: "nonnegative_gross_charges", selectionState: "complete", projects: [beta, gamma, alpha],
};
function entry(patch: object): Read {
  return { path, query, result: { ledger: { ...ledger, ...patch }, privateNote: "private-fixture" } };
}
export const cases: {
  name: string; args: Record<string, string | number | boolean>; reads: Read[]; expected: string;
}[] = [
  {
    name: "gross-includes-addons", args, reads: [entry({})],
    expected: "XTS minor units: observed gross=250, exact=250, complete=3/3, above budget=1/3 comparable. Synthetic ledger only",
  },
  {
    name: "partial-and-unavailable", args, reads: [entry({ projects: [
      { ...alpha, chargeState: "partial" }, beta,
      { ...gamma, chargeState: "unavailable", observedGrossMinor: null, observedAddonMinor: null },
    ] })],
    expected: "XTS minor units: observed gross=250, exact=unknown, complete=1/3, above budget=0/1 comparable. Synthetic ledger only",
  },
  {
    name: "partial-selection-zero", args, reads: [entry({ selectionState: "partial", projects: [gamma] })],
    expected: "XTS minor units: observed gross=0, exact=unknown, complete=1/3, above budget=0/1 comparable. Synthetic ledger only",
  },
  {
    name: "no-budgets", args, reads: [entry({ projects: ledger.projects.map(p => ({ ...p, budgetMinor: null })) })],
    expected: "XTS minor units: observed gross=250, exact=250, complete=3/3, above budget=unknown. Synthetic ledger only",
  },
  {
    name: "wrong-interval", args, reads: [entry({ periodEnd: 1_769_904_001 })],
    expected: "Synthetic ledger unavailable: scope_mismatch",
  },
  {
    name: "ledger-timeout", args, reads: [{ path, query, result: new ReadFailure("timeout") }],
    expected: "Synthetic ledger unavailable: timeout",
  },
];
