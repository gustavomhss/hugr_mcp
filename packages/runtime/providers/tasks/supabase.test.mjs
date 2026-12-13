import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./supabase.mjs";
import { tasks } from "./supabase.examples.mjs";

const build = "supabase/edge_deploy_readiness", policy = "supabase/jwt_rotation_scope";
const network = "supabase/network_threat_view", scaling = "supabase/replica_scale_readiness";
const auth = "supabase/session_compromise_assessment", storage = "supabase/storage_compliance_snapshot";
async function run(id, edit = () => {}, change = () => {}) {
  const c = collectors[id], task = tasks[id], raw = structuredClone(task.options);
  edit(raw);
  const io = { now: task.now };
  if (task.mock) io.get = async (path, query) => {
    const reply = await task.mock({ path, query });
    const body = structuredClone(reply.body);
    change(body, reply.headers);
    return { body, headers: reply.headers };
  };
  const result = await c.collect(c.config.parse(raw), io);
  assert.deepEqual(result, c.answer.parse(result));
  return result;
}

for (const [id, fixture] of Object.entries(tasks)) {
  test(id + " synthetic operator answer", async () => {
    const c = collectors[id];
    z.toJSONSchema(c.config, { io: "input" });
    z.toJSONSchema(c.answer, { io: "output" });
    const result = await run(id);
    for (const [path, expected] of Object.entries(fixture.expected)) {
      assert.deepEqual(path.split(".").reduce((r, k) => r[k], result), expected);
    }
    assert(!JSON.stringify(result).includes(fixture.options.ref));
    await assert.rejects(run(id, o => { o.ref = "zzzzzzzzzzzzzzzzzzzz"; }), /inconsistent/);
  });
  if (fixture.mock) test(id + " rejects continuation, malformed responses and transport failures", async () => {
    await assert.rejects(run(id, undefined, (_, h) => h.set("link", "next")), /inconsistent/);
    await assert.rejects(run(id, undefined, body => {
      if (Array.isArray(body)) body.push({});
      else delete body.config;
    }), /inconsistent/);
    for (const code of ["timeout", "rate_limited", "access_denied"]) {
      await assert.rejects(run(id, undefined, () => { throw Error(code); }), { message: code });
    }
  });
}

test("CI comparisons separate input differences, coverage gaps and conflicting evidence", async () => {
  const r = await run(build, o => {
    o.second.revision = "f".repeat(40);
    o.first.dependenciesSha256 = null;
    o.second.files.pop();
    o.second.coverage = "partial";
  });
  assert.equal(r.repeatability, "inconclusive");
  assert.deepEqual(r.differingInputs, ["revision"]);
  assert.deepEqual(r.unknownInputs, ["dependenciesSha256"]);
  assert.equal(r.files[1].result, "missing_second");
  const conflict = await run(build, o => { o.second.artifactSha256 = o.first.artifactSha256; });
  assert.equal(conflict.repeatability, "conflicting_evidence");
  const identical = await run(build, o => { o.second = { ...o.first, run: "two" }; });
  assert.equal(identical.repeatability, "identical");
  await assert.rejects(run(build, o => { o.second.run = o.first.run; }));
});

test("policy expires at the boundary, never matches removed rows or duplicate IDs", async () => {
  const r = await run(policy, o => { o.policy.rules[2].exceptionUntil = tasks[policy].now; }, rows => {
    rows[1].status = "REMOVED";
    rows[2].id = "extra";
    rows[0].slug = "untrusted-name";
  });
  assert.deepEqual(r.functions.map(f => f.result), ["removed", "missing_function", "deviation"]);
  assert.equal(r.outsidePolicy, 1);
  assert(!JSON.stringify(r).includes("untrusted-name"));
  await assert.rejects(run(policy, undefined, rows => rows.push(rows[0])));
  assert.equal((await run(policy, undefined, rows => { rows.length = 0; })).unknown, 3);
});

test("partial lists retain positive membership only and hide addresses", async () => {
  const r = await run(network, o => {
    o.proposal.coverage = "partial";
    o.inventory.addresses.push({ label: "peer", ip: "192.0.2.127" });
  });
  assert.deepEqual(r.changes.map(c => c.result), ["inconclusive", "unchanged"]);
  assert.equal(r.changes[0].after, null);
  assert(!JSON.stringify(r).includes("192.0.2"));
  await assert.rejects(run(network, o => { o.proposal.cidrs = ["192.0.2.256/24"]; }));
  await assert.rejects(run(network, undefined, row => { row.status = "stored"; }));
});

