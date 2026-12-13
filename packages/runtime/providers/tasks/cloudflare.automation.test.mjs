import { test } from "node:test";
import assert from "node:assert/strict";
import { Bootstrap } from "../history.mjs";
import { collectors } from "./cloudflare.mjs";
import { tasks } from "./cloudflare.examples.mjs";

// Model the host's scoped slots and check that a failed comparison cannot advance one.
function fixture(name) {
  const id = "cloudflare/" + name;
  const { options, now, mock } = tasks[id];
  const c = collectors[id];
  assert.equal(c.historyKey?.(options) ?? null, null);
  const slots = new Map();
  let clock = now;
  async function run(input, alter) {
    const parsed = c.config.parse(input);
    const key = JSON.stringify(c.historyKey?.(parsed) ?? null);
    const io = { now: clock++ };
    let saved;
    if (key !== "null") io.history = {
      previous: structuredClone(slots.get(key) ?? null),
      save(value) { assert(!saved); saved = { at: io.now, value: structuredClone(value) }; },
      bootstrap() { assert(saved); throw new Bootstrap(); },
    };
    if (mock) io.get = async (path, query) => {
      const response = await mock({ path, query });
      alter?.(response.body.result);
      return response;
    };
    try {
      const result = await c.collect(parsed, io);
      assert.deepEqual(c.answer.parse(result), result);
      if (saved) slots.set(key, saved);
      return result;
    } catch (error) {
      if (error instanceof Bootstrap) slots.set(key, saved);
      else assert(!saved);
      throw error;
    }
  }
  return { run, now, o: structuredClone(options), slots };
}

test("Magic stores only validated observations, then compares three fresh reads", async () => {
  const { run, o, now, slots } = fixture("emergency_network_triage");
  const routes = collectors["cloudflare/emergency_network_triage"];
  assert.equal(routes.kindFor(o), "hybrid");
  o.before = "checkpoint";
  assert.equal(routes.kindFor(o), "direct");
  let reads = 0;
  await assert.rejects(run(o, r => { reads++; if (r.ipsec_tunnels) r.ipsec_tunnels = []; }), Bootstrap);
  assert.equal(reads, 3);
  await assert.rejects(run(o, r => { if (r.routes) r.routes.push(r.routes[0]); }), /Invalid Cloudflare/);
  const result = await run(o, () => reads++);
  assert.equal(reads, 6);
  assert.equal(result.before, now);
  assert.equal(result.routes[0].change, "new_ambiguity");
  assert(!JSON.stringify(result).includes("192.0."));
  assert(!JSON.stringify([...slots.keys()]).includes("192.0."));
  assert.equal((await run(o)).before, result.after);
});

test("notice batches deduplicate, reject conflicts and reclassify against current assignments", async () => {
  const { run, o } = fixture("bgp_anomaly_investigation");
  o.rememberNotices = true;
  const [early, during] = o.notices.rows;
  o.notices = { rows: [during], complete: false };
  await run(o);
  o.notices.rows = [early, during];
  o.inventory.assignments = [];
  const next = await run(o);
  assert.equal(next.timeline.length, 2);
  assert.equal(next.timeline[1].classification, "not_assigned");
  assert.equal(next.noticesComplete, false);
  o.notices.rows = [{ ...during, prefix: "other" }];
  await assert.rejects(run(o));
  o.window.start++;
  assert.equal((await run(o)).timeline.length, 1);
});

test("flat typed case links group once and reject inconsistent states", async () => {
  const { run, o } = fixture("campaign_ioc_investigation");
  const links = o.issues.rows.flatMap(({ id, state, references }) => references.map(ref => ({ id, state, ...ref })));
  o.issues = { account: o.account, complete: true, links };
  assert.deepEqual((await run(o)).open, [{ issue: "caseA", indicators: ["iA", "iB"] }]);
  links[1].state = null;
  await assert.rejects(run(o));
});

test("DLP joins explicit profile UUIDs and leaves unavailable references pending", async () => {
  const { run, o } = fixture("dlp_violation_triage");
  const row = { id: o.approved.rules[0], profileIds: [o.profileId] };
  o.references.rows = [row];
  assert.equal((await run(o)).rules[0].status, "met");
  row.profileIds = [row.id];
  assert.equal((await run(o)).rules[0].status, "deviation");
  row.profileIds = null;
  o.references.complete = true;
  assert.equal((await run(o)).rules[0].status, "pending");
  o.references.profileId = row.id;
  await assert.rejects(run(o));
});

test("monitor buckets preserve unknown spans and reject overlapping or future intervals", async () => {
  const { run, o, now } = fixture("incident_triage");
  o.window = { lastSeconds: 180 };
  const buckets = ["down", "unknown", "up"].map((state, i) => ({ at: now - 180 + i * 60, seconds: 60, state }));
  o.observations = { monitor: o.monitor, interruptionsComplete: false, buckets };
  const result = await run(o);
  assert.equal(result.interruptedMinutes, 1);
  assert.equal(result.coveredMinutes, 2);
  assert.deepEqual(result.gaps, [{ start: now - 120, end: now - 60 }]);
  buckets[0].seconds++;
  await assert.rejects(run(o));
  buckets[0].seconds--;
  buckets[2].seconds += 10;
  await assert.rejects(run(o));
});

