import test from "node:test";
import assert from "node:assert/strict";
import * as actor from "@hugr/cloudflare/decision/account_security_investigation";
import { collectors } from "./cloudflare.mjs";
import { bindTask } from "./bind.mjs";

const period = (start, end) => ({ start, end });
const window = period(10, 100);
const now = 4102444799;
const name = i => "x" + String(i).padStart(23, "0");
async function review(key, options) {
  const id = "cloudflare/" + key;
  const entry = collectors[id];
  const answer = await entry.collect(entry.config.parse(options), { now });
  bindTask(id, entry, { kind: "local", query: {}, sourceSha256: "a".repeat(64), answer });
  return answer;
}

const event = (id, at) => ({ id, at, actor: "A", kind: "member" });
const link = (id, start, end) => ({ id, actor: "A", kind: "member", start, end });
function history(events, links, range = window, coverage = "complete") {
  const query = { ...range, account: "org" };
  const source = actor.source.parse({ account: query.account, audit: { ...range, coverage: "complete", events },
    history: { ...range, coverage, links } });
  const answer = actor.analyze(actor.input.parse(query), source);
  assert.deepEqual(actor.answer.parse(answer), answer);
  const findings = { query, answer, sourceSha256: "a".repeat(64) };
  assert(Buffer.byteLength(JSON.stringify({ protocol: "hugr/observation/1", tool: "cloudflare_actor_history", findings })) < 20000);
  return answer;
}

test("history groups gaps across repeated events but splits at links with no event, including disputed records", () => {
  const events = [event("F", 50), event("A", 10), event("A", 10), event("B", 10), event("C", 20),
    event("D", 40), event("E", 44), event("X", 80), event("X", 90)];
  const links = [link("P", 30, 40), link("P", 30, 40), link("R", 45, 50),
    { ...link("R", 12, 13), kind: "token" }, link("S", 55, null)];
  const result = history(events, links);
  assert.deepEqual(result.gapReview, { episodes: [
    { group: 0, start: 10, end: 30, eventCount: 3 },
    { group: 0, start: 40, end: 45, eventCount: 2 },
    { group: 0, start: 50, end: 55, eventCount: 1 },
  ], episodesWithoutDisputedLinks: 2 });
  assert.deepEqual(history(events.reverse(), links.reverse()), result);
  assert.equal(history(events, links, window, "partial").gapReview.episodes.length, 0);
  const { gapReview, ...old } = result;
  assert(actor.answer.safeParse(old).success);
  assert(!actor.answer.safeParse({ ...old, gapReview: { ...gapReview, extra: true } }).success);
});

test("48 distinct gap groups preserve full length evidence within the envelope", () => {
  const events = Array.from({ length: 48 }, (_, i) => ({ ...event(name(i), now - 1), actor: name(i) }));
  const links = events.map(e => ({ ...link(e.id, 0, 1), actor: e.actor }));
  const result = history(events, links, period(0, now));
  assert.equal(result.gapReview.episodes.length, 48);
  assert.equal(result.gapGroups[47].gaps[0].secondsSinceEnd, now - 2);
});

const notice = (id, prefix, at, endAt) => ({ id, prefix, at, endAt });
const assignment = (prefix, start, end) => ({ prefix, active: period(start, end) });
function notices(rows, assignments, inventoryComplete = true, noticesComplete = true, range = window) {
  const scope = { account: "org", service: "shop" };
  return review("bgp_anomaly_investigation", { ...scope, window: range,
    notices: { rows, complete: noticesComplete }, inventory: { ...scope, assignments, complete: inventoryComplete } });
}
test("notice duration counts shared seconds once and isolates what disappears with each ID", async () => {
  const rows = [notice("B", "y", 20, 60), notice("A", "x", 0, 70),
    notice("C", "x", 20, 25), { id: "point", prefix: "x", at: 26 }, { id: "unknown", prefix: "x", at: null }];
  const assignments = [assignment("x", 0, 30), assignment("x", 10, 30),
    assignment("x", 50, 60), assignment("y", 20, 40)];
  const result = await notices(rows, assignments);
  assert.deepEqual(result.durationCoverage, { confirmedSeconds: 40, maximumSeconds: 40, sharedSeconds: 10,
    exclusive: [{ id: "A", seconds: 20 }, { id: "B", seconds: 10 }], longestExcluded: period(60, 100) });
  assert.deepEqual((await notices(rows.reverse(), assignments.reverse())).durationCoverage, result.durationCoverage);
  await assert.rejects(notices([...rows, rows[0]], assignments));
});