test("pending comparison handles /0 and /32 and requires an explicit pending list", async () => {
  const pending = o => { o.proposal = "pending"; };
  const r = await run(network, pending, row => {
    row.config.dbAllowedCidrs = ["0.0.0.0/0"];
    row.pending_config = { dbAllowedCidrs: ["192.0.2.130/32"] };
  });
  assert.equal(r.changes[0].result, "unchanged");
  await assert.rejects(run(network, pending));
});

test("pool plan uses smallest budget and preserves other evidence with unknown cost", async () => {
  function add(o) {
    o.pools.push({ ...o.pools[0], pool: "secondary", side: "server", reserve: 1, perReplica: 10 });
    o.readings.rows.unshift({ ...o.readings.rows[0], side: "server", used: 4 });
  }
  const r = await run(scaling, add, rows => { rows[0].connection_string = "private"; });
  assert.deepEqual(r.limiting, ["secondary"]);
  assert.equal(r.additional, 1);
  assert(!JSON.stringify(r).includes("private"));
  const missing = await run(scaling, o => { add(o); o.pools[1].perReplica = null; });
  assert.equal(missing.additional, null);
  assert.equal(missing.pools[1].margin, 10);
  assert.equal(missing.plan, "exceeds");
  assert.deepEqual(missing.limiting, []);
  assert.equal((await run(scaling, o => { o.maxAgeSeconds = 59; })).plan, "unknown");
  assert.equal((await run(scaling, o => { o.requested = 2; })).plan, "fits");
});

test("login events require explicit owner, identity and half-open window", async () => {
  const r = await run(auth, o => {
    const e = o.logins.events[0];
    o.logins.events.push({ ...e, owner: null }, { ...e, identity: null }, { ...e, at: o.end },
      { ...e, at: o.profile.lastLogin, identity: "B" });
    o.profile.identities[0].lastLogin = null;
  });
  assert.deepEqual(r.ambiguousEvents, [1, 2]);
  assert.equal(r.outsideWindow, 1);
  assert.deepEqual(r.identities[1].profileEvents, [4]);
  assert.deepEqual(r.identities[0].otherEvents, [0]);
  assert.equal(r.identities[0].result, "missing_time");
  assert(!JSON.stringify(r).includes("169999"));
  await assert.rejects(run(auth, o => { o.logins.events[0].owner = "other"; }));
  await assert.rejects(run(auth, o => { o.profile.email = "invalid"; }));
});

test("storage rejects incompatible snapshots and withholds totals for overlapping or missing ranges", async () => {
  const r = await run(storage, o => { o.expected.parts.push({ ...o.expected.parts[0] }); });
  assert.deepEqual(r.expectedOverlaps, [0, 2]);
  assert.equal(r.totals, null);
  assert.equal(r.pairs[0].deltaBytes, null);
  assert.equal(r.pairs[1].deltaBytes, 10);
  const unmatched = await run(storage, o => { o.observed.parts.shift(); });
  assert.equal(unmatched.totals, null);
  assert.equal(unmatched.pairs[0].result, "unmatched");
  assert.equal((await run(storage, o => { o.observed.coverage = "partial"; })).totals, null);
  await assert.rejects(run(storage, o => { o.observed.at--; }));
  await assert.rejects(run(storage, o => { o.expected.unit = "KB"; }));
});

test("offline network manifests require matching project and preserve unknown baseline membership", async () => {
  const c = collectors[network], o = structuredClone(tasks[network].options);
  o.baseline = { ref: o.ref, revision: "v1", coverage: "complete", cidrs: ["192.0.2.0/24"] };
  const runLocal = async () => c.answer.parse(await c.collect(c.config.parse(o), { now: tasks[network].now }));
  assert.equal(c.kindFor(o), "local");
  assert.equal((await runLocal()).changes[0].result, "leaves");
  o.baseline.coverage = "partial";
  o.baseline.cidrs = [];
  assert.equal((await runLocal()).changes[0].result, "inconclusive");
  o.baseline.ref = "zzzzzzzzzzzzzzzzzzzz";
  await assert.rejects(runLocal);
});

test("omitted pool cost leaves both requested plan and maximum unknown", async () => {
  const r = await run(scaling, o => { delete o.pools[0].perReplica; });
  assert.equal(r.additional, null);
  assert.equal(r.plan, "unknown");
  assert.deepEqual(r.pools[0].gaps, ["missing_cost"]);
});
