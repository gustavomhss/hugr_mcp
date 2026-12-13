import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./cloudflare.mjs";
import { tasks } from "./cloudflare.examples.mjs";

async function run(short, edit = () => {}, alter = () => {}) {
  const id = "cloudflare/" + short;
  const { config, answer, collect, kind } = collectors[id];
  const { now, options, mock } = tasks[id];
  const input = structuredClone(options);
  edit(input);
  const io = { now };
  if (kind !== "local") io.get = async (path, query) => {
    const response = await mock({ path, query });
    alter(response.body, path, query);
    return response;
  };
  const result = await collect(config.parse(input), io);
  assert.deepEqual(answer.parse(result), result);
  return result;
}

for (const [id, c] of Object.entries(collectors)) {
  test(id + " literal decision and strict schemas", async () => {
    const { expected, options } = tasks[id];
    const result = await run(id.split("/")[1]);
    for (const [path, value] of Object.entries(expected)) {
      assert.deepEqual(path.split(".").reduce((o, p) => o[p], result), value);
    }
    assert.equal(z.toJSONSchema(c.config, { io: "input" }).additionalProperties, false);
    assert.equal(z.toJSONSchema(c.answer, { io: "output" }).additionalProperties, false);
    assert(!c.config.safeParse({ ...options, url: "untrusted" }).success);
    if (c.kind !== "local") {
      assert(!JSON.stringify(result).includes(options.accountId));
      await assert.rejects(run(id.split("/")[1], undefined, b => { b.success = false; }));
    }
  });
}

test("membership at event time excludes the assignment end and preserves incomplete evidence", async () => {
  const id = "bgp_anomaly_investigation";
  const change = o => { o.inventory.assignments[0].active.end = o.notices.rows[1].at; };
  assert.equal((await run(id, change)).timeline[1].classification, "not_assigned");
  assert.equal((await run(id, o => { change(o); o.inventory.complete = false; }))
    .timeline[1].classification, "assignment_unknown");
  await assert.rejects(run(id, o => { o.inventory.account = "other"; }));
});

test("campaign references respect both event keys and the indicator type", async () => {
  const id = "campaign_ioc_investigation";
  const result = await run(id, o => {
    o.indicators.rows[0].dataset = "other";
    o.issues.rows[0].references[1].type = "domain";
    o.issues.rows.push({ id: "triage", state: null, references: [{ type: "address", value: "addressX" }] });
  });
  assert.deepEqual(result.open, []);
  assert.deepEqual(result.resolved, []);
  assert.deepEqual(result.unknown, [{ issue: "triage", indicators: ["iB"] }]);
  await assert.rejects(run(id, o => { o.issues.account = "other"; }));
});

test("DLP validation needs explicit evidence, and complete rule absence differs from a partial capture", async () => {
  const id = "dlp_violation_triage";
  const result = await run(id, o => { o.references.complete = true; }, b => {
    const entry = b.result.entries[0];
    entry.enabled = true;
    delete entry.pattern;
  });
  assert.equal(result.entries[0].status, "pending");
  assert.equal(result.rules[0].status, "deviation");
  await assert.rejects(run(id, o => { o.approved.version = "other"; }));
  await assert.rejects(run(id, undefined, b => { b.result.id = "other"; }));
});

test("Magic resolves both tunnel roles without exposing endpoints, rejects wrong account and truncated reads", async () => {
  const id = "emergency_network_triage";
  const result = await run(id);
  assert.equal(result.routes[0].after.candidates.length, 2);
  assert(!JSON.stringify(result).includes("192.0."));
  assert.equal((await run(id, o => { o.before.tunnels.complete = false; })).routes[0].change, "pending");
  assert.equal((await run(id, undefined, b => {
    if (b.result.routes) b.result.routes[0].nexthop = "192.0.2.2";
  })).routes[0].change, "switched");
  assert.equal((await run(id, undefined, b => {
    if (b.result.routes) b.result.routes[0].nexthop = "192.0.2.9";
  })).routes[0].change, "lost");
  await assert.rejects(run(id, o => { o.before.accountId = "f".repeat(32); }));
  await assert.rejects(run(id, undefined, b => { b.result_info = { cursor: "more" }; }));
});

