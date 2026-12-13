import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cases } from "./cases.mjs";
import { collect, packet, serialize } from "./packets.mjs";

const read = name => readFile(new URL(name + ".json", import.meta.url), "utf8");
const sha = text => createHash("sha256").update(text).digest("hex");
const receipt = JSON.parse(await read("receipt"));
const rubric = JSON.parse(await read("rubric"));
const original = await read("validation-B");

test("first-pass packets, answers and manual grading remain paired", async () => {
  assert.equal(receipt.version, "1.0.0-rc.1");
  assert.deepEqual(Object.keys(rubric), cases.map(c => c.name));
  for (const [arm, text] of [["A", serialize(packet())], ["B", original]]) {
    const { questions } = JSON.parse(text);
    const response = await read("validation-" + arm + "-response");
    const answers = JSON.parse(response);
    const { marks, packetSha256, responseSha256, packetBytes } = receipt[arm];
    assert.equal(sha(text), packetSha256);
    assert.equal(Buffer.byteLength(text), packetBytes);
    assert.equal(sha(response), responseSha256);
    assert.deepEqual(Object.keys(answers), Object.keys(marks));
    assert.deepEqual(questions.map(q => q.id), Object.keys(marks));
    assert.deepEqual(questions.map(q => q.question).sort(), cases.map(c => c.question).sort());
    const missed = [];
    let complete = 0;
    for (const { id, question } of questions) {
      const { name } = cases.find(c => c.question === question);
      assert.ok(answers[id].trim());
      assert.match(marks[id], /^[01]{4}$/);
      assert.equal(rubric[name].length, 4);
      if (marks[id] === "1111") complete++;
      rubric[name].forEach((criterion, index) => {
        if (marks[id][index] === "0") missed.push(criterion);
      });
    }
    assert.deepEqual(missed, arm === "A" ? [] : [
      "sky succeeded on preview", "2 distinct post-change order aliases",
    ]);
    assert.equal(complete, arm === "A" ? 9 : 7);
    console.log(arm, { complete, criteria: 36 - missed.length, packetBytes, missed });
  }
  const { questions } = JSON.parse(original);
  assert.equal(questions[1].evidence.successfulPreviewRevisions, undefined);
  assert.equal(questions[4].evidence.groups.find(g => g.code === "Lock").distinctAfterAliases, undefined);
});

test("current stdio evidence against independent ticketing case expectations", async () => {
  const findings = await collect();
  assert.equal(findings.length, 9);
  const [revenue, deployment, latency, impact, cost, payment, logs, builds, refund] = findings;
  for (const f of findings.slice(0, 6)) {
    assert.equal(f.causality, "not_established");
    assert.equal(f.coverage, "partial");
    assert.equal(f.outcome, "observed");
  }
  const row = (f, source) => f.evidence.find(e => e.source === source);
  assert.deepEqual(row(revenue, "stripe/statement").metrics, {
    currency: "USD", beforeMinor: 35750, afterMinor: 31565, deltaMinor: -4185,
  });
  const release = row(deployment, "sentry/deploy_regression_report");
  assert.deepEqual(release.labels, ["reserve"]);
  assert.deepEqual(release.unmatchedLabels, ["coupon"]);
  assert.equal(release.metrics.maxDeltaPoints, 4);
  assert.deepEqual(row(deployment, "aws-cloudwatch/log_error_investigation").metrics,
    { before: 2, after: 4, delta: 2, secondsPerWindow: 180 });
  const histogram = row(latency, "sentry/latency_spike_investigation");
  assert.deepEqual(histogram.labels, ["reserve"]);
  assert.deepEqual(histogram.metrics, {
    baselineP95Ms: 320, recentP95Ms: 80, reweightedP95Ms: 760, deltaMs: 440, p95Method: "histogram",
  });
  assert.equal(latency.overlaps.find(o => o.related === "cloudflare/incident_triage").totalSeconds, 41);
  const point = row(impact, "pagerduty/incident_health_snapshot");
  assert.deepEqual(point.labels, ["boxoffice", "holds", "ledger"]);
  assert.deepEqual(point.metrics, {
    impacted: 3, complete: false, observedAt: 1710000213,
    confirmedSeconds: null, serviceSeconds: null, peakServices: null, simultaneousSeconds: null,
  });
  assert.equal(impact.review, undefined);
  assert.equal(impact.timeline.find(t => t.reason === "current_impacts_only").start, 1710000213);
  for (const [provider, delta] of [["vercel", 375], ["aws", 250]]) {
    const { metrics } = row(cost, provider + "/statement");
    assert.equal(metrics.currency, "USD");
    assert.equal(metrics.deltaMinor, delta);
  }
  assert.equal(row(cost, "supabase/statement").reason, "incomplete_statement");
  assert.equal(row(cost, "supabase/statement").state, "unknown");
  const { failedOnly, recovered, unresolvedOrders } = row(payment, "stripe/payment_failure_triage").metrics;
  assert.deepEqual([failedOnly, recovered, unresolvedOrders], [2, 1, 1]);
  assert.deepEqual(payment.overlaps.map(o => [o.related, o.start, o.end]),
    [["cloudflare/incident_triage", 1710000250, 1710000251]]);
  const group = code => logs.answer.groups.find(g => g.operation === "write" && g.code === code);
  assert.deepEqual([group("Lock").before, group("Lock").after], [1, 3]);
  assert.deepEqual([group("Seat").before, group("Seat").after], [0, 1]);
  assert.deepEqual(builds.answer.persistentProduction, ["fog", "sky"]);
  assert.equal(builds.answer.groups.find(g => g.target === "production" && g.revision === "sun").status, "recovered");
  const { capturedMinor, confirmedMinor, pendingMinor, currency, rows } = refund.answer;
  assert.deepEqual([currency, capturedMinor, confirmedMinor, pendingMinor], ["usd", 4960, 1890, 509]);
  assert.deepEqual(rows.filter(r => r.state !== "confirmed").map(r => [r.id, r.amountMinor, r.state]),
    [["K", 915, "failed"], ["L", 509, "pending"]]);
  assert.equal(capturedMinor - confirmedMinor, 3070);

  // These fields were unavailable to the first reader. Keep the historical misses above.
  assert.equal(group("Lock").distinctAfterAliases, 2);
  assert.deepEqual(builds.answer.successfulPreviewRevisions, ["sky"]);
});
