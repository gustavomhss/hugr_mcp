import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { collectBatch, collectDecisions, replayBatch } from "../session.mjs";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectors } from "./vercel.mjs";

const cache = "vercel/artifact_storage_audit", builds = "vercel/build_cache_health", edge = "vercel/edge_config_investigation";
const now = 1700000000000;
const teamId = "team_private", projectId = "prj_private", project = "shop", edgeConfigId = "ecfg_private";
const env = { VERCEL_TOKEN: "synthetic_private" };
const selection = (id, options) => ({ version: 1, sources: [{ id, options }] });
const collect = (id, options, respond) => collectDecisions(selection(id, options), { env, clock: () => now,
  fetchImpl(url, init) {
    checkRequest(id, url, init);
    return respond(url, init);
  },
});
const invalid = { code: "invalid_observation" };

async function publish(registry, expectedKind) {
  const [tool] = registry.values();
  const invoke = args => tool.invoke(args, new AbortController().signal);
  assert.equal((await invoke({ teamId })).isError, true);
  const { structuredContent } = await invoke({});
  const text = JSON.stringify(structuredContent);
  assert.ok(Buffer.byteLength(text) <= 20000);
  assert.doesNotMatch(text, /private|[ab]{40}|[cd]{64}/);
  assert.equal(structuredContent.findings.kind, expectedKind);
  return structuredContent.findings.answer;
}

function cached(release, hashes, complete = true) {
  return { project, teamId, release, complete, rows: hashes.map((hash, i) => ({ key: "file" + i, hash, label: "static" })) };
}
const pair = { source: "remote_cache", teamId, project,
  baseline: cached("v1", ["private1", "private2"]), revised: cached("v2", ["private3", "private2", "private4"]) };
const head = (length, extra = {}) => new Response(null, {
  headers: { "content-length": String(length), "content-type": "application/octet-stream", ...extra },
});
test("remote cache HEAD reports logical byte deltas, reuses unchanged objects and keeps missing coverage unknown", async () => {
  const seen = [];
  const getSize = (url, init) => {
    assert.equal(init.method, "HEAD");
    assert.equal(init.headers["accept-encoding"], "identity");
    const hash = url.pathname.split("/").at(-1);
    assert.equal(url.href, "https://api.vercel.com/v8/artifacts/" + hash + "?teamId=" + teamId);
    seen.push(hash);
    return head({ private1: 5000000, private2: 12, private3: 4999990, private4: 60 }[hash]);
  };
  const answer = await publish(await collect(cache, pair, getSize), "hybrid");
  assert.deepEqual(seen, ["private1", "private2", "private3", "private4"]);
  assert.deepEqual(answer.byLabel, [{ label: "static", knownDelta: 50, knownGrowth: 60, knownShrinkage: 10 }]);
  assert.equal(answer.netBytes, 50);
  const partial = await publish(await collect(cache, { ...pair, baseline: { ...pair.baseline, complete: false } }, getSize), "hybrid");
  assert.equal(partial.rows[2].state, "unknown_origin");
  assert.equal(partial.netBytes, null);
  assert.equal(partial.sizeScenarios, null);
});

test("remote cache cannot silently substitute missing, truncated, encoded, paged or malformed lengths", async () => {
  for (const bad of [new Response(null), head(""), head(-1), head("1e2"), head("1, 2"), head(10000000000001),
    head(100, { "content-type": "text/html" }), head(100, { "content-encoding": "gzip" }), head(4, { "content-range": "bytes 1-4/10" }),
    head(4, { link: "more" }), head(1, { "transfer-encoding": "chunked" })]) {
    await assert.rejects(collect(cache, pair, () => bad), invalid);
  }
  for (const [status, code] of [[206, "invalid_response"], [404, "not_found"], [403, "access_denied"], [429, "rate_limited"]]) {
    await assert.rejects(collect(cache, pair, () => new Response(null, { status })), { code });
  }
  for (const baseline of [cached("v1", ["a", "a"]), cached("v1", ["../bad"]), { ...pair.baseline, teamId: "team_other" },
    { ...pair.baseline, project: "wrong" }, cached("v1", Array.from({ length: 17 }, (_, i) => "file" + i))]) {
    await assert.rejects(collect(cache, { ...pair, baseline }, assert.fail), { code: "invalid_config" });
  }
});

