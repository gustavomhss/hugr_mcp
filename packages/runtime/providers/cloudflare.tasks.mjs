// Scoped synthetic tasks. Preserve independent claims in host options only.
import { examples, physicalDevice, zoneRecord } from "./cloudflare.examples.mjs";

const audit = "cloudflare/account_security_investigation", fleet = "cloudflare/connectivity_investigation";
const posture = "cloudflare/device_posture_triage", dns = "cloudflare/dns_incident_triage";
const alerts = "cloudflare/sre_alert_investigation", worker = "cloudflare/worker_dependency_diagnosis";
const { accountId, account } = examples[audit].options;
const { start, end } = examples[fleet].query;
const { devices, ruleId } = examples[posture].options;
const policy = examples[alerts].options;
const script = examples[worker].options;
const reply = (result, result_info) => ({ body: { success: true, errors: [], messages: [], result, result_info }, headers: new Headers() });

export const tasks = {
  [audit]: {
    ...examples[audit],
    options: { accountId, account, lastSeconds: 600, history: "unavailable" },
    query: { account, start: 1699999400, end: 1700000000 },
    question: "Which audit events in the last ten minutes lack a recognizable actor?",
    requires: "Account and window only. Historical membership or token links require a ledger.",
    async mock(request) {
      const result = await examples[audit].mock(request);
      const event = result.body.result[0];
      return reply([event, { ...event, id: "e".repeat(32), actor: {} }], { count: "2" });
    },
    expected: { auditComplete: true, historyComplete: false, "events.0.state": "incomplete",
      "events.1.event": "event2", "events.1.state": "unknown_actor" },
  },
  [fleet]: {
    ...examples[fleet],
    now: end + 75,
    options: { accountId, fleet: "office", minutesApart: 2, devices: examples[fleet].options.devices },
    question: "Which site had devices switch from connected to disconnected over the last two sampled minutes?",
    requires: "Selected device IDs or names and their site assignments.",
    expected: { decision: "one_site_observed", "sites.0.site": "branch", "sites.0.disconnected": 1,
      "sites.0.compared": 1, "sites.0.eventIds.0": "change1" },
  },
  [posture]: {
    ...examples[posture],
    options: { accountId, group: "laptops", rule: "disk", ruleId, through: 1700000000,
      devices: "account_physical_devices", rosterCoverage: "complete",
      evaluations: { ruleId, coverage: "complete", sharedVersion: "one", rows: [
        { deviceId: devices[0].deviceId, at: start, passed: true },
        { deviceId: devices[0].deviceId, at: end, passed: false },
      ] } },
    async mock(request) {
      if (request.path === "/client/v4/accounts/" + accountId + "/devices/physical-devices")
        return reply([structuredClone(physicalDevice)], { count: 1, per_page: 32, cursor: "", total_count: null });
      return examples[posture].mock(request);
    },
    question: "Which current devices regressed on the same rule version within ten minutes?",
    requires: "Rule ID, cutoff, coverage and independently versioned evaluation results.",
    expected: { decision: "regressions_observed", "devices.0.status": "regression",
      "devices.0.latest.passed": false, "devices.0.previous.passed": true },
  },
  [dns]: {
    ...examples[dns],
    options: { accountId, zoneId: { name: "example.org" }, zone: "shop", plan: "cutover",
      desired: { relative: [{ name: "www", type: "A", value: "192.0.2.1" }] } },
    async mock(request) {
      if (request.path === "/client/v4/zones") return reply([
        zoneRecord(examples[dns].options.zoneId, accountId),
      ], { count: 1, total_count: 1, page: 1, per_page: 50 });
      return examples[dns].mock(request);
    },
    question: "Is the planned www A record configured in the selected zone?",
    requires: "Zone name and intended records for each selected owner and type.",
    expected: { decision: "difference", "sets.0.missing.0": "target1", "sets.0.extra.0": "_extra2" },
  },
  [alerts]: {
    ...examples[alerts],
    options: { accountId, account, policy: "certs", policyId: policy.policyId, start, end, through: end,
      destinations: policy.destinations, triggers: { coverage: "complete", rows: [
        { id: "expiry", at: start, destinations: ["ops"], historyIds: [policy.links[0].historyId] },
      ] }, receipts: "unavailable" },
    question: "Was a notification attempt recorded for this expiry trigger and destination?",
    requires: "Policy, destinations and trigger ledger with exact send IDs. Receipt confirmation needs destination records.",
    expected: { decision: "inconclusive", "traces.0.stage": "attempted", "traces.0.attempts.0": "attempt1",
      "issues.0": "partial_receipts", confirmedDestinations: 0 },
  },
  [worker]: {
    ...examples[worker],
    options: { accountId, account, ...examples[worker].query, script: script.script,
      versionId: "latest", approvals: "unavailable" },
    async mock(request) {
      if (request.path === "/client/v4/accounts/" + accountId + "/workers/scripts/orders-stage/versions")
        return reply({ items: [{ id: script.versionId }] });
      return examples[worker].mock(request);
    },
    question: "Do the latest Worker version's declared D1 and KV resource IDs resolve?",
    requires: "Account and script scope only. Environment approval needs a separate binding list.",
    expected: { decision: "inconclusive", complete: false, "bindings.0.mapping": "unknown",
      "bindings.0.identity": "verified", "bindings.1.identity": "verified" },
  },
};
