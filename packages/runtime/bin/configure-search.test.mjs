import assert from "node:assert/strict";
import test from "node:test";
import { diagnostics, matches, search, SetupHint } from "./configure-search.mjs";

test("the README operator questions rank their intended diagnostic first", () => {
  for (const [query, expected] of [
    ["Which refunds succeeded or still need action?", "stripe_refund_reconciliation"],
    ["Would a proposed Lambda reservation leave enough regional capacity?", "lambda_reservation_headroom"],
    ["Did latency rise for the same mix of routes?", "sentry_latency_mix"],
    ["Through which service does A depend on D?", "pd_dependency_paths"],
    ["How close is the latest recovery point to the incident?", "supabase_recovery_point"],
    ["Did the canary and stable deployments match the approved revisions?", "vercel_canary_stable_references"],
    ["Which DNS records differ from the approved plan?", "cloudflare_dns_plan_diff"],
  ]) assert.equal(matches(query)[0]?.name, expected, query);
});

test("paraphrases and short queries preserve context across similar diagnostics", () => {
  for (const [query, expected] of [
    ["Stripe refunds", "stripe_refund_reconciliation"],
    ["Was the charge refunded?", "stripe_refund_reconciliation"],
    ["Will reserving more Lambda concurrency use our regional headroom?", "lambda_reservation_headroom"],
    ["Lambda provisioned concurrency", "aws_lambda_allocation_followup"],
    ["Did checkout get slower?", "sentry_latency_mix"],
    ["Has checkout response time increased?", "sentry_latency_mix"],
    ["Why are our builds slow?", "vercel_build_stage_regression"],
    ["Why did CloudWatch latency rise?", "aws_cloudwatch_window_latency"],
    ["Which services does checkout depend on?", "pd_dependency_paths"],
    ["Service dependencies", "pd_dependency_paths"],
    ["What is the nearest restore point?", "supabase_recovery_point"],
    ["Did our canary point to the right stable deployment?", "vercel_canary_stable_references"],
    ["Did the error rate increase between canary and stable?", "vercel_canary_comparison"],
    ["Are any DNS records missing?", "cloudflare_dns_plan_diff"],
  ]) assert.equal(matches(query)[0]?.name, expected, query);
});

test("each catalog question's opening sentence finds its own diagnostic", () => {
  for (const entry of diagnostics()) {
    const [opening] = entry.question.split(/[?.]/);
    assert.equal(matches(opening)[0]?.id, entry.id, opening);
  }
  assert.deepEqual(matches("why or through on from and does the"), []);
  assert.deepEqual(matches("refund " + Array.from({ length: 24 }, (_, i) => i).join(" ")), []);
});

test("latency search points to separate investigation setup and still requires an explicit diagnostic", async () => {
  for (const query of ["Why is checkout slow?", "investigate_latency_spike"]) {
    const answers = [query, "investigate_latency_spike"];
    let output = "";
    const ask = async () => {
      assert.ok(answers.length, "The search must stop before asking for scope");
      return answers.shift();
    };
    await assert.rejects(search(ask, line => { output += line; }), SetupHint);
    assert.match(output, /^1\. sentry_latency_mix /);
    assert.match(output, /investigate_latency_spike.*--init.*investigate.*demo or api.*latency/);
    assert.deepEqual(answers, []);
  }
});

test("all diagnostics show collection requirements from the catalog before asking for scope", async () => {
  for (const entry of diagnostics()) {
    const answers = [entry.name, "invalid"];
    let output = "";
    await assert.rejects(search(async () => answers.shift(), text => { output += text; }), SetupHint);
    if (entry.kind) assert.ok(output.includes((entry.modes ?? [entry.kind]).join("/")), entry.name);
    else assert.match(output, /direct|hybrid/i, entry.name);
    assert.match(output, /For API reads at launch, set [A-Z_]+/, entry.name);
    assert.doesNotMatch(output, /undefined|configuration-only/, entry.name);
  }
});
