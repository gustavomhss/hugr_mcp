// Synthetic records only. Pass the question's scope at startup, then call with {}.
import { zoneRecord } from "../cloudflare.examples.mjs";
const now = 1700000000, accountId = "a".repeat(32), account = "shop";
const tag = n => String(n).repeat(32);
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const rows = (rows, complete = true) => ({ rows, complete });
const span = (from, to) => ({ start: now - 3600 + from * 60, end: now - 3600 + to * 60 });
const window = span(0, 60), service = "orders", dataset = "spring", event = "eventX";
const host = { type: "domain", value: "hostX" }, address = { type: "address", value: "addressX" };
const queue = "orders", monitor = "checkout", message = "mailA", profileId = id(2), version = "policyA";
const zoneId = tag(1), rulesetId = tag(2), zone = "store", series = "requests", category = "one";
const date = new Date((now - 60) * 1000).toISOString();
const sample = { now, query: {} };
function reply(result, result_info) {
  return { body: { success: true, errors: [], messages: [], result, result_info }, headers: new Headers() };
}
function page(result) {
  return reply(result, { count: result.length, page: 1, per_page: 50, total_count: result.length });
}
export const tasks = {
  "cloudflare/bgp_anomaly_investigation": {
    ...sample, question: "Which routing notices belong in the service interruption chronology?",
    requires: "Authorized dated service assignments and recorded notice timestamps. Coincidence alone gives no cause.",
    options: { account, service, window,
      inventory: { account, service, complete: true, assignments: [{ prefix: "p", active: span(-120, 80) }] },
      notices: rows([{ id: "early", prefix: "p", at: span(-60, 0).start },
        { id: "during", prefix: "p", at: span(30, 40).start }, { id: "later", prefix: "p", at: null }]) },
    expected: { "timeline.0.classification": "outside_window", "timeline.1.classification": "coincides",
      "timeline.2.classification": "time_unknown" },
  },
  "cloudflare/campaign_ioc_investigation": {
    ...sample, question: "Which open account cases have documented links to this event?",
    requires: "Typed aliases in the event ledger and existing account case references with their recorded state.",
    options: { account, dataset, event, indicators: rows([{ id: "iA", dataset, event, ...host },
      { id: "iB", dataset, event, ...address }]),
      issues: { account, ...rows([{ id: "caseA", state: "open", references: [host, address] },
        { id: "caseB", state: "resolved", references: [host] }]) } },
    expected: { "open.0.issue": "caseA", "open.0.indicators.1": "iB", "resolved.0.issue": "caseB" },
  },
  "cloudflare/dlp_violation_triage": {
    ...sample, question: "Which DLP requirements failed or still need a Gateway reference check?",
    requires: "Account/profile IDs, approved version and requirements, plus independent Gateway reference records.",
    options: { accountId, profileId, version, approved: { accountId, profileId, version,
      entries: [{ id: id(3), requireValidation: true }], rules: [id(4)] },
      references: { accountId, profileId, at: now - 20, ...rows([], false) } },
    async mock({ path }) {
      if (path === "/client/v4/accounts/" + accountId + "/dlp/profiles/" + profileId)
        return reply({ id: profileId, type: "custom", name: "Example", created_at: date, updated_at: date,
          allowed_match_count: 0, ocr_enabled: false, entries: [{ id: id(3), type: "custom", name: "Sample",
            created_at: date, updated_at: date, enabled: false, pattern: { regex: "[0-9]{16}", validation: "luhn" } }] });
      throw Error("unexpected read");
    },
    expected: { "entries.0.status": "deviation", "rules.0.status": "pending" },
  },
  "cloudflare/emergency_network_triage": {
    ...sample, question: "Which previously unique tunnel references became ambiguous?",
    requires: "An earlier authorized route and tunnel inventory. Current Magic configuration cannot establish traffic.",
    options: { accountId, before: { accountId, at: now - 30, routes: rows([{ id: tag(1), nextHop: "192.0.2.1" }]),
      tunnels: rows([{ id: tag(2), cloudflare: "192.0.2.1", customer: "192.0.2.2" }]) } },
    async mock({ path }) {
      const base = "/client/v4/accounts/" + accountId + "/magic/";
      if (path === base + "routes") return reply({ routes: [{ id: tag(1), prefix: "198.51.100.0/24", priority: 100, nexthop: "192.0.2.1" }] });
      if (path === base + "gre_tunnels") return reply({ gre_tunnels: [
        { id: tag(2), name: "example-gre", interface_address: "192.0.2.5/31",
          cloudflare_gre_endpoint: "192.0.2.1", customer_gre_endpoint: "192.0.2.2" }] });
      if (path === base + "ipsec_tunnels") return reply({ ipsec_tunnels: [
        { id: tag(3), name: "example-ipsec", interface_address: "192.0.2.7/31",
          cloudflare_endpoint: "192.0.2.1", customer_endpoint: "192.0.2.3" }] });
      throw Error("unexpected read");
    },
    expected: { "routes.0.change": "new_ambiguity", "routes.0.after.candidates.1.side": "cloudflare" },
  },
  "cloudflare/identity_incident_triage": {
    ...sample, question: "Which applications explicitly list the absent provider as their only choice?",
    requires: "Account and provider IDs. The authentication outcome remains unknown.",
    options: { accountId, providerId: id(1) },
    async mock({ path }) {
      const base = "/client/v4/accounts/" + accountId + "/access/";
      if (path === base + "identity_providers") return page([]);
      if (path === base + "apps") return page([
        { type: "self_hosted", domain: "one.example.org", id: id(3), allowed_idps: [id(1)] },
        { type: "self_hosted", domain: "two.example.org", id: id(4), allowed_idps: [id(1), id(2)] },
        { type: "self_hosted", domain: "three.example.org", id: id(5) },
      ]);
      throw Error("unexpected read");
    },
    expected: { present: false, applicationCount: 3, authentication: "unknown", "onlyReferenceMissing.0": "r993224b4fe85990df64d" },
  },
  "cloudflare/incident_triage": {
    ...sample, question: "How many minutes of the covered hour had a recorded interruption?",
    requires: "Absolute coverage and interruption intervals from one monitor.",
    options: { monitor, window, observations: { monitor, coverage: [span(0, 20), span(30, 60)],
      interruptions: [span(5, 15), span(10, 20)], interruptionsComplete: true } },
    expected: { coveredMinutes: 50, interruptedMinutes: 15, percentOfCoverage: 30,
      "gaps.0.start": 1699997600, "gaps.0.end": 1699998200 },
  },
  "cloudflare/platform_incident_triage": {
    ...sample, question: "Did the queue accumulate work while missing the one-minute target?",
    requires: "Independent flow totals and both queue balances for the same period.",
    options: { queue, window: span(59, 60), target: 100, ledger: { queue, window: span(59, 60), opening: 0,
      arrivals: 120, completions: 60, discarded: 0, closing: 60 } },
    expected: { shortfall: 40, growth: 60, residual: 0, assessment: "accumulation" },
  },
  "cloudflare/threat_triage": {
    ...sample, question: "Which message references need review after the 24-hour validity limit?",
    requires: "Existing account verdicts and message findings linked by opaque address aliases.",
    options: { account, message, ttlSeconds: 86400, findings: { account, message,
      ...rows(["first", "second", "third"].map(id => ({ id, address: "link" }))) },
      history: { account, ...rows([{ id: "prior", address: "link", at: now - 108000, verdict: "clean" }]) } },
    expected: { pending: 1, "references.0.status": "expired", "references.0.findings.2": "third",
      "references.0.ageSeconds": 108000 },
  },
  "cloudflare/waf_incident_triage": {
    ...sample, question: "Which custom rules changed even though the enabled count stayed the same?",
    requires: "Account, zone, custom ruleset and approved version IDs. Unsupported actions remain pending.",
    options: { accountId, zoneId, rulesetId, approvedVersion: "1" },
    async mock({ path }) {
      const base = "/client/v4/zones/" + zoneId;
      if (path === base) return reply(zoneRecord(zoneId, accountId));
      const resource = base + "/rulesets/" + rulesetId;
      const shared = { id: rulesetId, name: "Example", last_updated: date, phase: "http_request_firewall_custom", kind: "zone" };
      if (path === resource + "/versions/1") return reply({ ...shared, version: "1", rules: [
        { id: tag(3), last_updated: date, version: "1", enabled: true, action: "log" },
        { id: tag(4), last_updated: date, version: "1", enabled: false, action: "block" }] });
      if (path === resource) return reply({ ...shared, version: "2", rules: [
        { id: tag(4), last_updated: date, version: "2", enabled: true },
        { id: tag(3), last_updated: date, version: "2", enabled: false, action: "log" }] });
      throw Error("unexpected read");
    },
    expected: { "rules.0.enabled": "changed", "rules.1.enabled": "changed", "rules.1.action": "pending",
      "rules.0.position": "changed" },
  },
  "cloudflare/waf_rule_investigation": {
    ...sample, question: "Which package A group modes changed since the approved review?",
    requires: "Two zone captures of legacy package groups with stable identity aliases.",
    options: { zone, package: "A", approved: { zone, at: now - 60, ...rows([{ package: "A", group: "G", mode: "on" }]) },
      current: { zone, at: now, ...rows([{ package: "B", group: "G", mode: "off" },
        { package: "A", group: "G", mode: "default_off" }]) } },
    expected: { "groups.0.status": "changed", "groups.0.current": "default_off" },
  },
  "cloudflare/weekly_threat_landscape": {
    ...sample, question: "Did category volume rise along with its percentage share?",
    requires: "Same-series percentages for equal periods. Independent numerator and denominator counts for volume.",
    options: { series, category,
      previous: { series, category, window: span(-60, 0), percent: 10, counts: { category: 100, total: 1000 } },
      current: { series, category, window, percent: 20, counts: { category: 80, total: 400 } } },
    expected: { changePoints: 10, changeOccurrences: -20, currentCounts: "consistent" },
  },
};
