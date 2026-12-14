import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { questionCatalog, readQuestion } from "../studio/questions.mjs";
import { diagnosticFields } from "./composition/contracts.mjs";
import { planner } from "./composition/planner.mjs";
import { tasks } from "./tasks/supabase.examples.mjs";

const example = name => readFile(new URL("../examples/" + name + ".json", import.meta.url), "utf8");
const local = JSON.parse(await example("build-growth"));
const { plan } = readQuestion(await example("build-stage"));
const remote = "supabase/jwt_rotation_scope";
const { options, mock } = tasks[remote];
const selection = { ...local, sources: [...local.sources, { id: remote, options }] };

test("all typed diagnostics and portable questions are discoverable without accounts", () => {
  const fields = Object.values(diagnosticFields());
  assert.equal(fields.length, 108);
  assert(fields.every(item => Object.keys(item.fields).length));
  const questions = questionCatalog();
  assert.equal(questions.length, 47);
  assert.equal(new Set(questions.map(q => q.id)).size, 47);
  const api = planner(local);
  for (const { question } of questions) {
    assert.deepEqual(readQuestion(JSON.stringify(question)), question);
    if (question.kind === "composition") api.plan({ plan: question.plan });
  }
  assert.equal(api.suggest("build growth").candidates[0].template, "build_growth");
  assert.equal(api.fields(plan.steps[1].id).fields["rows[].deltaSeconds"], "number");
  assert.throws(() => api.fields(remote), /source_not_selected/);
  assert.throws(() => planner(local, 193));
});

test("a zero-read host can distinguish compile from install on a single build", async () => {
  const api = planner(local, 0, { env: {} });
  for (const stage of ["install", "compile"]) {
    const variant = structuredClone(plan);
    variant.steps[1].checks[0].where[0].value = stage;
    const report = api.plan({ plan: variant }, true);
    assert.equal(report.maxProviderReads, 0);
    assert.equal(report.ready, true);
    const { result, providerReads } = await api.execute(report.receipt);
    assert.equal(result.outcome, stage === "install" ? "not_observed" : "observed");
    assert.equal(result.evidence[1].checks[0].actual, stage === "install" ? 0 : 1);
    assert.equal(providerReads, 0);
    await assert.rejects(api.execute(report.receipt), /plan_required/);
  }
});

test("previews, missing sources and blocked dependencies cause no provider calls", async () => {
  let reads = 0, now = Date.now();
  const api = planner(selection, 1, {
    env: { SUPABASE_ACCESS_TOKEN: "fixture" }, clock: () => now,
    fetchImpl: async url => {
      reads++;
      const { body } = await mock({ path: new URL(url).pathname });
      return Response.json(body);
    },
  });
  const custom = structuredClone(plan);
  delete custom.align;
  custom.steps.push({ id: remote, dependsOn: [custom.steps[1].id],
    checks: [{ field: "deviations", op: "gt", value: 0 }] });
  const request = { plan: custom };
  const missing = planner(local).plan(request, true);
  assert.deepEqual(missing.missing, [remote]);
  assert(!missing.ready && !missing.receipt);
  assert(!planner(selection, 0).plan(request, true).ready);
  const expired = api.plan(request, true);
  now += 300000;
  await assert.rejects(api.execute(expired.receipt), /plan_required/);
  const prepared = api.plan(request, true);
  const pending = api.plan(request, true);
  assert.equal(prepared.maxProviderReads, 1);
  assert.deepEqual(prepared.providerSources, [remote]);
  assert(!JSON.stringify(prepared).includes(options.ref));
  custom.steps[1].checks[0].where[0].value = "install";
  const skipped = await api.execute(api.plan(request, true).receipt);
  assert.equal(skipped.result.outcome, "inconclusive");
  assert.equal(skipped.result.blocked[0].id, remote);
  assert.deepEqual(skipped.collected, plan.steps.map(step => step.id));
  assert.equal(reads, 0);
  const run = await api.execute(prepared.receipt);
  assert.equal(run.result.outcome, "observed");
  assert.equal(run.providerReads, 1);
  assert.equal(run.remainingReads, 0);
  assert.equal(reads, 1);
  await assert.rejects(api.execute(pending.receipt), /read_limit/);
  assert(!api.plan(request, true).ready);
  assert.equal(api.plan({ plan }).ready, true);
});