test("missing notice and missing assignment evidence constrain opposite sides of the possible overlap", async () => {
  const rows = [notice("A", "x", 0, 30)], assignments = [assignment("y", 15, 50)];
  for (const [inventory, records, maximum, excluded] of [
    [true, true, 0, window], [false, true, 20, period(30, 100)],
    [true, false, 35, period(50, 100)], [false, false, 90, null],
  ]) {
    const result = await notices(rows, assignments, inventory, records);
    assert.deepEqual(result.durationCoverage, { confirmedSeconds: 0, maximumSeconds: maximum,
      sharedSeconds: 0, exclusive: [], longestExcluded: excluded });
  }
});

test("all 48 duration witnesses fit even with the longest IDs and times", async () => {
  const rows = Array.from({ length: 48 }, (_, i) => notice(name(i), name(i), 1e9 + i, 1e9 + i + 1));
  const result = await notices(rows, rows.map(r => assignment(r.prefix, 0, now)), true, true, period(0, now));
  assert.equal(result.durationCoverage.exclusive.length, 48);
});

function monitor(coverage, interruptions, interruptionsComplete = true) {
  return review("incident_triage", { window, monitor: "shop",
    observations: { monitor: "shop", coverage, interruptions, interruptionsComplete } });
}
test("bridging unknown time can join runs until covered time establishes a recovery", async () => {
  const coverage = [period(80, 100), period(10, 20), period(30, 60)];
  const interruptions = [period(10, 40), period(35, 40), period(51, 60), period(80, 90)];
  const result = await monitor(coverage, interruptions);
  assert.deepEqual(result.continuity, { longestObserved: period(10, 20), longestPossible: period(51, 90),
    minimumEpisodes: 2, bridgeSeconds: 30 });
  assert.deepEqual((await monitor(coverage, interruptions, false)).continuity, {
    longestObserved: period(10, 20), longestPossible: window, minimumEpisodes: 1, bridgeSeconds: 41 });
  assert.deepEqual((await monitor([], interruptions)).continuity, {
    longestObserved: null, longestPossible: window, minimumEpisodes: 0, bridgeSeconds: 0 });
  assert.equal((await monitor([window], [])).continuity.longestPossible, null);
});

test("64 coverage and interruption spans can intersect in 127 runs", async () => {
  const start = 2e9;
  const coverage = Array.from({ length: 64 }, (_, i) => period(start + i * 4, start + i * 4 + 3));
  const interruptions = coverage.map(r => period(r.start - 2, r.end - 2));
  const result = await review("incident_triage", { window: period(0, now), monitor: "shop",
    observations: { monitor: "shop", coverage, interruptions, interruptionsComplete: true } });
  assert.equal(result.observedInterruptions.length, 127);
  assert.equal(result.continuity.minimumEpisodes, 64);
  assert.equal(result.continuity.bridgeSeconds, 63);
});