const buildIds = { source: "deployments", teamId, project, projectId, deploymentId: "dpl_private0",
  compareIds: Array.from({ length: 6 }, (_, i) => "dpl_private" + (i + 1)) };
function deployment(id) {
  const i = Number(id.slice("dpl_private".length));
  const startTime = now - 100000 * (i + 1), timeToReady = (i ? 10 + i : 24) * 1000 + 975;
  const timeToContainerExit = timeToReady + 2000, endTime = startTime + timeToContainerExit;
  return { ownerId: teamId, projectId, id, readyState: "READY", target: "production", buildSkipped: false,
    createdAt: startTime - 1000, buildingAt: startTime, ready: startTime + timeToReady, buildContainerFinishedAt: endTime,
    duration: { startTime, endTime, timeToReady, timeToContainerExit, timeForBilling: 60000 },
    projectSettings: { framework: "nextjs", buildCommand: "private " + (i === 5 ? "other" : "build"),
      installCommand: null, nodeVersion: "22.x" },
    resourceConfig: { buildMachine: "standard" }, ...(i === 6 && { nodeVersion: "24.x" }),
    gitSource: { sha: (i ? "a" : "b").repeat(40) } };
}
test("deployment timings compare two native overlapping durations within matching build settings", async () => {
  const seen = [];
  const answer = await publish(await collect(builds, buildIds, (url, init) => {
    const key = url.pathname.split("/").at(-1);
    assert.equal(url.href, "https://api.vercel.com/v13/deployments/" + key + "?teamId=" + teamId + "&withGitRepoInfo=true");
    assert.equal(init.method, "GET");
    seen.push(key);
    return Response.json(deployment(key));
  }), "direct");
  assert.deepEqual(seen, [buildIds.deploymentId, ...buildIds.compareIds]);
  assert.equal(answer.cache, "unknown");
  assert.equal(answer.excluded, 2);
  assert.deepEqual(answer.rows, [
    { stage: "building_to_exit", samples: 4, seconds: 26, medianSeconds: 14.5, deltaSeconds: 11.5 },
    { stage: "building_to_ready", samples: 4, seconds: 24, medianSeconds: 12.5, deltaSeconds: 11.5 },
  ]);
  assert.equal(answer.sensitivity[0].leaveOneOut.alwaysSlower, true);
});

test("deployment timings reject cross-scope, ambiguous and incomplete responses without guessing cache state", async () => {
  const current = deployment(buildIds.deploymentId);
  for (const overrides of [{ ownerId: "team_other" }, { projectId: "prj_other" }, { id: "dpl_else" }, { gitSource: {} },
    { target: undefined }, { customEnvironment: { id: "env" } }, { deletedAt: now }, { buildSkipped: true },
    { prebuilt: true }, { createdAt: now }, { readyState: "BUILDING" }, { resourceConfig: {} }, { pagination: {} }, { ready: now + 1000 },
    { duration: { ...current.duration, timeToReady: -1 } }, { duration: { ...current.duration, endTime: now } },
    { projectSettings: { ...current.projectSettings, buildCommand: null } }]) {
    await assert.rejects(collect(builds, buildIds, () => Response.json({ ...current, ...overrides })), invalid);
  }
  const compareIds = [current.id];
  await assert.rejects(collect(builds, { ...buildIds, compareIds }, assert.fail), { code: "invalid_config" });
  await assert.rejects(collect(builds, buildIds, () => Response.json(current, { headers: { link: "more" } })), invalid);
  const answer = await publish(await collect(builds, { ...buildIds, compareIds: buildIds.compareIds.slice(0, 2) },
    url => Response.json(deployment(url.pathname.split("/").at(-1)))), "direct");
  assert.equal(answer.rows[0].deltaSeconds, null);
});

const versions = [
  { release: "old", complete: true, digest: "privateA", updatedAt: now - 20000, rows: [{ key: "banner", fingerprint: "c".repeat(64) }] },
  { release: "new", complete: true, digest: "privateB", updatedAt: now - 5000, rows: [{ key: "banner", fingerprint: "d".repeat(64) }] },
  { release: "other", complete: true, digest: "privateC", updatedAt: now - 1000, rows: [] },
];
const config = { source: "global_config", teamId, project, edgeConfigId,
  inventory: { teamId, project, edgeConfigId, convention: "ci", manifests: versions } };
