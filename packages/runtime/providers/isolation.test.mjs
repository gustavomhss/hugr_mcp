import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { collectIsolated } from "./isolation.mjs";
import { collectBatch, evidenceTemplates } from "./session.mjs";
import { CollectionFailure } from "./transport.mjs";
import { tasks as stripe } from "./tasks/stripe.examples.mjs";
import { tasks as sentry } from "./tasks/sentry.examples.mjs";
import { examples as supabase } from "./supabase.examples.mjs";

const now = 1700000000;
const config = (...sources) => ({ version: 1, bindScope: true, sources });
const source = (examples, id) => ({ id, options: examples[id].options });
const balance = source(stripe, "stripe/balance_fund_flow_reconciliation");
const charges = source(stripe, "stripe/authorization_pattern_analysis");
const recovery = source(supabase, "supabase/pitr_restore_readiness");
const refund = {
  id: "stripe/ops_charge_refund_resolver", options: { mode: "refunds_only", live: false, id: "ch_secret" },
};
const matches = code => error => error instanceof CollectionFailure && error.code === code;

function host() {
  const warnings = [], requests = [];
  return {
    warnings, requests, warn: message => warnings.push(message), clock: () => now * 1000,
    env: { STRIPE_SECRET_KEY: "secret", SUPABASE_ACCESS_TOKEN: "secret" },
    async fetchImpl(url) {
      const path = url.pathname;
      requests.push(path);
      if (url.hostname === "api.supabase.com") return Response.json((await supabase[recovery.id].mock({ path })).body);
      if (path === "/v1/charges") return Response.json((await stripe[charges.id].mock({ path })).body);
      return new Response("private response", { status: 403 });
    },
  };
}

test("a failed provider discards its earlier successes but preserves scoped peers and local work", async () => {
  const selected = config(charges, balance, recovery, refund);
  const deps = host();
  const { registry, seeded } = await collectIsolated(selected, deps);
  assert.deepEqual(seeded, []);
  assert.deepEqual([...registry.keys()], ["stripe_balance_first_difference", "supabase_recovery_point"]);
  assert.deepEqual(deps.warnings, ["Provider group stripe unavailable (access_denied). Tools omitted."]);
  assert.deepEqual(deps.requests.filter(path => path.startsWith("/v1/charges")), ["/v1/charges", "/v1/charges/ch_secret"]);
  const tool = registry.get("supabase_recovery_point");
  const query = { incidentAt: now - 200, toleranceSeconds: 60 };
  const signal = new AbortController().signal;
  assert.equal((await tool.invoke(query, signal)).structuredContent.findings.answer.distanceSeconds, 20);
  assert.equal((await tool.invoke({ ...query, project: "elsewhere" }, signal)).isError, true);
  await assert.rejects(collectBatch(selected, host()), matches("access_denied"));
});

test("missing credentials skip one provider and errors cannot leak through warnings", async () => {
  const deps = host();
  delete deps.env.STRIPE_SECRET_KEY;
  const { registry } = await collectIsolated(config(refund, balance), deps);
  assert.deepEqual([...registry.keys()], ["stripe_balance_first_difference"]);
  assert.equal(deps.requests.length, 0);
  assert.deepEqual(deps.warnings, ["Provider group stripe unavailable (not_configured). Tools omitted."]);
  const denied = host();
  denied.fetchImpl = async () => { throw new CollectionFailure("secret\nforged"); };
  await assert.rejects(collectIsolated(config(refund, recovery), denied), matches("all_providers_failed"));
  assert.deepEqual(denied.warnings, [
    "Provider group stripe unavailable (collection_failed). Tools omitted.",
    "Provider group supabase unavailable (collection_failed). Tools omitted.",
  ]);
});

test("reject invalid global selections before any read or history operation", async () => {
  const deps = host();
  for (const invalid of [
    { ...config(recovery), history: { directory: "/unopened", snapshotTtlSeconds: 60 } },
    { ...config(recovery), extra: true }, config(recovery, charges, recovery),
    config(recovery, { ...charges, id: "stripe/unknown" }), config(recovery, { ...charges, extra: true }),
    config(...Array.from({ length: 39 }, (_, index) => ({ id: "stripe/item" + index, options: {} }))),
  ]) await assert.rejects(collectIsolated(invalid, deps), matches("invalid_config"));
  assert.deepEqual(deps.requests, []);
  assert.deepEqual(deps.warnings, []);
});

test("one deadline limits a maximum of three active provider reads", async () => {
  const pd = { id: "pagerduty/service_topology_snapshot", connection: { region: "us" },
    options: { services: ["A", "B", "C", "D"], focus: ["D"] } };
  const issues = { ...source(sentry, "sentry/error_backlog_overview"), connection: { region: "global" } };
  const deps = host();
  Object.assign(deps.env, { PAGERDUTY_API_TOKEN: "secret", SENTRY_AUTH_TOKEN: "secret" });
  let active = 0, peak = 0;
  const hosts = new Set();
  deps.fetchImpl = async url => {
    hosts.add(url.hostname);
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return new Response("", { status: 429 });
  };
  const selection = config(refund, recovery, issues, pd, balance);
  await collectIsolated(selection, deps);
  assert.equal(hosts.size, 4);
  assert.equal(peak, 3);
  assert.equal(deps.warnings.length, 4);
  assert(deps.warnings.every(message => message.includes("rate_limited")));
  await assert.rejects(collectIsolated(selection, { ...deps, signal: AbortSignal.abort() }), matches("timeout"));
});

test("discard evidence that expired while another group was still running", async t => {
  const dir = await mkdtemp(join(tmpdir(), "isolation-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "source.json");
  const { entries, ...options } = balance.options;
  const selection = config({ ...balance, options, evidence: { file, fields: ["entries"], maxAgeSeconds: 1 } }, recovery);
  const [template] = evidenceTemplates(selection);
  await writeFile(file, JSON.stringify({ ...template, observedAt: now, options: { entries } }));
  const deps = host();
  // Each group checks preparation and collection time. The file group also
  // checks expiry at completion. Advance only for the final registry merge.
  let ticks = 0;
  deps.clock = () => (now + (++ticks > 5 ? 2 : 0)) * 1000;
  const result = await collectIsolated(selection, deps);
  assert.equal(ticks, 6);
  assert.deepEqual([...result.registry.keys()], ["supabase_recovery_point"]);
  assert.deepEqual(deps.warnings, ["Provider group stripe unavailable (evidence_stale). Tools omitted."]);
});
