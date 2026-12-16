import assert from "node:assert/strict";
import test from "node:test";
import * as builds from "@hugr/vercel/decision/broken_env_recovery_check";
import * as canary from "@hugr/vercel/decision/canary_health_snapshot";
import * as deployments from "@hugr/vercel/decision/deployment_failure_triage";
import * as logs from "@hugr/vercel/decision/log_drain_health_check";
import { collectors as stripe } from "./stripe.mjs";
import { collectors as supabase } from "./supabase.mjs";

function evaluate(tool, query, data) {
  const result = tool.analyze(tool.input.parse(query), tool.source.parse(data));
  return tool.answer.parse(result);
}
async function collect(tool, data) {
  return tool.answer.parse(await tool.collect(tool.config.parse(data), { now: 1000 }));
}

test("restoring baseline presence would fix one key but reintroduce a forbidden key", () => {
  const project = "shop", target = "prod", coverage = "complete";
  const deployments = [{ id: "a", target, buildAt: 10 }, { id: "b", target, buildAt: 20 }];
  const policy = { from: 1, through: 30, target, coverage, rules: [
    { key: "required", required: true }, { key: "forbidden", required: false }, { key: "absent", required: true },
  ] };
  const manifests = deployments.map(({ id, buildAt }) => ({
    deployment: id, target, coverage, at: buildAt, keys: id === "a" ? ["required", "forbidden"] : [],
  }));
  const read = () => evaluate(builds, { project, baseline: "a", revised: "b" },
    { project, deployments, policy, manifests, later: { target, at: 30, coverage, keys: ["absent", "required"], build: true } });
  assert.deepEqual(read().baselineReplay, { result: "deviations_remain", wouldClear: ["required"],
    wouldReintroduce: ["forbidden"], wouldPersist: ["absent"], unresolved: [] });
  manifests[0].coverage = "partial";
  manifests[0].keys = ["required"];
  assert.deepEqual(read().baselineReplay, { result: "inconclusive", wouldClear: ["required"],
    wouldReintroduce: [], wouldPersist: [], unresolved: ["absent", "forbidden"] });
  manifests[0].keys.push("absent");
  manifests[0].coverage = "complete";
  assert.equal(read().baselineReplay.result, "all_rules_match");
  policy.coverage = "partial";
  assert.equal(read().baselineReplay.result, "inconclusive");
});

test("the highest rate gap need not contribute the most errors at canary load", () => {
  const project = "shop", stage = "a";
  const releases = ["stable", "canary"].map(role => ({ project, stage, role, deployment: role, start: 0, end: 3 }));
  const traffic = [[10, 5, 100, 10], [100, 19, 10, 1], [50, 0, 50, 5]].flatMap(([n, e, m, f], start) => [
    { start, end: start + 1, project, deployment: "canary", requests: n, errors: e },
    { start, end: start + 1, project, deployment: "stable", requests: m, errors: f },
  ]);
  const read = (minimumRequests = 60, trafficComplete = true) => evaluate(canary,
    { project, stage, minimumRequests }, { releasesComplete: true, checksComplete: false, checks: [], releases,
      traffic, trafficComplete }).canaryLoad;
  // +4, +9, -5 at the canary's actual window volumes. Excluding +9 changes the sign.
  assert.deepEqual(read(), { expectedErrorsAtStableRates: 16, excessErrors: 8, higherWindows: 2, lowerWindows: 1,
    largestExcess: { start: 1, end: 2, excessErrors: 9, remainingExcessErrors: -1, remainingComparison: "canary_lower" } });
  assert.equal(read(61).largestExcess.remainingComparison, "inconclusive");
  assert.equal(read(161), undefined);
  assert.equal(read(60, false), undefined);
  traffic[1].requests = traffic[1].errors = 0;
  assert.equal(read(), undefined);
});

test("episode clocks ignore cancellations and previews, count relapses and reject ambiguous chronology", () => {
  const query = { project: "shop", start: 0, end: 70 };
  const attempts = ["failed", "failed", "succeeded", "failed", "cancelled", "pending"].map((outcome, i) =>
    ({ outcome, at: (i + 1) * 10, id: "a" + i, target: "production", revision: "R" }));
  attempts.push({ ...attempts[2], id: "preview", target: "preview", at: 55 });
  const read = (coverage = "complete") => evaluate(deployments, query,
    { project: "shop", from: 0, through: 70, coverage, attempts }).groups[0].episodes;
  assert.deepEqual(read(), { recoveries: 1, relapses: 1, longestRecoverySeconds: 20, openSince: 40, openSeconds: 30 });
  assert.equal(read("partial"), null);
  attempts.push({ ...attempts[0], id: "tied", at: 30 });
  assert.equal(read(), null);
});