function meta({ updatedAt, digest, rows }) {
  return { id: edgeConfigId, ownerId: teamId, digest, createdAt: now - 100000, updatedAt, itemCount: rows.length,
    slug: "private", sizeInBytes: 200 };
}
test("Global Config metadata selects the matching sanitized release, without requesting items", async () => {
  const options = { ...config, baselineRelease: "old", plan: { project, before: "old", after: "new",
    convention: "ci", changes: [{ key: "banner", operation: "changed" }] } };
  const seen = [];
  const answer = await publish(await collect(edge, options, (url, init) => {
    seen.push([init.method, url.href]);
    return Response.json(meta(versions[1]));
  }), "hybrid");
  assert.deepEqual(seen, [["GET", "https://api.vercel.com/v1/global-config/" + edgeConfigId + "?teamId=" + teamId]]);
  assert.equal(answer.after, "new");
  assert.deepEqual(answer.rows, [{ key: "banner", state: "changed" }]);
  assert.deepEqual(answer.assessment, [{ key: "banner", expected: "changed", result: "planned" }]);
  for (const overrides of [{ ownerId: "team_else" }, { id: "ecfg_else" }, { itemCount: 0 }, { digest: "privateA" },
    { createdAt: now }, { updatedAt: now + 1000 }, { pagination: { next: 0 } }, { updatedAt: versions[0].updatedAt }]) {
    await assert.rejects(collect(edge, options, () => Response.json({ ...meta(versions[1]), ...overrides })), invalid);
  }
  await assert.rejects(collect(edge, options, () => Response.json(meta(versions[2]))), invalid);
  for (const changes of [{ teamId: "team_else" }, { project: "other" }, { edgeConfigId: "ecfg_else" },
    { manifests: [{ ...versions[0], complete: false }, versions[1]] },
    { manifests: [...versions, { ...versions[0], release: "duplicate" }] }]) {
    assert.equal(collectors[edge].config.safeParse({ ...options, inventory: { ...options.inventory, ...changes } }).success, false);
  }
});

test("Global Config encrypted checkpoints advance only on a distinct, verified release and replay offline", async t => {
  const directory = await mkdtemp(join(tmpdir(), "vercel-build-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const options = { ...config, track: { environment: "production", series: "shop" } };
  const settings = { ...selection(edge, options), history: { directory, snapshotTtlSeconds: 60 } };
  const key = { HUGR_MCP_HISTORY_KEY: randomBytes(32).toString("hex") };
  const capture = (when, i, overrides = {}) => collectBatch(settings, { env: { ...key, ...env }, clock: () => when,
    fetchImpl: () => Response.json({ ...meta(versions[i]), ...overrides }) });
  assert.deepEqual((await capture(now - 10000, 0)).seeded, [edge]);
  await assert.rejects(capture(now - 9000, 0), invalid);
  await assert.rejects(capture(now - 8000, 1), invalid);
  await assert.rejects(capture(now - 4000, 1, { itemCount: 2 }), invalid);
  const answer = await publish((await capture(now, 1)).registry, "hybrid");
  assert.equal(answer.before, "old");
  assert.equal(answer.after, "new");
  const replay = await replayBatch(settings, { clock: () => now, env: key, fetchImpl: assert.fail });
  assert.deepEqual(await publish(replay.registry, "hybrid"), answer);
  const other = { ...options, edgeConfigId: "ecfg_other", inventory: { ...options.inventory, edgeConfigId: "ecfg_other" } };
  assert.notDeepEqual(collectors[edge].historyKey(options), collectors[edge].historyKey(other));
});

test("full cache pairs stay within 32 metadata requests and the observation byte cap", async () => {
  const manifest = release => ({ teamId, project, release, complete: true,
    rows: Array.from({ length: 16 }, (_, i) => {
      const key = (release + i).padEnd(32, "_");
      return { key, label: key, hash: "private" + key };
    }) });
  let reads = 0;
  const answer = await publish(await collect(cache, { ...pair, baseline: manifest("v1"), revised: manifest("v2") },
    () => { reads++; return head(10 ** 13); }), "hybrid");
  assert.equal(reads, 32);
  assert.equal(answer.rows.length, 32);
  assert.equal(answer.netBytes, 0);
  assert.equal(answer.knownGrowth, 16 * 10 ** 13);
});
