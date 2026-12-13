import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { collectBatch, replayBatch } from "./session.mjs";
import { examples } from "./supabase.examples.mjs";
import { tasks } from "./tasks/supabase.examples.mjs";

test("Supabase projections and scoped negative evidence survive encrypted replay without provider credentials", async t => {
  const dir = await mkdtemp(join(tmpdir(), "supabase-replay-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const cases = { ...examples, ...tasks };
  delete cases["supabase/incident_triage"];
  const options = Object.fromEntries(Object.entries(cases).map(([id, c]) => [id, structuredClone(c.options)]));
  const { now } = examples["supabase/schema_deploy_gate"];
  const migration = options["supabase/schema_deploy_gate"];
  migration.manifest.files.push({ id: "20260103000000", hash: null });
  migration.negativeReceipt = { ref: migration.ref, environment: migration.environment,
    capturedAt: now, versions: ["20260103000000"] };
  const build = options["supabase/edge_deploy_readiness"];
  build.second.files = structuredClone(build.first.files);
  build.first.extractedSha256 = build.second.extractedSha256 = "b".repeat(64);
  options["supabase/jwt_rotation_scope"].nextReviewAt = now + 100;
  const pools = options["supabase/replica_scale_readiness"];
  const { at, rows: [row], ref } = pools.readings;
  pools.peakWindow = { start: at - 60, end: at, cadenceSeconds: 60 };
  pools.readings = { ref, samples: [{ ...row, at }, { ...row, at: at - 60, used: 90 }] };
  const store = options["supabase/storage_compliance_snapshot"];
  store.boundaries = [0, 100];
  for (const m of [store.expected, store.observed]) {
    m.objects = m.parts.map(({ start: index, bytes }) => ({ index, bytes }));
    delete m.parts;
  }
  const config = { version: 1, history: { directory: join(dir, "history"), snapshotTtlSeconds: 60 },
    sources: Object.entries(options).map(([id, options]) => ({ id, options })) };
  const paths = new Map([
    ["/database/migrations", "schema_deploy_gate"], ["/database/backups", "pitr_restore_readiness"],
    ["/config/database/pooler", "connection_pool_diagnostics"], ["", "fleet_cost_audit"],
    ["/functions", "jwt_rotation_scope"], ["/network-restrictions", "network_threat_view"],
  ]);
  const reader = { env: { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") }, clock: () => now * 1000 };
  const live = await collectBatch(config, { ...reader, env: { ...reader.env, SUPABASE_ACCESS_TOKEN: "synthetic" },
    async fetchImpl(url) {
      const name = paths.get(url.pathname.slice(("/v1/projects/" + ref).length));
      const { body, headers } = await cases["supabase/" + name].mock({ path: url.pathname });
      return Response.json(body, { headers });
    } });
  const offline = await replayBatch(config, reader);
  assert.equal(live.registry.size, 10);
  assert.equal(offline.registry.size, 10);
  const signal = new AbortController().signal;
  for (const [name, tool] of live.registry) {
    const query = { ...cases[tool.id].query };
    if (name === "supabase_recovery_point") query.marginSeconds = 120;
    const result = (await tool.invoke(query, signal)).structuredContent;
    assert(result?.findings?.answer, name);
    assert(Buffer.byteLength(JSON.stringify(result)) <= 20000);
    assert.deepEqual((await offline.registry.get(name).invoke(query, signal)).structuredContent, result);
    if (name === "supabase_migration_integrity") assert.equal(result.findings.answer.plan[1].application, "confirmed_not_applied");
    if (name === "supabase_recovery_point") assert.equal(result.findings.answer.distanceSeconds, 120);
  }
});
