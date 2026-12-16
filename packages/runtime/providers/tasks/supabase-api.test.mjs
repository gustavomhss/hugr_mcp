import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectBatch, preflight, replayBatch } from "../session.mjs";
import { edgeFunction } from "../supabase.examples.mjs";
import { tasks } from "./supabase.examples.mjs";
import { supabaseQueries } from "./supabase-queries.mjs";

const edge = "supabase/edge_deploy_readiness", storage = "supabase/storage_compliance_snapshot";
const login = "supabase/session_compromise_assessment";
const { now, options: { ref, first, second } } = tasks[edge];
const accountId = "00000000-0000-4000-8000-000000000001";
const hash = "11e594f481958c10e3015d0bf0447a22f068a8a647f475df15ce2c7ab4b8f3f1";
const owner = hash.slice(0, 32), identity = "b".repeat(32), bucketId = "actual-bucket";
const fn = "worker", slug = "deployed-worker", functionId = "private-function";
const env = { SUPABASE_ACCESS_TOKEN: "synthetic", HUGR_MCP_HISTORY_KEY: "f".repeat(64) };
const signal = new AbortController().signal;
const edgeOptions = { ref, source: "deployed_ezbr", fn, slug, functionId, first,
  second: { ...second, version: 8, artifactSha256: null } };
const edgeResponse = { ...edgeFunction(functionId, slug), ezbr_sha256: second.artifactSha256 };
const storageOptions = { ref, source: "storage_metadata", bucketId, bucket: "docs",
  boundaries: [0, 100, 2 ** 52], expected: {
    ref, bucketId, bucket: "docs", unit: "bytes", ordering: "object_id_sha256_52",
    validFrom: now - 1, validUntil: now + 30, coverage: "complete",
    objects: [{ index: 1, bytes: 120 }, { index: 100, bytes: 80 }],
  } };
const objects = [{ key: "0000000000064".padEnd(64, "f"), size: "100" },
  { key: "0000000000001".padEnd(64, "a"), size: "100" }];
const storageResponse = [{ observation: { at: now, bucket: bucketId, objects } }];
const loginOptions = { ref, source: "login_metadata", accountId, lastSeconds: 60, logins: {
  ref, owner, start: now - 60, end: now, coverage: "complete", events: [
    { owner, identity, at: now - 15 }, { owner: null, identity, at: now - 10 },
    { owner, identity, at: now - 5 },
  ] } };
const identities = [{ key: identity.repeat(2), lastUs: (now - 15) * 1e6 },
  { key: "a".repeat(64), lastUs: (now - 10) * 1e6 + 1 }];
const loginResponse = [{ observation: { owner: hash, at: now, lastUs: (now - 10) * 1e6, identities } }];