test("a second IdP page prevents a false absence and incomplete pagination rejects", async () => {
  const id = "identity_incident_triage";
  const absent = await run(id);
  assert.equal(absent.referencedBy.length, 2);
  assert.deepEqual(absent.onlyReferenceMissing, [absent.referencedBy[0]]);
  assert.equal(absent.referencesUnavailable.length, 1);
  const present = await run(id, undefined, (body, path, query) => {
    if (!path.endsWith("/identity_providers")) return;
    body.result = [{ type: "onetimepin", config: {}, name: "Example", id: "00000000-0000-4000-8000-00000000000" + (query.page === "1" ? "2" : "1") }];
    body.result_info = { page: Number(query.page), count: 1, per_page: 1, total_count: 2 };
  });
  assert.deepEqual(present.onlyReferenceMissing, []);
  assert.equal(present.present, true);
  await assert.rejects(run(id, undefined, b => { delete b.result_info.total_count; }));
});

test("uncovered interruptions are separate, and null differs from zero", async () => {
  const id = "incident_triage";
  const result = await run(id, o => { o.observations.coverage = []; });
  assert.equal(result.percentOfCoverage, null);
  assert.equal(result.outsideCoverageMinutes, 15);
  assert.deepEqual(result.gaps, [result.window]);
  assert.equal((await run(id, o => { o.observations.interruptions = []; })).percentOfCoverage, 0);
  await assert.rejects(run(id, o => { o.observations.monitor = "other"; }));
});

test("a reconciled empty queue supports low demand while imbalances and missing counts do not", async () => {
  const id = "platform_incident_triage";
  for (const [change, state] of [[{ arrivals: 60, closing: 0 }, "low_demand"],
    [{ closing: 0 }, "inconsistent"], [{ opening: null }, "unknown"], [{ discarded: 60, closing: 0 }, "discards"]]) {
    assert.equal((await run(id, o => Object.assign(o.ledger, change))).assessment, state);
  }
  await assert.rejects(run(id, o => { o.ledger.queue = "other"; }));
});

test("a newer report supersedes stale evidence, conflicting latest reports stay pending", async () => {
  const id = "threat_triage";
  const recent = o => o.history.rows.push({ id: "fresh", address: "link", at: 1699999999, verdict: "clean" });
  assert.equal((await run(id, recent)).pending, 0);
  const conflict = await run(id, o => {
    recent(o);
    o.history.rows.push({ ...o.history.rows[1], id: "also", verdict: "malicious" });
  });
  assert.equal(conflict.references[0].status, "inconclusive");
  assert.deepEqual(conflict.references[0].latest, ["fresh", "also"]);
  await assert.rejects(run(id, o => { o.findings.message = "other"; }));
});

test("custom WAF verifies version, zone and rule identity before comparing", async () => {
  const id = "waf_incident_triage";
  await assert.rejects(run(id, undefined, b => { if (b.result.account) b.result.account.id = "other"; }));
  await assert.rejects(run(id, undefined, b => { if (b.result.rules) b.result.version = "2"; }));
  await assert.rejects(run(id, undefined, b => { if (b.result.rules) b.result.rules[1].id = b.result.rules[0].id; }));
  const result = await run(id, undefined, b => { if (b.result.version === "2") b.result.rules.pop(); });
  assert.equal(result.rules[0].current, null);
  assert.equal(result.rules[0].enabled, "pending");
});

test("same-name groups from another package cannot complete a partial capture", async () => {
  const id = "waf_rule_investigation";
  const result = await run(id, o => { o.current.rows.pop(); o.current.complete = false; });
  assert.equal(result.groups[0].status, "approved_only");
  assert.equal(result.currentComplete, false);
  await assert.rejects(run(id, o => { o.current.zone = "elsewhere"; }));
});

test("reported share changes survive inconsistent or unavailable counts without a volume conclusion", async () => {
  const id = "weekly_threat_landscape";
  const missing = await run(id, o => { delete o.current.counts; });
  assert.equal(missing.changePoints, 10);
  assert.equal(missing.changeOccurrences, null);
  const inconsistent = await run(id, o => { o.previous.counts.total = 0; });
  assert.equal(inconsistent.previousCounts, "inconsistent");
  assert.equal(inconsistent.changeOccurrences, null);
  await assert.rejects(run(id, o => { o.current.series = "other"; }));
});