function queue(opening, arrivals, completions, discarded, closing, target = 5) {
  return review("platform_incident_triage", { queue: "orders", window, target,
    ledger: { queue: "orders", window, opening, arrivals, completions, discarded, closing } });
}
test("a target reached using older work may still be uncertain for this period's arrivals", async () => {
  const result = await queue(4, 6, 7, 1, 2);
  assert.deepEqual(result.reconciliation, { feasible: true, target: "met", targetFromArrivals: "uncertain",
    arrivalsCompleted: { minimum: 3, maximum: 6 }, missing: [] });
  const inferred = await queue(null, 6, null, 0, 1);
  assert.equal(inferred.signals, null);
  assert.equal(inferred.assessment, "unknown");
  assert.deepEqual(inferred.reconciliation, { feasible: true, target: "met", targetFromArrivals: "met",
    arrivalsCompleted: { minimum: 5, maximum: 6 }, missing: [
      { field: "opening", minimum: 0, maximum: 1e12 - 5 },
      { field: "completions", minimum: 5, maximum: 1e12 },
    ] });
  const capped = (await queue(null, 1, 8, null, 0)).reconciliation;
  assert.equal(capped.targetFromArrivals, "missed");
  assert.equal(capped.target, "met");
});

test("infeasible partial totals identify all possible single count corrections or require multiple fields", async () => {
  assert.deepEqual((await queue(null, 9, 2, 1, 0)).reconciliation, { feasible: false, minimumCorrection: 6,
    singleFieldCorrections: [{ field: "arrivals", corrected: 3 }, { field: "completions", corrected: 8 },
      { field: "discarded", corrected: 7 }, { field: "closing", corrected: 6 }] });
  assert.deepEqual((await queue(0, 0, 1e12, 1e12, 1e12)).reconciliation,
    { feasible: false, minimumCorrection: 3e12, singleFieldCorrections: [] });
  const exact = (await queue(0, 10, null, 0, 6)).reconciliation;
  assert.deepEqual(exact.missing, [{ field: "completions", minimum: 4, maximum: 4 }]);
  assert.equal(exact.target, "missed");
});

test("queue bounds match an independent enumeration of opening and arrival destinations", async () => {
  // Use half the count cap as one unit. Each cohort can contain zero, one or
  // two units. Partition each cohort into finished, discarded and queued work.
  const unit = 5e11;
  const cohorts = [];
  for (let done = 0; done <= 2; done++) {
    for (let lost = 0; lost <= 2 - done; lost++) {
      for (let left = 0; left <= 2 - done - lost; left++) cohorts.push({ done, lost, left, size: done + lost + left });
    }
  }
  const allocations = [];
  for (const a of cohorts) for (const b of cohorts) {
    const totals = [a.size, b.size, a.done + b.done, a.lost + b.lost, a.left + b.left];
    if (Math.max(...totals) <= 2) allocations.push({ totals, fresh: b.done });
  }
  const entry = collectors["cloudflare/platform_incident_triage"];
  for (let code = 0; code < 4 ** 5; code++) {
    const values = Array.from({ length: 5 }, (_, i) => [0, 1, 2, null][(code >> (2 * i)) & 3]);
    const [opening, arrivals, completions, discarded, closing] = values.map(v => v === null ? null : v * unit);
    const ledger = { queue: "orders", window, opening, arrivals, completions, discarded, closing };
    const { reconciliation: r } = await entry.collect({ queue: ledger.queue, window, target: unit, ledger }, { now });
    const compatible = allocations.filter(a => values.every((v, i) => v === null || a.totals[i] === v));
    const range = numbers => ({ minimum: Math.min(...numbers) * unit, maximum: Math.max(...numbers) * unit });
    assert.equal(r.feasible, compatible.length > 0);
    if (r.feasible) {
      assert.deepEqual(r.arrivalsCompleted, range(compatible.map(a => a.fresh)));
      assert.deepEqual(r.missing, values.flatMap((v, i) => v === null
        ? [{ field: Object.keys(ledger)[i + 2], ...range(compatible.map(a => a.totals[i])) }] : []));
    } else {
      const costs = allocations.map(a => values.reduce((sum, v, i) => sum + (v === null ? 0 : Math.abs(v - a.totals[i])), 0));
      assert.equal(r.minimumCorrection, Math.min(...costs) * unit);
    }
  }
});
