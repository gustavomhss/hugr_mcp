import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { bindTask } from "./bind.mjs";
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
  assert.equal(conflict.references[0].status, "conflict");
  assert.equal(conflict.references[0].verdict, "inconclusive");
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
  assert.equal(result.groups[0].status, "pending_current");
  assert.equal(result.groups[0].approved, "on");
  assert.equal(result.groups[0].current, null);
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

test("DLP reference validity is independent of the live enabled Luhn entry", async () => {
  const id = "dlp_violation_triage";
  const review = (age, maxAge = 3600, include = true) => run(id, o => {
    o.references.at = tasks["cloudflare/" + id].now - age;
    o.referenceMaxAgeSeconds = maxAge;
    o.references.complete = true;
    if (include) o.references.rows.push({ id: o.approved.rules[0], profileIds: [o.profileId] });
  }, b => { b.result.entries[0].enabled = true; });
  for (const [age, status] of [[7200, "pending"], [600, "met"], [3600, "pending"], [3599, "met"]]) {
    const a = await review(age);
    assert.equal(a.referenceAgeSeconds, age);
    assert.equal(a.referencesExpired, age >= 3600);
    assert.equal(a.entries[0].status, "met");
    assert.equal(a.rules[0].status, status);
  }
  assert.equal((await review(600, 300, false)).rules[0].status, "pending");
  assert.equal((await review(600, 900, false)).rules[0].status, "deviation");
  assert.equal((await run(id)).referenceMaxAgeSeconds, 3600);
  await assert.rejects(review(-1));
  await assert.rejects(review(0, 0));
});

test("Access distinguishes multiple absent IdPs from an explicit registered alternative", async () => {
  const id = "identity_incident_triage";
  const A = tasks["cloudflare/" + id].options.providerId, B = A.slice(0, -1) + "2", C = A.slice(0, -1) + "9";
  const joined = await run(id, undefined, (b, path) => {
    if (path.endsWith("/identity_providers")) {
      b.result = [{ id: C }];
      b.result_info.count = b.result_info.total_count = 1;
      b.result_info.total_pages = 1;
    } else {
      b.result[0].allowed_idps = [A, B];
      b.result[1].allowed_idps = [A, C, C];
      b.result[2].allowed_idps = [B];
    }
  });
  const registered = await run(id, o => { o.providerId = C; });
  assert.equal(joined.referencedBy.length, 2);
  assert.deepEqual(joined.onlyReferenceMissing, []);
  assert.deepEqual(joined.noListedProviderPresent, [joined.referencedBy[0]]);
  assert.deepEqual(joined.registeredAlternatives, [
    { application: joined.referencedBy[1], provider: registered.provider, count: 1 },
  ]);
  assert.equal(joined.authentication, "unknown");
  assert.doesNotMatch(JSON.stringify(joined), /00000000-/);
  const present = await run(id, undefined, (b, path) => {
    if (path.endsWith("/identity_providers")) {
      b.result = [{ id: A }];
      b.result_info.count = b.result_info.total_count = b.result_info.total_pages = 1;
    }
  });
  assert.deepEqual(present.noListedProviderPresent, []);
  assert.deepEqual(present.registeredAlternatives, []);
});

test("joint queue signals require complete and reconciled counts", async () => {
  const review = change => run("platform_incident_triage", o =>
    Object.assign(o.ledger, { discarded: 10, closing: 50 }, change));
  const ok = await review({});
  assert.deepEqual(ok.signals, { growth: 50, discarded: 10, shortfall: 40 });
  assert.equal(ok.assessment, "accumulation");
  const inconsistent = await review({ closing: 51 });
  assert.equal(inconsistent.assessment, "inconsistent");
  assert.equal(inconsistent.residual, 1);
  assert.equal(inconsistent.signals, null);
  assert.equal((await review({ arrivals: null })).signals, null);
  const draining = await review({ opening: 10, arrivals: 100, completions: 100, closing: 0 });
  assert.equal(draining.growth, -10);
  assert.deepEqual(draining.signals, { growth: 0, discarded: 10, shortfall: 0 });
});

