import { test } from "node:test";
import assert from "node:assert/strict";
import { bindTask } from "./bind.mjs";
import { collectors } from "./cloudflare.mjs";
import { tasks } from "./cloudflare.examples.mjs";

const batch = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
const label = i => "x" + String(i).padStart(23, "0");
const uuid = i => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");

async function collect(short, edit = () => {}, profile) {
  const id = "cloudflare/" + short;
  const c = collectors[id], { options, now, mock } = tasks[id];
  const input = structuredClone(options);
  edit(input, now);
  const io = { now };
  if (profile) io.get = async (path, query) => {
    const response = await mock({ path, query });
    profile(response.body.result);
    return response;
  };
  const answer = await c.collect(c.config.parse(input), io);
  const data = { query: {}, sourceSha256: "a".repeat(64), kind: c.kind, answer };
  bindTask(id, c, data);
  return answer;
}

const campaign = "campaign_ioc_investigation", profile = "dlp_violation_triage", message = "threat_triage";
const modes = "waf_rule_investigation", category = "weekly_threat_landscape";

test("open cover beats largest-first and finds cases common to every minimum despite overlaps", async () => {
  const run = reverse => collect(campaign, o => {
    const ref = i => ({ type: "domain", value: "v" + i });
    o.indicators.rows = batch(6, i => ({ ...o.indicators.rows[0], ...ref(i), id: "i" + i }));
    o.indicators.rows.push({ ...o.indicators.rows[0], id: "synonym" }, { ...o.indicators.rows[1], id: "other", type: "address" });
    o.issues.complete = false;
    o.issues.rows = [[0,1,2,3], [0,1,4,4], [2,3,5], [5,3,2], [0,1,2,3,4,5]].map((refs, i) =>
      ({ id: "case" + i, state: i === 4 ? null : "open", references: refs.map(ref) }));
    if (reverse) {
      o.indicators.rows.reverse();
      o.issues.rows.reverse();
    }
  });
  const result = await run(false);
  assert.deepEqual(result.openCover, { coveredIndicators: 7, minimumIssues: 2, example: ["case1","case2"],
    requiredInEveryMinimum: ["case1"], alternatives: true });
  assert.deepEqual((await run(true)).openCover, result.openCover);
  assert.equal(result.followUp.at(-1).status, "uncertain");
});

test("entry facts and rule evidence have independent costs even when a deviation settles the joint decision", async () => {
  const run = (age, complete, disabled) => collect(profile, (o, now) => {
    o.approved.entries = batch(3, i => ({ id: uuid(10 + i), requireValidation: i !== 0 }));
    o.approved.rules = [uuid(20), uuid(21), uuid(22)];
    o.references = { ...o.references, complete, at: now - age,
      rows: [{ id: uuid(20), profileIds: null }, { id: uuid(21), referencesProfile: true }] };
  }, r => {
    r.entries = [{ id: uuid(10) }, { id: uuid(11), enabled: !disabled }, { id: uuid(12) }];
  });
  const result = await run(3599, false, false);
  const [a, b, c] = result.entries.map(r => r.entry);
  const [x, y, z] = result.rules.map(r => r.rule);
  assert.deepEqual(result.evidenceGaps, { decision: "pending", enabledOnly: [a], validationOnly: [b], both: [c],
    refresh: [], unavailable: [x], omitted: [z], checksToSettleAll: { minimum: 5, maximum: 6 } });
  const expired = await run(3600, true, true);
  assert.deepEqual(expired.evidenceGaps, { decision: "deviation", enabledOnly: [a], validationOnly: [], both: [c],
    refresh: [x,y,z], unavailable: [], omitted: [], checksToSettleAll: { minimum: 5, maximum: 6 } });
  const complete = await run(1, true, false);
  assert.equal(complete.evidenceGaps.decision, "deviation");
  assert.deepEqual(complete.evidenceGaps.omitted, []);
  assert.deepEqual(complete.evidenceGaps.unavailable, [x]);
  assert.ok(!JSON.stringify(complete).includes(uuid(10)));
});

test("pending batch covers half by finding weight, excludes current ties until exact expiry, and respects partial history", async () => {
  const run = (age, complete) => collect(message, (o, now) => {
    o.ttlSeconds = 10;
    o.findings.rows = [..."zzaayyybcdefff"].map((address, i) => ({ id: "f" + i, address }));
    o.history.complete = complete;
    o.history.rows = [..."ffedcc"].map((address, i) => ({ address, id: "r" + i,
      at: now - (address === "d" ? 1 : age), verdict: i === 5 ? "malicious" : "clean" }));
  });
  const result = await run(9, true);
  assert.deepEqual(result.workload, { pendingFindings: 9, halfBatch: ["y","a"], coveredFindings: 5,
    nextExpiry: { inSeconds: 1, addresses: ["e","f"], pendingFindingsAfter: 13 } });
  assert.equal((await run(10, true)).workload.pendingFindings, 13);
  assert.deepEqual((await run(9, false)).workload, { pendingFindings: 14, halfBatch: ["f","y","a"],
    coveredFindings: 8, nextExpiry: null });
  assert.deepEqual((await collect(message, o => { o.findings.rows = []; })).workload,
    { pendingFindings: 0, halfBatch: [], coveredFindings: 0, nextExpiry: null });
});

