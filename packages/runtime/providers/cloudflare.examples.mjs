// Synthetic identifiers and Cloudflare API response projections.
const accountId = "a".repeat(32), zoneId = "b".repeat(32), actorId = "c".repeat(32);
const id = n => "f174e90a-fafe-4643-bbbc-4a0ed4fc841" + n;
const now = 1700000000, start = 1699999500, end = start + 120;
const iso = t => new Date(t * 1000).toISOString();
const account = "west", fleet = "office", group = "laptops", rule = "disk", policy = "certs";
const worker = "orders", version = "candidate", environment = "stage", zone = "shop", plan = "cutover";
const ok = (result, result_info) => ({ body: { success: true, errors: [], result, result_info }, headers: new Headers() });
const list = rows => ok(rows, { page: 1, per_page: 50, count: rows.length, total_count: rows.length });
const base = "/client/v4/accounts/" + accountId;

export const examples = {
  "cloudflare/account_security_investigation": {
    now, query: { account, start, end },
    options: { accountId, account, start, end, history: { coverage: "complete", start, end,
      links: [{ id: "membership", actorId, kind: "member", start, end: null }] } },
    async mock({ path }) {
      if (path === base + "/logs/audit") return ok([{ id: "d".repeat(32), action: { time: iso(start) },
        account: { id: accountId }, actor: { id: actorId, context: "dash", type: "user" } }], { count: 1 });
      throw Error("Unexpected request");
    },
  },
  "cloudflare/connectivity_investigation": {
    now, query: { fleet, start, end },
    options: { accountId, fleet, start, end, devices: [{ id: id(1), site: "branch" }] },
    async mock({ path }) {
      if (path === base + "/dex/devices/" + id(1) + "/fleet-status/over-time")
        return ok({ over_time: { status: [{ timestamp: iso(start), value: "connected" },
          { timestamp: iso(end), value: "disconnected" }] } });
      if (path === base + "/dex/warp-change-events")
        return list([{ device_id: id(1), account_tag: accountId, timestamp: iso(end), toggle: "off" }]);
      throw Error("Unexpected request");
    },
  },
  "cloudflare/device_posture_triage": {
    now, query: { rule, group, maxAgeSeconds: 600 },
    options: { accountId, group, rule, ruleId: id(2), through: now, rosterCoverage: "complete",
      devices: [{ deviceId: id(1), device: "lap" }], evaluations: { ruleId: id(2), coverage: "complete", rows: [
        { deviceId: id(1), at: start, version: "one", passed: true },
        { deviceId: id(1), at: end, version: "one", passed: false },
      ] } },
    async mock({ path }) {
      if (path === base + "/devices/posture/" + id(2)) return ok({ id: id(2) });
      if (path === base + "/devices/physical-devices/" + id(1)) return ok({ id: id(1) });
      throw Error("Unexpected request");
    },
  },
  "cloudflare/dns_incident_triage": {
    now, query: { zone, plan },
    options: { accountId, zoneId, zone, plan, desired: [
      { owner: "www", name: "www.example.org", type: "A", target: "new", value: "192.0.2.1" },
    ] },
    async mock({ path }) {
      const prefix = "/client/v4/zones/" + zoneId;
      if (path === prefix) return ok({ id: zoneId, account: { id: accountId }, name: "example.org" });
      if (path === prefix + "/dns_records") return list([{ id: "e".repeat(32), name: "www.example.org",
        type: "A", content: "192.0.2.2" }]);
      throw Error("Unexpected request");
    },
  },
  "cloudflare/sre_alert_investigation": {
    now, query: { policy, start, end },
    options: { accountId, account, policy, policyId: id(3), start, end, through: now,
      triggers: { coverage: "complete", rows: [{ id: "expiry", at: start, destinations: ["ops"] }] },
      destinations: [{ alias: "ops", type: "email", mechanism: "ops@example.org" }],
      links: [{ historyId: id(4), trigger: "expiry", attempt: "send" }],
      receipts: { coverage: "complete", rows: [{ id: "ack", attempt: "send", destination: "ops", at: end }] } },
    async mock({ path }) {
      if (path === base + "/alerting/v3/history") return list([{ id: id(4), policy_id: id(3),
        sent: iso(start + 5), mechanism: "ops@example.org", mechanism_type: "email" }]);
      throw Error("Unexpected request");
    },
  },
  "cloudflare/worker_dependency_diagnosis": {
    now, query: { worker, version, environment },
    options: { accountId, account, worker, version, environment, script: "orders-stage", versionId: id(5),
      approvalsComplete: true, approvals: [{ name: "DB", target: { kind: "d1", id: id(6) } },
        { name: "CACHE", target: { kind: "kv", id: "f".repeat(32) } }] },
    async mock({ path }) {
      if (path === base + "/workers/scripts/orders-stage/versions/" + id(5)) return ok({ id: id(5),
        resources: { bindings: [{ name: "DB", type: "d1", database_id: id(6) },
          { name: "CACHE", type: "kv_namespace", namespace_id: "f".repeat(32) }] } });
      if (path === base + "/d1/database/" + id(6)) return ok({ uuid: id(6) });
      if (path === base + "/storage/kv/namespaces/" + "f".repeat(32)) return ok({ id: "f".repeat(32) });
      throw Error("Unexpected request");
    },
  },
};
