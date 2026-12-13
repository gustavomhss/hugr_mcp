import { host } from "../completion/required_field_audit.js";

export const id = "pagerduty/required_field_audit";

const args = { scopeAlias: host.scopeAlias };
const query = { ...args, capturedAt: String(host.capturedAt) };
const manifest = {
  path: "fixture:pd-field-manifest", query,
  result: {
    ...host, requiredFields: ["tier", "dashboard", "escalation"],
    services: [
      { alias: "settlement", teamAlias: "finance" },
      { alias: "gateway", teamAlias: "edge" },
      { alias: "ledger", teamAlias: "finance" },
    ],
  },
};

function presence(records: { service: string; field: string; state: "present" | "missing" | "unknown" }[]) {
  return { path: "fixture:pd-field-presence", query, result: { ...host, records } };
}

export const cases: import("../operations/targets.js").Target["fixture"]["cases"] = [
  {
    name: "payment_services_handoff", args,
    reads: [manifest, presence([
      { service: "settlement", field: "dashboard", state: "missing" },
      { service: "ledger", field: "tier", state: "present" },
      { service: "gateway", field: "dashboard", state: "missing" },
      { service: "settlement", field: "tier", state: "present" },
      { service: "gateway", field: "escalation", state: "present" },
      { service: "ledger", field: "dashboard", state: "present" },
      { service: "gateway", field: "tier", state: "missing" },
      { service: "settlement", field: "escalation", state: "present" },
      { service: "ledger", field: "escalation", state: "missing" },
    ])],
    expected: "presence only, missing 4/9 known, unknown 0, gaps gateway/tier,gateway/dashboard,ledger/escalation,settlement/dashboard",
  },
  {
    name: "incomplete_shift_export", args,
    reads: [manifest, presence([
      { service: "settlement", field: "escalation", state: "missing" },
      { service: "ledger", field: "dashboard", state: "unknown" },
      { service: "gateway", field: "tier", state: "present" },
      { service: "ledger", field: "tier", state: "missing" },
      { service: "settlement", field: "dashboard", state: "present" },
      { service: "gateway", field: "dashboard", state: "present" },
      { service: "gateway", field: "escalation", state: "unknown" },
    ])],
    expected: "presence only, missing 2/5 known, unknown 4, gaps ledger/tier,settlement/escalation",
  },
];

export const question = "For the on-call handoff, which required service fields are missing, and how complete is our evidence? Check each listed service against every required field. Count present and missing pairs as known. Count omitted pairs and explicit unknowns as unknown. List only explicitly missing pairs as service/field, alphabetically by service alias and then in manifest field order, separated by commas without spaces. Reply exactly: presence only, missing <missing>/<known> known, unknown <unknown>, gaps <list>";