test("notice duration intersects the window and union of matching assignments", async () => {
  const review = (end, complete = true) => run("bgp_anomaly_investigation", o => {
    const at = minutes => o.window.start + minutes * 60;
    Object.assign(o.notices.rows[0], { at: at(-10), endAt: at(end) });
    o.inventory.complete = complete;
    o.inventory.assignments = [5, 8].map(start => ({ prefix: "p", active: { start: at(start), end: at(80) } }));
  });
  const result = await review(15);
  assert.equal(result.timeline[0].overlapSeconds, 600);
  assert.equal(result.timeline[0].classification, "coincides");
  assert.equal(result.timeline[1].overlapSeconds, undefined);
  assert.equal((await review(5)).timeline[0].overlapSeconds, 0);
  assert.equal((await review(5, false)).timeline[0].classification, "assignment_unknown");
  assert.equal((await review(0)).timeline[0].classification, "outside_window");
  await assert.rejects(review(-10));
  await assert.rejects(review(61));
});

test("indicator follow-up requires exhaustive case evidence for negative conclusions", async () => {
  const review = (complete, state = "resolved") => run("campaign_ioc_investigation", o => {
    const [a, b] = o.issues.rows;
    b.references.push(a.references.pop());
    b.state = state;
    o.issues.complete = complete;
  });
  const result = await review(true);
  assert.deepEqual(result.followUp, [{ indicator: "iA", status: "open" }, { indicator: "iB", status: "resolved_only" }]);
  assert.deepEqual(result.withoutOpenIssue, ["iB"]);
  for (const uncertain of [await review(false), await review(true, null)]) {
    assert.deepEqual(uncertain.followUp.map(r => r.status), ["open", "uncertain"]);
    assert.deepEqual(uncertain.withoutOpenIssue, []);
  }
  const none = await run("campaign_ioc_investigation", o => { o.issues.rows = []; });
  assert.deepEqual(none.withoutOpenIssue, ["iA", "iB"]);
  assert.equal(none.followUp[0].status, "no_issue");
});

test("tunnel recovery requires a unique exhaustive current reference", async () => {
  const review = async (prior, after, complete = true) => {
    const result = await run("emergency_network_triage", o => {
      const tunnels = o.before.tunnels;
      tunnels.complete = complete;
      if (!prior) tunnels.rows = [];
      else tunnels.rows.push({ ...tunnels.rows[0], id: "3".repeat(32) });
    }, b => {
      if (!b.result.ipsec_tunnels) return;
      if (after === "unique") b.result.ipsec_tunnels = [];
      if (after === "partial") {
        b.result.ipsec_tunnels[0].cloudflare_endpoint = "192.0.2.6";
        b.result.ipsec_tunnels[0].customer_endpoint = null;
      }
    });
    return result.routes[0].change;
  };
  assert.equal(await review(2, "unique"), "ambiguity_resolved");
  assert.equal(await review(2, "both"), "ambiguity_persistent");
  assert.equal(await review(0, "unique"), "reference_recovered");
  assert.equal(await review(0, "unique", false), "pending");
  assert.equal(await review(2, "partial"), "pending");
});

test("full-window bounds include gaps and allow missing monitored interruptions", async () => {
  const id = "incident_triage";
  const result = await run(id);
  assert.equal(result.percentOfCoverage, 30);
  assert.deepEqual(result.windowBounds, { minMinutes: 15, maxMinutes: 25, minPercent: 25, maxPercent: 2500 / 60 });
  const partial = await run(id, o => { o.observations.interruptionsComplete = false; });
  assert.deepEqual(partial.windowBounds, { minMinutes: 15, maxMinutes: 60, minPercent: 25, maxPercent: 100 });
  const empty = await run(id, o => { o.observations.coverage = []; });
  assert.deepEqual(empty.windowBounds, { minMinutes: 0, maxMinutes: 60, minPercent: 0, maxPercent: 100 });
});

test("opposing fresh verdicts require reconciliation once per address", async () => {
  const review = (age, other) => run("threat_triage", o => {
    const at = tasks["cloudflare/threat_triage"].now - age;
    o.findings.rows.push({ id: "fourth", address: "page" });
    o.history.rows.push({ id: "a", address: "link", at, verdict: "clean" },
      { id: "b", address: "link", at, verdict: other },
      { id: "c", address: "page", at, verdict: "inconclusive" });
  });
  const result = await review(0, "malicious");
  assert.equal(result.pending, 2);
  assert.deepEqual(result.references.map(r => [r.status, r.latest]), [["conflict", ["a", "b"]], ["inconclusive", ["c"]]]);
  assert.equal((await review(0, "inconclusive")).references[0].status, "inconclusive");
  assert.equal((await review(86400, "malicious")).references[0].status, "expired");
});

