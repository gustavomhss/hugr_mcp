import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectBatch, replayBatch } from "../session.mjs";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectors } from "./cloudflare.mjs";

const start = 1735689600, now = start + 86400;
const iso = t => new Date(t * 1000).toISOString();
const accountId = "a".repeat(32), queueId = "b".repeat(32);
const testId = "f174e90a-fafe-4643-bbbc-4a0ed4fc8415";
const window = { start, end: start + 3600 };
const routing = { id: "cloudflare/bgp_anomaly_investigation", options: {
  account: "shop", service: "checkout", window,
  inventory: { account: "shop", accountId, service: "checkout", complete: true,
    assignments: [{ prefix: "region", active: { start, end: start + 300 } }] },
  api: { source: "notification_history", accountId,
    singlePrefixPolicies: [{ policyId: testId, prefix: "region" }] },
} };
const monitor = { id: "cloudflare/incident_triage", options: {
  monitor: "shop", window, api: { source: "dex_http", accountId, testId, interval: "minute" },
} };
const queue = { id: "cloudflare/platform_incident_triage", options: {
  queue: "orders", window: "checkpoint", target: 90, api: { source: "queue_metrics", accountId, queueId },
} };
const radar = { id: "cloudflare/weekly_threat_landscape", options: {
  series: "globalHttp", category: "mobile", api: "radar_http_device_type",
  previous: { window: { start, end: start + 3601 } },
  current: { window: { start: start + 7200, end: start + 10801 } },
} };
const envelope = (result, result_info) => ({ success: true, errors: [], messages: [], result, result_info });
const config = (source, history) => ({ version: 1, sources: [source], history });
async function collect(source, respond, at = now, history, key) {
  return collectBatch(config(source, history), {
    env: { CLOUDFLARE_API_TOKEN: "synthetic", HUGR_MCP_HISTORY_KEY: key }, clock: () => at * 1000,
    async fetchImpl(url, init) {
      assert.equal(url.origin, "https://api.cloudflare.com");
      checkRequest(source.id, url, init);
      const response = respond(url);
      return response instanceof Response ? response : Response.json(response);
    },
  });
}
async function inspect(batch, source, kind) {
  const tool = batch.registry.get(collectors[source.id].name);
  const invoke = args => tool.invoke(args, new AbortController().signal);
  assert.equal((await invoke({ accountId })).isError, true);
  const result = await invoke({});
  assert.equal(result.isError, undefined);
  assert.ok(Buffer.byteLength(JSON.stringify(result.structuredContent)) <= 20000);
  for (const raw of [accountId, queueId, testId, "hidden-text", "synthetic"]) {
    assert(!JSON.stringify(result).includes(raw));
  }
  const { findings } = result.structuredContent;
  assert.equal(findings.kind, kind);
  return findings.answer;
}
const dispatch = i => ({ id: String(i + 1).padStart(32, "0"), policy_id: testId.replaceAll("-", ""),
  alert_type: "bgp_hijack_notification", sent: iso(start + i * 60), alert_body: "hidden-text" });
const page = (rows, page = 1, total_count = rows.length) =>
  envelope(rows, { count: rows.length, page, total_count, per_page: 5, total_pages: Math.ceil(total_count / 5) });