function collect(id, options, body, { status = id === edge ? 200 : 201, history, at = now, headers } = {}) {
  return collectBatch({ version: 1, history, sources: [{ id, options }] }, {
    env, clock: () => at * 1000, async fetchImpl(url, init) {
      checkRequest(id, url, init);
      assert.equal(url.origin, "https://api.supabase.com");
      assert.equal(url.search, "");
      assert.equal(url.pathname, "/v1/projects/" + ref +
        (id === edge ? "/functions/" + slug : "/database/query/read-only"));
      assert.equal(init.redirect, "error");
      if (id !== edge) {
        const { query, parameters } = JSON.parse(init.body);
        assert.equal(query, id === login ? supabaseQueries.login : supabaseQueries.storage);
        assert.match(query, /^SELECT .*\(/);
        assert.match(query, /\$1::/);
        assert.doesNotMatch(query, /;|\b(?:sessions|email|identity_data|name)\b/i);
        assert.deepEqual(parameters, [id === login ? accountId : bucketId]);
        assert(!query.includes(parameters[0]));
      }
      return Response.json(body, { status, headers });
    },
  });
}
async function answer(...args) {
  const { registry } = await collect(...args);
  const [tool] = registry.values();
  assert((await tool.invoke({ ref }, signal)).isError);
  const result = await tool.invoke({}, signal);
  assert.equal(result.structuredContent.findings.kind, "hybrid");
  assert(Buffer.byteLength(JSON.stringify(result.structuredContent)) <= 20000);
  for (const hidden of [functionId, slug, accountId, bucketId, hash, owner, identity, ref, second.artifactSha256])
    assert(!JSON.stringify(result).includes(hidden));
  return result.structuredContent.findings.answer;
}
const failed = code => e => e.code === code && !JSON.stringify(e).includes("private-marker");
const invalid = failed("invalid_observation");

for (const [id, options, response] of [
  [edge, edgeOptions, edgeResponse], [storage, storageOptions, storageResponse], [login, loginOptions, loginResponse],
]) {
  test(id + " rejects mixed modes, continuation, malformed data and denied reads", async () => {
    await assert.rejects(preflight({ version: 1, sources: [{ id, options }] }, { env: {} }), failed("not_configured"));
    await assert.rejects(collect(id, { ...options, query: "private-marker" }, response), failed("invalid_config"));
    await assert.rejects(collect(id, options, response, { headers: { "x-next-cursor": "private-marker" } }), invalid);
    for (const body of [null, {}, [], [{ observation: null }], { next: "private-marker" }])
      await assert.rejects(collect(id, options, body), invalid);
    for (const [status, code] of [[403, "access_denied"], [429, "rate_limited"]])
      await assert.rejects(collect(id, options, { message: "private-marker" }, { status }), failed(code));
  });
}

test("only the selected active Edge version supplies the second EZBR hash", async () => {
  const result = await answer(edge, edgeOptions, edgeResponse);
  assert.equal(result.artifactHash, "different");
  assert.equal(result.repeatability, "different");
  assert.equal(result.files[0].result, "changed");
  const conflicting = await answer(edge, edgeOptions, { ...edgeResponse, ezbr_sha256: first.artifactSha256 });
  assert.equal(conflicting.repeatability, "conflicting_evidence");
  for (const change of [{ id: "other" }, { slug: "other" }, { status: "REMOVED" }, { version: 7 },
    { ezbr_sha256: null }, { updated_at: (now + 5) * 1000 }, { has_more: true }])
    await assert.rejects(collect(edge, edgeOptions, { ...edgeResponse, ...change }), invalid);
  await assert.rejects(collect(edge, { ...edgeOptions, second: { ...edgeOptions.second,
    artifactSha256: first.artifactSha256 } }, edgeResponse), invalid);
});

test("rolling deployments require increasing versions and replay without a provider", async t => {
  const directory = await mkdtemp(join(tmpdir(), "supabase-builds-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const history = { directory, snapshotTtlSeconds: 300 };
  const options = { ...edgeOptions, rolling: true };
  delete options.first;
  const run = (version, at) => collect(edge, { ...options, second: { ...options.second, run: "next", version } },
    { ...edgeResponse, version }, { history, at });
  assert.deepEqual((await collect(edge, options, edgeResponse, { history })).seeded, [edge]);
  await assert.rejects(run(8, now + 1), invalid);
  await assert.rejects(run(7, now + 1), invalid);
  const { registry } = await run(9, now + 1);
  const [tool] = registry.values();
  const result = await tool.invoke({}, signal);
  assert.equal(result.structuredContent.findings.answer.repeatability, "identical");
  const replay = await replayBatch({ version: 1, history, sources: [{ id: edge,
    options: { ...options, second: { ...options.second, run: "next", version: 9 } } }] },
  { env: { HUGR_MCP_HISTORY_KEY: env.HUGR_MCP_HISTORY_KEY }, clock: () => (now + 2) * 1000 });
  assert.deepEqual(await replay.registry.get(tool.descriptor.name).invoke({}, signal), result);
});

test("bucket metadata maps stable keys, honors missing sizes and refuses stale or truncated data", async () => {
  const run = change => answer(storage, storageOptions, [{ observation: { ...storageResponse[0].observation, ...change } }]);
  const result = await run({});
  assert.equal(result.partitionReview.result, "offsetting_partitions");
  assert.equal(result.byIndex.shortageBytes, 20);
  assert.equal(result.byIndex.excessBytes, 20);
  assert.deepEqual((await run({ objects: [] })).totals,
    { expectedBytes: 200, observedBytes: 0, shortageBytes: 200, excessBytes: 0 });
  assert.equal((await run({ objects: [{ ...objects[0], size: null }] })).totals, null);
  for (const patch of [{ bucket: "other" }, { at: now - 2 }, { at: now + 20 },
    { objects: [objects[0], { ...objects[0], key: objects[0].key.slice(0, -1) + "e" }] },
    { objects: [{ ...objects[1], size: "-1" }] },
    { objects: Array.from({ length: 4097 }, (_, i) => ({ key: i.toString(16).padStart(13, "0").padEnd(64, "a"), size: "1" })) }])
    await assert.rejects(run(patch), invalid);
  await assert.rejects(collect(storage, storageOptions, [...storageResponse, ...storageResponse]), invalid);
});

test("login reconciliation keeps microsecond differences, ambiguous links and missing identity times separate", async () => {
  const run = change => answer(login, loginOptions, [{ observation: { ...loginResponse[0].observation, ...change } }]);
  const result = await run({});
  assert.deepEqual(result.ambiguousEvents, [1]);
  assert.equal(result.identities[0].result, "different");
  assert.equal(result.identities[0].deltaSeconds, null);
  assert.deepEqual(result.identities[1].identityEvents, [0]);
  assert.deepEqual(result.identities[1].afterProfile, [2]);
  assert.equal(result.identities[1].deltaSeconds, -5);
  assert.equal(result.identities[1].maxLagSeconds, 5);
  assert.equal((await run({ lastUs: null })).identities[0].result, "missing_time");
  assert.equal((await run({ lastUs: (now - 10) * 1e6 + 1 })).identities[1].maxLagSeconds, null);
  for (const patch of [{ owner: "a".repeat(64) }, { at: now - 1 }, { lastUs: (now + 1) * 1e6 },
    { identities: [identities[0], identities[0]] }, { identities: Array.from({ length: 33 },
      (_, i) => ({ key: i.toString(16).padStart(2, "0").padEnd(64, "a"), lastUs: null })) }])
    await assert.rejects(run(patch), invalid);
  for (const patch of [{ start: now - 59 }, { end: now - 1 }, { owner: identity }])
    await assert.rejects(collect(login, { ...loginOptions, logins: { ...loginOptions.logins, ...patch } }, loginResponse), invalid);
});

test("only exact microsecond links count, even with matching owners in the same second", async () => {
  const event = { owner, identity: "a".repeat(32), atUs: identities[1].lastUs };
  const run = events => answer(login, { ...loginOptions, logins: { ...loginOptions.logins, events } }, loginResponse);
  const result = await run([event, { ...event, atUs: event.atUs - 1 }]);
  assert.deepEqual(result.identities[0].identityEvents, [0]);
  assert.deepEqual(result.identities[0].profileEvents, [1]);
  await assert.rejects(run([{ ...event, atUs: now * 1e6 }]), invalid);
  await assert.rejects(run([{ ...event, at: now - 10 }]), failed("invalid_config"));
});

test("maximum API inventories and login windows bind inside the observation cap", async () => {
  const keys = Array.from({ length: 4096 }, (_, i) => i.toString(16).padStart(3, "0").padEnd(64, "f"));
  const inventory = keys.map(key => ({ key, size: "1234" }));
  const intervals = Array.from({ length: 33 }, (_, i) => i * 2 ** 47);
  const large = await answer(storage, { ...storageOptions, boundaries: intervals },
    [{ observation: { ...storageResponse[0].observation, objects: inventory } }]);
  assert.equal(large.pairs.length, 32);
  assert.equal(large.byIndex.changes.length, 64);
  assert.equal(large.byIndex.omitted, 4098 - 64);
  const rows = keys.slice(0, 32).map(key => ({ key, lastUs: (now - 12) * 1e6 }));
  const events = Array.from({ length: 128 }, (_, i) => ({
    owner, identity: rows[i % 32].key.slice(0, 32), at: now - 9,
  }));
  const result = await answer(login, { ...loginOptions, logins: { ...loginOptions.logins, events } },
    [{ observation: { ...loginResponse[0].observation, identities: rows } }]);
  assert.equal(result.linkGaps.identitiesAtLatestLink, 32);
});