test("WAF expression comparison exposes only textual change and handles missing evidence", async () => {
  const review = expression => run("waf_incident_triage", undefined, b => {
    if (!b.result.rules) return;
    if (b.result.version === "2") b.result.rules.reverse();
    Object.assign(b.result.rules[0], { enabled: true, expression: b.result.version === "1" ? "/loja" : expression });
  });
  const result = await review("/pedidos");
  const { enabled, action, position, expressionText } = result.rules[0];
  assert.deepEqual([enabled, action, position, expressionText], ["same", "same", "same", "changed"]);
  assert.doesNotMatch(JSON.stringify(result), /loja|pedidos/);
  assert.equal((await review("/loja")).rules[0].expressionText, "same");
  assert.equal((await review(undefined)).rules[0].expressionText, "pending");
  await assert.rejects(review(5));
});

test("legacy group absence distinguishes the missing inventory in either direction", async () => {
  const review = async (side, complete) => {
    const r = await run("waf_rule_investigation", o => { o[side].rows = []; o[side].complete = complete; });
    return r.groups[0].status;
  };
  assert.equal(await review("current", false), "pending_current");
  assert.equal(await review("current", true), "approved_only");
  assert.equal(await review("approved", false), "pending_approved");
  assert.equal(await review("approved", true), "current_only");
});

test("declared share rounding validates the exact count ratio including ties", async () => {
  const review = (percent, rule = "half_up", total = 3) => run("weekly_threat_landscape", o => {
    for (const [i, row] of [o.previous, o.current].entries()) {
      row.counts = { category: i + 1, total: total * (i + 1) };
      row.percent = i || total !== 3 ? percent : 33.33;
      if (rule) row.rounding = { decimals: 2, rule };
    }
  });
  const consistent = await review(33.33);
  assert.equal(consistent.changePoints, 0);
  assert.equal(consistent.changeOccurrences, 1);
  const inconsistent = await review(33.34);
  assert.equal(inconsistent.currentCounts, "inconsistent");
  assert.equal(inconsistent.changeOccurrences, null);
  assert.equal((await review(33.33, null)).currentCounts, "inconsistent");
  assert.equal((await review(3.12, "half_even", 32)).changeOccurrences, 1);
  assert.equal((await review(3.12, "half_up", 32)).changeOccurrences, null);
  assert.equal((await review(16.66, "truncate", 6)).changeOccurrences, 1);
  await assert.rejects(review(33.33, "unsupported"));
});

test("Access binds 101 sole references and enforces independent page and byte limits", async () => {
  const key = "identity_incident_triage", id = "cloudflare/" + key;
  const { providerId } = tasks[id].options;
  const bind = answer => bindTask(id, collectors[id], {
    query: {}, kind: "direct", answer, sourceSha256: "a".repeat(64),
  });
  const inventory = (total, references = true) => run(key, undefined, (body, path, query) => {
    if (!path.endsWith("/apps")) return;
    const page = Number(query.page), start = (page - 1) * 50;
    assert.equal(query.per_page, "50");
    assert(page <= 8);
    const count = Math.min(total - start, 50);
    body.result = Array.from({ length: count }, (_, i) => ({
      id: "00000000-0000-4000-8000-" + String(start + i).padStart(12, "0"),
      ...(references ? { allowed_idps: [providerId] } : {}),
    }));
    body.result_info = { page, count, per_page: 50, total_count: total };
  });
  const answer = await inventory(101);
  assert.equal(answer.applicationCount, 101);
  assert.equal(new Set(answer.referencedBy).size, 101);
  assert.deepEqual(answer.onlyReferenceMissing, answer.referencedBy);
  assert.deepEqual(answer.noListedProviderPresent, answer.referencedBy);
  const published = await bind(answer).invoke({}, new AbortController().signal);
  assert.deepEqual(published.structuredContent.findings.answer, answer);
  const unavailable = await inventory(400, false);
  assert.equal(unavailable.referencesUnavailable.length, 400);
  assert.deepEqual(unavailable.onlyReferenceMissing, []);
  assert.doesNotThrow(() => bind(unavailable));
  const oversized = await inventory(400);
  assert.throws(() => bind(oversized), { code: "response_too_large" });
  await assert.rejects(inventory(401), { code: "read_limit" });
});