test("queue counters retain independent balances, reject resets and gaps, and isolate epochs", async () => {
  const { run, o, now } = fixture("platform_incident_triage");
  o.window = { seconds: 60 };
  o.ledger = { queue: o.queue, epoch: "A", at: now - 60, balance: 0, arrivals: 7, completions: 7, discarded: 0 };
  await assert.rejects(run(o), Bootstrap);
  Object.assign(o.ledger, { at: now, balance: 60, arrivals: 127, completions: 6 });
  await assert.rejects(run(o));
  Object.assign(o.ledger, { at: now - 1, completions: 67 });
  await assert.rejects(run(o));
  o.ledger.at = now;
  const result = await run(o);
  assert.equal(result.assessment, "accumulation");
  assert.equal(result.shortfall, 40);
  assert.equal(result.ledger.arrivals, 120);
  o.ledger.epoch = "B";
  await assert.rejects(run(o), Bootstrap);
});

test("message deltas preserve ties, partial evidence and scope, full refresh replaces history", async () => {
  const { run, o, now } = fixture("threat_triage");
  o.rememberReviews = true;
  const row = o.history.rows[0];
  row.at = now;
  await run(o);
  o.history.complete = false;
  o.history.rows = [];
  assert.equal((await run(o)).references[0].status, "partial_history");
  o.history.rows = [{ ...row, id: "other", verdict: "malicious" }];
  assert.equal((await run(o)).references[0].status, "conflict");
  o.history.rows = [{ ...row, verdict: "malicious" }];
  await assert.rejects(run(o));
  o.history.complete = true;
  assert.equal((await run(o)).references[0].status, "current");
});

test("WAF pins an explicit approval, rejects substitution and never promotes current modes", async () => {
  const { run, o } = fixture("waf_rule_investigation");
  o.rememberApproval = true;
  await run(o);
  o.approved.rows[0].mode = "off";
  await assert.rejects(run(o));
  o.approved = { reuseAt: o.approved.at };
  assert.equal((await run(o)).groups[0].approved, "on");
  o.approved.reuseAt++;
  await assert.rejects(run(o));
});

test("category checkpoint preserves measured counts, rejects overlap and separates series", async () => {
  const { run, o } = fixture("weekly_threat_landscape");
  const current = o.current;
  o.current = o.previous;
  o.previous = "checkpoint";
  await assert.rejects(run(o), Bootstrap);
  await assert.rejects(run(o));
  o.current = current;
  assert.equal((await run(o)).changeOccurrences, -20);
  o.series = o.current.series = "other";
  await assert.rejects(run(o), Bootstrap);
});

test("category totals require a complete, disjoint partition and an explicit selected count", async () => {
  const { run, o } = fixture("weekly_threat_landscape");
  delete o.current.counts;
  const rows = [{ category: "one", count: 80 }, { category: "two", count: 320 }];
  o.current.partition = { complete: true, disjoint: true, rows };
  assert.equal((await run(o)).changeOccurrences, -20);
  rows[0].count = 90;
  assert.equal((await run(o)).changeOccurrences, null);
  rows[0].category = "two";
  await assert.rejects(run(o));
  rows.shift();
  await assert.rejects(run(o));
  rows.push({ category: "one", count: 80 });
  o.current.partition.complete = false;
  await assert.rejects(run(o));
});

test("encrypted replay retains all eight Cloudflare reviews without reading configuration again", async t => {
  const { collectBatch, replayBatch } = await import("../session.mjs");
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { randomBytes } = await import("node:crypto");
  const dir = await mkdtemp(join(tmpdir(), "cf-review-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sources = ["bgp_anomaly_investigation", "campaign_ioc_investigation", "emergency_network_triage",
    "incident_triage", "threat_triage", "waf_incident_triage", "waf_rule_investigation", "weekly_threat_landscape"]
    .map(short => {
      const id = "cloudflare/" + short;
      return { id, options: structuredClone(tasks[id].options) };
    });
  const now = tasks[sources[0].id].now;
  sources[0].options.notices.rows[0].endAt = now - 3000;
  sources.at(-1).options.current.rounding = { rule: "half_even", decimals: 2 };
  const config = { version: 1, sources, history: { directory: join(dir, "history"), snapshotTtlSeconds: 600 } };
  const env = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") };
  const clock = () => now * 1000;
  const live = await collectBatch(config, { clock, env: { ...env, CLOUDFLARE_API_TOKEN: "private" },
    async fetchImpl(url) {
      const path = url.pathname;
      const source = path.includes("/magic/") ? sources[2] : sources[5];
      const { body } = await tasks[source.id].mock({ path });
      if (body.result.rules) body.result.rules[0].expression = "private-expression";
      return Response.json(body);
    } });
  const replay = await replayBatch(config, { clock, env, fetchImpl: assert.fail });
  for (const { id } of sources) {
    const invoke = batch => batch.registry.get(collectors[id].name).invoke({}, new AbortController().signal);
    const original = await invoke(live), saved = await invoke(replay);
    assert.equal(original.isError, undefined);
    assert.deepEqual(saved.structuredContent, original.structuredContent);
    assert.doesNotMatch(JSON.stringify(saved), /private-expression|192\.0\./);
  }
});