test("Routing dispatches verify page continuity, apply exact policy links and never infer duration", async () => {
  const seen = [];
  const batch = await collect(routing, url => {
    assert.equal(url.pathname, "/client/v4/accounts/" + accountId + "/alerting/v3/history");
    const n = Number(url.searchParams.get("page"));
    assert.deepEqual(Object.fromEntries(url.searchParams),
      { since: iso(start - 1), before: iso(window.end), per_page: "50", page: String(n) });
    seen.push(n);
    if (n === 1) return page([dispatch(0), { ...dispatch(1), sent: iso(start - 0.5) },
      { ...dispatch(2), policy_id: queueId }, dispatch(3), dispatch(4)], 1, 6);
    return page([dispatch(5)], 2, 6);
  });
  const answer = await inspect(batch, routing, "hybrid");
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(answer.timeline.map(r => [r.prefix, r.at, r.classification]), [
    ["region", start, "coincides"], ["region", start + 180, "coincides"],
    ["region", start + 240, "coincides"], ["region", start + 300, "not_assigned"],
  ]);
  assert.equal(answer.durationCoverage.confirmedSeconds, 0);
  assert.equal(answer.noticesComplete, false);
  const empty = await inspect(await collect(routing, () => page([])), routing, "hybrid");
  assert.deepEqual(empty.timeline, []);
  assert.equal(empty.noticesComplete, false);
});
test("Routing rejects mixed account records, changed policies, incomplete pages, invalid periods and duplicate IDs", async () => {
  for (const body of [page([dispatch(0)], 1, 2), page([dispatch(0), dispatch(0)]),
    ...[{ account_id: queueId }, { sent: iso(window.end) }, { alert_type: "billing_usage_alert" }]
      .map(change => page([{ ...dispatch(0), ...change }]))]) {
    await assert.rejects(collect(routing, () => body), /invalid_observation/);
  }
  const wrong = structuredClone(routing);
  wrong.options.inventory.accountId = queueId;
  await assert.rejects(collect(wrong, assert.fail), /invalid_config/);
  await assert.rejects(collect(routing, assert.fail, now + 30 * 86400), /invalid_observation/);
  await assert.rejects(collect(routing, url => {
    const n = Number(url.searchParams.get("page"));
    return page(Array.from({ length: 5 }, (_, i) => dispatch((n - 1) * 5 + i)), n, 45);
  }), /read_limit/);
});

const monitorResponse = () => {
  const slots = [0, 0, 100, 50, 0].map((value, i) => ({
    timestamp: iso(start + i * 60).replace("T", " ").replace(".000Z", "+00"), value,
  }));
  return envelope({ kind: "http", host: "hidden-text", httpStats: {
    availabilityPct: { slots }, httpStatusCode: slots.map(({ timestamp }, i) =>
      ({ timestamp, status200: i === 2 ? 1 : 0, status300: 0, status400: 0, status500: i === 2 || i === 4 ? 0 : 1 })),
  } });
};
test("DEX joins minute timestamps, coalesces interruptions and leaves mixed, unsampled and omitted buckets unknown", async () => {
  const batch = await collect(monitor, url => {
    assert.equal(url.pathname, "/client/v4/accounts/" + accountId + "/dex/http-tests/" + testId);
    assert.deepEqual(Object.fromEntries(url.searchParams), { interval: "minute",
      from: String(start * 1000), to: String(window.end * 1000) });
    const body = monitorResponse();
    body.result.httpStats.httpStatusCode.reverse();
    return body;
  });
  const answer = await inspect(batch, monitor, "direct");
  assert.equal(answer.interruptedMinutes, 2);
  assert.equal(answer.coveredMinutes, 3);
  assert.deepEqual(answer.observedInterruptions, [{ start, end: start + 120 }]);
  assert.deepEqual(answer.gaps, [{ start: start + 180, end: window.end }]);
  const empty = await inspect(await collect(monitor, () => envelope({ kind: "http",
    httpStats: { availabilityPct: { slots: [] }, httpStatusCode: [] } })), monitor, "direct");
  assert.equal(empty.percentOfCoverage, null);
  assert.deepEqual(empty.gaps, [window]);
});
test("DEX rejects out-of-scope, repeated, fractional or unaligned slots, mismatched IDs and unexpected pagination", async () => {
  for (const change of [b => { b.result.id = accountId; }, b => { b.result_info = {}; },
    b => { b.result.httpStats.availabilityPct.slots[0].value = 101; },
    b => { b.result.httpStats.httpStatusCode[0].status500 = 1.5; },
    ...[window.end, start + 1, start + 60].map(t =>
      b => { b.result.httpStats.availabilityPct.slots[0].timestamp = iso(t); })]) {
    const body = monitorResponse();
    change(body);
    await assert.rejects(collect(monitor, () => body), /invalid_observation/);
  }
  await assert.rejects(collect(monitor, () => new Response("", { status: 429 })), /rate_limited/);
  await assert.rejects(collect(monitor, () => new Response("", { status: 403 })), /access_denied/);
});

