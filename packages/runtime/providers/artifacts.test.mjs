import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { collectBatch, preflight, replayBatch } from "./session.mjs";
import { tasks as stripe } from "./tasks/stripe.examples.mjs";
import { tasks as supabase } from "./tasks/supabase.examples.mjs";

const id = "stripe/balance_fund_flow_reconciliation";
const { now, options } = stripe[id];
const signal = new AbortController().signal;
const deps = { env: {}, clock: () => now * 1000 };
const fails = code => error => error.code === code && !JSON.stringify(error).includes("private");
const temporary = async t => {
  const dir = await mkdtemp(join(tmpdir(), "host-import-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

async function ledger(t) {
  const dir = await temporary(t);
  const balances = join(dir, "balances.json"), payments = join(dir, "payments.jsonl");
  const base = { match: { "/team": "store", "/mode": false }, observedAt: "/exported", maxAgeSeconds: 120 };
  const artifacts = [
    { ...base, file: balances, fields: { opening: "/day~1start", checkpoints: "/report/observations" } },
    { ...base, file: payments, format: "jsonl", fields: {
      entries: { from: "", columns: { entry: "/txn", at: "/posted", netMinor: "/amount/net" } },
    } },
  ];
  const document = { team: "store", mode: false, exported: new Date(now * 1000).toISOString(),
    "day/start": options.opening, report: { observations: options.checkpoints } };
  const rows = options.entries.map(({ entry, at, netMinor }) => ({
    txn: entry, posted: at, amount: { net: netMinor }, ignore: "private", team: "store", mode: false, exported: now,
  }));
  const refresh = () => Promise.all([
    writeFile(balances, JSON.stringify(document)),
    writeFile(payments, rows.map(row => JSON.stringify(row)).join("\n") + "\n"),
  ]);
  await refresh();
  const source = { id, options: { live: false, currency: "usd" }, artifacts };
  return { config: { version: 1, sources: [source] }, source, artifacts, document, rows, refresh, dir };
}

test("combine a JSON report and JSON Lines ledger without a producer or credentials", async t => {
  const { config } = await ledger(t);
  const status = await preflight(config, deps);
  assert.equal(status.sources[0].evidence, true);
  const { registry } = await collectBatch(config, deps);
  const tool = registry.get("stripe_balance_first_difference");
  const result = await tool.invoke({}, signal);
  const { answer } = result.structuredContent.findings;
  assert.equal(answer.overallDifferenceMinor, 0);
  assert.equal(answer.intervals[0].differenceMinor, -5);
  assert(!JSON.stringify(result).includes("private"));
  assert((await tool.invoke({ artifacts: [] }, signal)).isError);
});

test("every record must match scope and age before any selected API opens", async t => {
  const { config, rows, refresh } = await ledger(t);
  const direct = "stripe/authorization_pattern_analysis";
  config.sources.unshift({ id: direct, options: stripe[direct].options });
  let reads = 0;
  const run = () => collectBatch(config, { ...deps, env: { STRIPE_SECRET_KEY: "private" }, fetchImpl() { reads++; } });
  rows[1].team = "other";
  await refresh();
  await assert.rejects(run(), fails("evidence_mismatch"));
  rows[1].team = "store";
  for (const exported of [now + 1, now - 121, "2026-02-31T12:00:00Z"]) {
    rows[1].exported = exported;
    await refresh();
    await assert.rejects(run(), fails(typeof exported === "number" ? "evidence_stale" : "invalid_evidence"));
  }
  assert.equal(reads, 0);
});

test("reject ambiguous bindings, absent selectors, unapproved fields, oversized and linked exports", async t => {
  const { config, source, artifacts, dir } = await ledger(t);
  const check = (change, code = "invalid_config") =>
    assert.rejects(preflight({ ...config, sources: [{ ...source, ...change }] }, deps), fails(code));
  await check({ options: { ...source.options, entries: [] } });
  await check({ evidence: { file: artifacts[0].file, fields: ["entries"] } });
  await check({ artifacts: [artifacts[0], ...artifacts] });
  const first = (change, code) => check({ artifacts: [{ ...artifacts[0], ...change }, artifacts[1]] }, code);
  await first({ match: {} });
  await first({ fields: { live: "/mode" } });
  await first({ fields: { opening: "/constructor" } }, "evidence_mismatch");
  await first({ file: "relative" });
  const link = join(dir, "symlink");
  await symlink(artifacts[0].file, link);
  await first({ file: link }, "invalid_evidence");
  for (const text of ["", "invalid", " ".repeat(1024 * 1024 + 1), Buffer.from([255])]) {
    await writeFile(artifacts[1].file, text);
    await assert.rejects(preflight(config, deps), fails("invalid_evidence"));
  }
});

test("earliest row expiry caps the replay even after all exports are removed", async t => {
  const { config, rows, refresh, dir, artifacts } = await ledger(t);
  rows[0].exported = now - 119;
  await refresh();
  config.history = { directory: join(dir, "history"), snapshotTtlSeconds: 300 };
  const env = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") };
  await collectBatch(config, { ...deps, env });
  for (const { file } of artifacts) await rm(file);
  const at = seconds => replayBatch(config, { env, clock: () => (now + seconds) * 1000 });
  assert.equal((await at(1)).registry.size, 1);
  await assert.rejects(at(2), fails("snapshot_expired"));
  artifacts[0].match["/team"] = "other";
  await assert.rejects(at(1), fails("snapshot_mismatch"));
});

test("rolling builds retain the previous manifest across changing paths, never across projects or export scopes", async t => {
  const dir = await temporary(t);
  const id = "supabase/edge_deploy_readiness";
  const { ref, fn, first, second } = supabase[id].options;
  const env = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex"),
    get SUPABASE_ACCESS_TOKEN() { throw Error("local task read ambient token"); } };
  async function run(manifest, team, tick) {
    const file = join(dir, "build" + tick + ".json");
    await writeFile(file, JSON.stringify({ ref, team, manifest, observedAt: now + tick }));
    return collectBatch({ version: 1, history: { directory: join(dir, "history") }, sources: [{
      id, options: { ref, fn, rolling: true },
      artifacts: [{ file, match: { "/ref": ref, "/team": team }, observedAt: "/observedAt", fields: { second: "/manifest" } }],
    }] }, { env, clock: () => (now + tick) * 1000 });
  }
  assert.deepEqual((await run(first, "demo", 1)).seeded, [id]);
  assert.deepEqual((await run(second, "other", 2)).seeded, [id]);
  await assert.rejects(run({ ...second, ref: "x".repeat(20) }, "demo", 3));
  const { registry } = await run(second, "demo", 4);
  const result = await registry.get("supabase_compare_edge_builds").invoke({}, signal);
  assert.equal(result.structuredContent.findings.answer.files[0].result, "changed");
});

test("an explicitly selected direct balance replaces manual rows and replays without a Stripe key", async t => {
  const directory = await temporary(t);
  const options = { live: false, currency: "usd", trackBalances: 2 };
  const source = { id, options, connection: { connectedAccount: "acct_demo" } };
  const config = { version: 1, sources: [source], history: { directory, snapshotTtlSeconds: 180 } };
  const env = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex"), STRIPE_SECRET_KEY: "synthetic" };
  let tick = 0;
  const clock = () => (now + tick) * 1000;
  const requests = [];
  async function fetchImpl(url, init) {
    assert.equal(init.method, "GET");
    assert.equal(init.headers["stripe-account"], "acct_demo");
    requests.push(url.pathname);
    if (url.pathname === "/v1/balance") {
      return Response.json({ object: "balance", livemode: false,
        available: [{ currency: "usd", amount: tick ? 115 : 100 }], pending: [{ currency: "usd", amount: 0 }] });
    }
    assert.equal(url.pathname, "/v1/balance_transactions");
    assert.equal(url.searchParams.get("created[gte]"), String(now + 1));
    return Response.json({ object: "list", has_more: false, url: url.pathname, data: [
      { object: "balance_transaction", id: "txn_demo", balance_type: "payments", created: now + 1, net: 20, currency: "usd" },
    ] });
  }
  const args = { env, clock, fetchImpl };
  assert.equal((await preflight(config, args)).sources[0].kind, "direct");
  assert.deepEqual((await collectBatch(config, args)).seeded, [id]);
  tick = 60;
  const { registry } = await collectBatch(config, args);
  const name = "stripe_balance_first_difference";
  const result = await registry.get(name).invoke({}, signal);
  assert.equal(result.structuredContent.findings.kind, "direct");
  assert.equal(result.structuredContent.findings.answer.overallDifferenceMinor, -5);
  const replay = await replayBatch(config, { clock, env: { HUGR_MCP_HISTORY_KEY: env.HUGR_MCP_HISTORY_KEY } });
  assert.deepEqual(await replay.registry.get(name).invoke({}, signal), result);
  assert.deepEqual(requests, ["/v1/balance", "/v1/balance", "/v1/balance_transactions"]);
});

test("a slow collection cannot commit expired inputs with replay disabled", async t => {
  const { config } = await ledger(t);
  let reads = 0;
  await assert.rejects(collectBatch(config, { env: {}, clock: () => (now + (++reads >= 3 ? 121 : 0)) * 1000 }),
    fails("evidence_stale"));
});