test("retained mix excludes one-sided records and exposes offsetting changes despite unresolved labels", async () => {
  const pairs = [["on","off"], ["off","default_off"], ["default_off","on"], ["off",null], [null,"on"], [null,null]];
  const result = await collect(modes, o => {
    for (const [i, side] of ["approved", "current"].entries()) {
      o[side].rows = pairs.map((p, j) => ({ package: "A", group: "g" + j, mode: p[i] }));
      o[side].rows.push({ package: "A", group: side, mode: "on" });
    }
    o.approved.complete = false;
  });
  const completions = pairs.reduce((all, pair) => pair.reduce((rows, m) => rows.flatMap(r =>
    (m ? [m] : ["on","off","default_off"]).map(x => [...r, x])), all), [[]]);
  const exact = completions.map(r => {
    const changes = pairs.filter((_, i) => r[2*i] !== r[2*i+1]).length;
    const difference = ["on","off","default_off"].reduce((sum, m) => sum + Math.max(0,
      r.filter((v, i) => v === m && i % 2).length - r.filter((v, i) => v === m && i % 2 === 0).length), 0);
    return { changes, difference, hidden: changes - difference };
  });
  const range = field => ({ minimum: Math.min(...exact.map(r => r[field])), maximum: Math.max(...exact.map(r => r[field])) });
  assert.deepEqual(result.retainedMix, { retained: 6, byIdentity: range("changes"), byTotalsAlone: range("difference"),
    minimumHiddenChanges: 3 });
  assert.equal(range("hidden").minimum, 3);
});

test("volume bridge separates a shrinking denominator from a rising share and tests exact crossings", async () => {
  assert.deepEqual((await collect(category)).volumeBridge, { exactShare: "rose",
    atPreviousShare: { floor: 40, ceiling: 40 }, totalEffect: { floor: -60, ceiling: -60 },
    mixEffect: { floor: 40, ceiling: 40 }, toReachOrCrossPreviousShare: 40 });
  const near = await collect(category, o => {
    for (const [i, s] of [o.previous, o.current].entries()) {
      s.counts = { category: 999999999999 - i, total: 1000000000000 - i };
      s.percent = 100;
    }
  });
  assert.equal(near.changePoints, 0);
  assert.deepEqual(near.volumeBridge, { exactShare: "fell",
    atPreviousShare: { floor: 999999999998, ceiling: 999999999999 }, totalEffect: { floor: -1, ceiling: 0 },
    mixEffect: { floor: -1, ceiling: 0 }, toReachOrCrossPreviousShare: 1 });
  assert.equal((await collect(category, o => { o.current.percent = 21; })).volumeBridge, null);
  assert.equal((await collect(category, o => { delete o.previous.counts; })).volumeBridge, null);
});

test("maximum ledgers bind within the canonical cap, including repeated aliases and all tied latest rows", async () => {
  for (const state of ["open", "resolved"]) {
    const result = await collect(campaign, o => {
      o.dataset = label(25);
      o.event = label(26);
      o.indicators.rows = batch(24, i => ({ ...o.indicators.rows[0], id: label(i), dataset: o.dataset, event: o.event }));
      o.issues.rows = batch(24, i => ({ ...o.issues.rows[0], id: label(i), state }));
    });
    assert.equal(result.openCover.minimumIssues, state === "open" ? 1 : 0);
  }
  const review = await collect(message, (o, now) => {
    o.findings.rows = batch(48, i => ({ id: label(i), address: label(i) }));
    o.history.rows = batch(96, i => ({ id: label(i), address: label(i % 48), at: now, verdict: "clean" }));
  });
  assert.equal(review.workload.nextExpiry.addresses.length, 48);
  const gaps = await collect(profile, o => {
    o.approved.entries = batch(24, i => ({ id: uuid(i), requireValidation: true }));
    o.approved.rules = batch(24, uuid);
  }, r => { r.entries = batch(256, i => ({ id: uuid(i) })); });
  assert.deepEqual(gaps.evidenceGaps.checksToSettleAll, { minimum: 48, maximum: 72 });
  const disjoint = await collect(modes, o => {
    for (const [i, side] of ["approved", "current"].entries()) {
      o[side].rows = batch(48, j => ({ group: label(i * 48 + j), package: "A", mode: "default_off" }));
      o[side].complete = false;
    }
  });
  assert.equal(disjoint.groups.length, 96);
  assert.equal(disjoint.retainedMix.retained, 0);
});

test("each new field remains optional for earlier snapshots and strictly validated when present", async () => {
  for (const [short, name] of [[campaign, "openCover"], [profile, "evidenceGaps"], [message, "workload"],
    [modes, "retainedMix"], [category, "volumeBridge"]]) {
    const result = await collect(short, undefined, () => {});
    const { [name]: extra, ...legacy } = result;
    const c = collectors["cloudflare/" + short];
    assert.ok(extra);
    assert.deepEqual(c.answer.parse(legacy), legacy);
    assert.equal(c.answer.safeParse({ ...result, [name]: { ...extra, bogus: 1 } }).success, false);
  }
});