test("Queue balances compare scoped, fresh checkpoints only. A rejected sample cannot move the baseline", async t => {
  const directory = await mkdtemp(join(tmpdir(), "cf-queue-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const history = { directory, maxAgeSeconds: 90, snapshotTtlSeconds: 90 };
  const key = randomBytes(32).toString("hex");
  const capture = (time, count, opts = queue, change = {}) => collect(opts, url => {
    const { accountId, queueId } = opts.options.api;
    assert.equal(url.pathname, "/client/v4/accounts/" + accountId + "/queues/" + queueId + "/metrics");
    return envelope({ backlog_count: count, backlog_bytes: 0, oldest_message_timestamp_ms: 0, ...change });
  }, now + time, history, key);
  await assert.rejects(collect(queue, assert.fail), /history_required/);
  assert.deepEqual((await capture(0, 10)).seeded, [queue.id]);
  for (const field of ["accountId", "queueId"]) {
    const other = structuredClone(queue);
    other.options.api[field] = "c".repeat(32);
    assert.deepEqual((await capture(10, 1, other)).seeded, [queue.id]);
  }
  await assert.rejects(capture(20, 1, queue, { queue_id: accountId }), /invalid_observation/);
  await assert.rejects(capture(30, -1), /invalid_observation/);
  const answer = await inspect(await capture(60, 4), queue, "direct");
  assert.deepEqual(answer.ledger, { queue: "orders", window: { start: now, end: now + 60 },
    opening: 10, closing: 4, arrivals: null, completions: null, discarded: null });
  assert.equal(answer.growth, -6);
  assert.equal(answer.assessment, "unknown");
  assert.equal(answer.signals, null);
  assert.equal(answer.reconciliation, undefined);
  const replay = await replayBatch(config(queue, history), { env: { HUGR_MCP_HISTORY_KEY: key },
    clock: () => (now + 61) * 1000, fetchImpl: assert.fail });
  assert.deepEqual(await inspect(replay, queue, "direct"), answer);
  assert.deepEqual((await capture(151, 42)).seeded, [queue.id]);
});

function radarResponse(url) {
  assert.equal(url.pathname, "/client/v4/radar/http/summary/DEVICE_TYPE");
  const { dateStart, dateEnd } = Object.fromEntries(url.searchParams);
  const prev = dateStart === iso(start);
  assert.equal(dateStart, iso(prev ? start : start + 7200));
  assert.equal(dateEnd, iso(prev ? start + 3600 : start + 10800));
  return envelope({ meta: { dateRange: [{ startTime: dateStart, endTime: dateEnd }],
    normalization: "PERCENTAGE", units: [{ name: "*", value: "requests" }], lastUpdated: iso(now - 30),
    confidenceInfo: { level: 5, annotations: [] } }, summary_0: { mobile: prev ? "25" : "50",
    desktop: prev ? "70" : "45", other: "5" } });
}
test("Radar device shares do not imply counts. Independent counts must match before volume attribution", async () => {
  const answer = await inspect(await collect(radar, radarResponse), radar, "direct");
  assert.equal(answer.changePoints, 25);
  assert.equal(answer.changeOccurrences, null);
  assert.equal(answer.volumeBridge, null);
  const pair = structuredClone(radar);
  pair.options.previous.counts = { category: 25, total: 100 };
  pair.options.current.counts = { category: 15, total: 30 };
  const compared = await inspect(await collect(pair, radarResponse), pair, "hybrid");
  assert.equal(compared.changeOccurrences, -10);
  assert.equal(compared.volumeBridge.exactShare, "rose");
  pair.options.current.counts.total++;
  const inconsistent = await inspect(await collect(pair, radarResponse), pair, "hybrid");
  assert.equal(inconsistent.currentCounts, "inconsistent");
  assert.equal(inconsistent.changeOccurrences, null);
});
test("Radar rejects shifted boundaries, stale updates, annotations, low confidence, missing shares and malformed units", async () => {
  for (const change of [r => { r.meta.dateRange[0].startTime = iso(start - 1); },
    r => { r.meta.lastUpdated = iso(start); }, r => { r.meta.confidenceInfo.annotations = [{}]; },
    r => { r.meta.confidenceInfo.level = 1; }, r => { r.meta.normalization = "RATIO"; },
    r => { r.meta.units[0].value = "bytes"; }, r => { delete r.summary_0.mobile; },
    r => { r.summary_0.other = "4"; }, r => { r.summary_0.desktop = "70x"; }]) {
    await assert.rejects(collect(radar, url => {
      const body = radarResponse(url);
      change(body.result);
      return body;
    }), /invalid_observation/);
  }
  const misaligned = structuredClone(radar);
  misaligned.options.previous.window.end--;
  await assert.rejects(collect(misaligned, assert.fail), /invalid_observation/);
});
