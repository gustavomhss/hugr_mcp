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

test("successive Edge runs seed then compare within project/function only", async () => {
  const c = collectors[build];
  const { ref, fn, first, second } = tasks[build].options;
  const options = c.config.parse({ ref, fn, rolling: true, second: first });
  assert.deepEqual(c.historyKey(options), { ref, fn });
  assert.equal(c.historyKey(tasks[build].options), null);
  const history = { save(value) { this.previous = { value }; }, bootstrap() { throw Error("seeded"); } };
  await assert.rejects(c.collect(options, {}));
  await assert.rejects(c.collect(options, { history }), /seeded/);
  assert.deepEqual(history.previous.value, first);
  await assert.rejects(c.collect(options, { history }), /inconsistent/);
  await assert.rejects(c.collect({ ...options, second: { ...second, fn: "other" } }, { history }), /inconsistent/);
  assert.deepEqual(history.previous.value, first);
  assert.deepEqual(await c.collect({ ...options, second }, { history }), await run(build));
  assert.deepEqual(history.previous.value, second);
  assert(!c.config.safeParse({ ...options, first }).success);
});

test("project policy expands by ID and retains missing overrides without exposing discovered identifiers", async () => {
  const edit = o => { o.policy = { ref: o.ref, revision: "v3", all: true, verify: true,
    overrides: [o.policy.rules[2], { id: "absent", fn: "X", verify: false }] }; };
  const r = await run(policy, edit, rows => { rows[1].id = "a_sensitive"; });
  assert.deepEqual(r.functions.map(f => f.result), ["exception", "missing_function", "deviation", "missing_flag"]);
  assert.match(r.functions[2].fn, /^F_[a-f0-9]{16}$/);
  assert(!JSON.stringify(r).includes("a_sensitive"));
  assert.equal(r.outsidePolicy, 0);
  await assert.rejects(run(policy, edit, rows => {
    for (let i = 0; i < 46; i++) rows.push({ id: "new" + i, status: "ACTIVE" });
  }));
  await assert.rejects(run(policy, o => { edit(o); o.policy.overrides.push(o.policy.overrides[0]); }));
});

test("IPv4 change sets reuse complete baselines and reject conflicting operations", async () => {
  const edit = o => { o.proposal = { ref: o.ref, revision: "v2", remove: ["192.0.2.0/24"], add: o.proposal.cidrs }; };
  assert.deepEqual(await run(network, edit), await run(network));
  await assert.rejects(run(network, o => { edit(o); o.proposal.remove = ["192.0.2.0/25"]; }));
  await assert.rejects(run(network, o => { edit(o); o.proposal.add = o.proposal.remove; }));
  await assert.rejects(run(network, o => {
    edit(o);
    o.baseline = { ref: o.ref, revision: "v1", coverage: "partial", cidrs: o.proposal.remove };
  }));
});

test("latest pool sample never borrows historical usage or ignores a foreign pool", async () => {
  const edit = o => {
    const { ref, at, rows } = o.readings;
    o.readings = { ref, samples: [{ ...rows[0], at }, { ...rows[0], at: at - 1, used: 0 }] };
  };
  assert.deepEqual(await run(scaling, edit), await run(scaling));
  const incomplete = o => {
    edit(o);
    o.pools.push({ ...o.pools[0], pool: "backend", side: "server" });
    o.readings.samples[1].side = "server";
  };
  assert.equal((await run(scaling, incomplete)).plan, "exceeds");
  const r = await run(scaling, o => { incomplete(o); o.requested = 2; });
  assert.equal(r.plan, "unknown");
  assert.deepEqual(r.pools[1].gaps, ["missing_usage"]);
  await assert.rejects(run(scaling, o => { edit(o); o.readings.samples[1].side = "server"; }));
  await assert.rejects(run(scaling, o => { edit(o); o.readings.samples.push(o.readings.samples[0]); }));
  await assert.rejects(run(scaling, o => { edit(o); o.readings.samples[1].at = tasks[scaling].now + 1; }));
});

test("rolling login window accepts whole UTC seconds without rounding distinct events together", async () => {
  const edit = o => {
    o.lastSeconds = o.end - o.start;
    delete o.end;
    delete o.start;
    o.logins.events[0].at = "2023-11-14T22:12:20Z";
  };
  assert.deepEqual(await run(auth, edit), await run(auth));
  const r = await run(auth, o => { edit(o); o.lastSeconds = 59; });
  assert.equal(r.outsideWindow, 1);
  assert.equal(r.identities[0].result, "outside_window");
  await assert.rejects(run(auth, o => { edit(o); o.logins.events[0].at = "2023-11-14T22:12:20.001Z"; }));
  await assert.rejects(run(auth, o => { o.lastSeconds = 300; }));
});

test("disjoint storage buckets sum object bytes at shared half-open boundaries and reject invalid projections", async () => {
  const edit = o => {
    o.boundaries = [0, 50, 100];
    for (const m of [o.expected, o.observed]) {
      m.objects = [{ index: 50, bytes: m.parts[1].bytes }, { index: 49, bytes: 40 },
        { index: 0, bytes: m.parts[0].bytes - 40 }];
      delete m.parts;
    }
  };
  assert.deepEqual(await run(storage, edit), await run(storage));
  const empty = await run(storage, o => { edit(o); o.observed.objects = []; });
  assert.equal(empty.totals.shortageBytes, 200);
  const partial = await run(storage, o => { edit(o); o.observed.coverage = "partial"; });
  assert.equal(partial.totals, null);
  assert(partial.pairs.every(row => row.result === "missing_bytes"));
  const gap = await run(storage, o => { edit(o); o.observed.objects[1].bytes = null; });
  assert.equal(gap.totals, null);
  assert.equal(gap.pairs[1].result, "excess");
  await assert.rejects(run(storage, o => { edit(o); o.observed.objects[0].index = 100; }));
  await assert.rejects(run(storage, o => { edit(o); o.observed.objects[0].index = 49; }));
  await assert.rejects(run(storage, o => { edit(o); o.boundaries = [0, 50, 50, 100]; }));
  await assert.rejects(run(storage, o => { edit(o); o.observed.objects[1].bytes = 100_000_000_000_000; }));
});