test("overdue backlog respects concurrent deadlines, late arrivals, duplicate receipts and open censoring", () => {
  const scope = { project: "shop", drain: "drain" };
  const query = { ...scope, start: 0, end: 29, graceSeconds: 5 };
  const emissions = [0, 5, 10, 25, 29].map(at => ({ at, event: "e" + at }));
  const receipts = [{ id: "a", event: "e0", at: 15 }, { id: "b", event: "e0", at: 17 },
    { id: "c", event: "e5", at: 20 }];
  const read = (destinationCoverage = "complete") => evaluate(logs, query, { ...scope, emissions, receipts,
    from: 0, through: 30, originCoverage: "complete", destinationCoverage, probe: "positive" }).backlog;
  assert.deepEqual(read(), { peakOverdue: 2, firstPeakAt: 10, openAtCutoff: 2, oldestOpenEvent: "e10",
    oldestOverdueSeconds: 15, overdueEventSeconds: 35, waiting: 1 });
  assert.equal(read("partial"), null);
  receipts.push({ id: "a", event: "e10", at: 16 });
  assert.equal(read(), null);
});

test("Issuing ranks disjoint blockers and only counts chains one exact authorization away", async () => {
  const tool = stripe["stripe/transaction_dispute_evidence_chain"];
  const disputes = ["A", "B", "B", "C", "C", "D", "E"].map((transaction, i) => ({ transaction, dispute: "d" + i }));
  const transactions = ["A", "B", "C", "D", "E"].map(requested => ({
    requested, returned: requested === "D" ? "other" : requested,
    authorization: requested === "E" ? null : requested === "C" ? "Y" : "X",
  }));
  const read = async () => (await collect(tool, { live: false, disputes, transactions, authorizations: [] })).lookupImpact;
  const result = await read();
  assert.deepEqual(result, { blockedDisputes: 7, needTransactionEvidence: 2, missingAuthorizationLink: 1,
    oneAuthorizationAway: 5, minimumAuthorizationLookupsForMajority: 2, omitted: 0, priorities: [
      { kind: "authorization", reference: "X", disputes: 3, transactions: 2, nextCheck: "collect_lookup" },
      { kind: "authorization", reference: "Y", disputes: 2, transactions: 1, nextCheck: "collect_lookup" },
      { kind: "transaction", reference: "D", disputes: 1, transactions: 1, nextCheck: "check_identity" },
      { kind: "transaction", reference: "E", disputes: 1, transactions: 1, nextCheck: "inspect_transaction_link" },
    ] });
  disputes.reverse();
  assert.deepEqual(await read(), result);
  transactions[2].returned = null;
  assert.equal((await read()).minimumAuthorizationLookupsForMajority, null);
});

test("a falling delay share masks a rising miss rate with a different cohort size", async () => {
  const tool = stripe["stripe/webhook_delivery_lag_vs_edge"], destination = "shop";
  const attempts = [[0, 10, true], [0, 11, true], [100, 10, true], [100, 5, false], [100, 101, true]]
    .map(([started, lag, success], i) => ({ destination, delivery: "d" + i, started, at: started + lag, success }));
  const read = async complete => (await collect(tool, { live: false, destination, duration: 100, followUp: 100,
    delayThreshold: 10, completeThrough: 300, complete, baselineStart: 0, attempts })).deadlineTrend;
  assert.deepEqual(await read(true), { result: "higher_miss_rate", excessMissesAtRecentVolume: 0.5, delayShareMasksIncrease: true,
    baseline: { onTime: 1, missed: 1, missedShare: 0.5, noAttemptByDeadline: 1, attemptedWithoutSuccessByDeadline: 0 },
    recent: { onTime: 1, missed: 2, missedShare: 2 / 3, noAttemptByDeadline: 1, attemptedWithoutSuccessByDeadline: 1 } });
  assert.deepEqual(await read(false), { result: "partial", excessMissesAtRecentVolume: null, delayShareMasksIncrease: null,
    baseline: null, recent: null });
  attempts[2].success = false;
  assert.equal((await read(true)).delayShareMasksIncrease, null);
  attempts.splice(2);
  assert.equal((await read(true)).result, "empty_cohort");
});

test("storage separates cross-partition offsets, hidden offsets and zero-byte membership changes", async () => {
  const tool = supabase["supabase/storage_compliance_snapshot"];
  const ref = "a".repeat(20), bucket = "shop", meta = { ref, bucket, at: 1, ordering: "v1", unit: "bytes", coverage: "complete" };
  const objects = entries => ({ ...meta, objects: entries.map(([index, bytes]) => ({ index, bytes })) });
  const expected = objects([[0, 100], [1, 10], [2, 0], [10, 40], [20, 40]]);
  const observed = objects([[0, 50], [1, 40], [3, 0], [10, 30], [20, 70]]);
  const read = () => collect(tool, { ref, bucket, expected, observed, boundaries: [0, 10, 20, 30] });
  const result = await read();
  assert.deepEqual(result.partitionReview, { result: "offsetting_partitions", netBytes: 0,
    offsetAcrossPartitionsBytes: 30, largestShortageStart: 0, remainingShortageBytes: 10 });
  assert.deepEqual(result.indexDrift, { missing: 1, added: 1, firstMissing: 2, firstAdded: 3,
    offsetWithinPartitionsBytes: 30, largestOffsetStart: 0, largestOffsetBytes: 30 });
  assert.equal(result.byIndex.shortageBytes, 60);
  observed.coverage = "partial";
  assert.equal((await read()).partitionReview.result, "inconclusive");
  assert.equal((await read()).indexDrift, undefined);
  assert.equal(tool.answer.safeParse({ ...result, indexDrift: { ...result.indexDrift, missing: 4097 } }).success, false);
});