test("route reconciliation crosses captures without disclosing endpoints or assuming a missing candidate", async () => {
  const review = async (hop, before, edit) => {
    const result = await run("emergency_network_triage", before, b => {
      if (b.result.routes) b.result.routes[0].nexthop = "192.0.2." + hop;
      edit?.(b.result);
    });
    assert.doesNotMatch(JSON.stringify(result), /192\.0\.2\./);
    return result.routes[0].reconciliation;
  };
  assert.deepEqual(await review(1), { nextHopChanged: false, reproducesChange: "inventory_only" });
  assert.deepEqual(await review(2), { nextHopChanged: true, reproducesChange: "route_only" });
  assert.equal((await review(3)).reproducesChange, "both_required");
  assert.equal((await review(9, undefined, r => {
    if (r.gre_tunnels) r.gre_tunnels = [];
    if (r.ipsec_tunnels) r.ipsec_tunnels = [];
  })).reproducesChange, "either");
  assert.equal((await review(1, undefined, r => { if (r.ipsec_tunnels) r.ipsec_tunnels = []; })).reproducesChange, "no_change");
  assert.deepEqual(await review(2, o => { o.before.routes.rows[0].nextHop = null; }),
    { nextHopChanged: null, reproducesChange: "pending" });
  assert.equal(await review(1, o => { o.before.routes.rows = []; }), null);
});

test("registration impact excludes explicit alternatives, deduplicates IDs and bounds missing lists", async () => {
  const id = "identity_incident_triage";
  const A = tasks["cloudflare/" + id].options.providerId, B = A.slice(0, -1) + "2";
  const review = providers => run(id, undefined, (body, path) => {
    if (path.endsWith("/identity_providers")) {
      body.result = providers.map(id => ({ id }));
      body.result_info.total_count = body.result_info.count = providers.length;
    } else body.result[0].allowed_idps = [A, A];
  });
  assert.deepEqual((await review([])).registrationImpact, {
    direction: "gain_first_match", minimumApps: 2, maximumApps: 3, soleListed: 1, otherListedButAbsent: 1,
  });
  const present = await review([B, A]);
  assert.deepEqual(present.registrationImpact, {
    direction: "lose_last_match", minimumApps: 1, maximumApps: 2, soleListed: 1, otherListedButAbsent: 0,
  });
  assert.deepEqual(present.onlyReferenceMissing, []);
  assert.equal(present.authentication, "unknown");
});

test("custom rule ordering separates insertions, reversals, rotations and a stationary crossed rule", async () => {
  const review = (approved, current) => run("waf_incident_triage", undefined, ({ result }) => {
    if (result.rules) result.rules = (result.version === "1" ? approved : current)
      .map(i => ({ id: String(i).padStart(32, "0") }));
  });
  const inserted = await review([1, 2, 3], [4, 1, 2, 3]);
  assert.deepEqual(inserted.order, { retained: 3, added: 1, removed: 0, inversions: 0, minimumMoves: 0 });
  assert.deepEqual(inserted.rules.map(r => r.crossedPeers), [0, 0, 0, null]);
  assert.equal(inserted.rules[0].position, "changed");
  const reversed = await review([1, 2, 3], [3, 2, 1]);
  assert.equal(reversed.rules[1].position, "same");
  assert.equal(reversed.rules[1].crossedPeers, 2);
  assert.deepEqual(reversed.order, { retained: 3, added: 0, removed: 0, inversions: 3, minimumMoves: 2 });
  const rotation = await review([1, 2, 3, 4, 5], [5, 1, 2, 3]);
  assert.deepEqual(rotation.order, { retained: 4, added: 0, removed: 1, inversions: 3, minimumMoves: 1 });
  const all = Array.from({ length: 64 }, (_, i) => i);
  const worst = await review(all, [...all].reverse());
  assert.equal(worst.order.inversions, 2016);
  assert.equal(worst.order.minimumMoves, 63);
  assert.ok(worst.rules.every(r => r.crossedPeers === 63));
  assert.doesNotThrow(() => bindTask("cloudflare/waf_incident_triage", collectors["cloudflare/waf_incident_triage"],
    { query: {}, kind: "direct", answer: worst, sourceSha256: "a".repeat(64) }));
});
