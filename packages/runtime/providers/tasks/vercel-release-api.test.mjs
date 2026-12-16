import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectBatch, replayBatch } from "../session.mjs";

const now = 1700000000, project = "shop", teamId = "team_A", projectId = "prj_A";
const scope = { teamId, projectId, project, target: "production" };
const baselineId = "dpl_A", revisedId = "dpl_B", pair = { ...scope, baselineId, revisedId };
const approvals = "vercel/firewall_bypass_audit", settings = "vercel/firewall_incident_state";
const routes = "vercel/route_exposure_audit";
const approval = { project, exception: "festival", revision: "v1", owner: "ops",
  approvedAt: now - 100, expiresAt: now + 60 };
const ledger = { ...scope, deploymentId: revisedId, approvals: [approval], approvalsComplete: true };
const policy = (start, end, revision, value) => ({ project, start, end, revision,
  controls: [{ project, control: "prebuilt", value }] });
const selection = { ...pair, settings: ["prebuilt", "previewCommentsEnabled"], policies: [
  policy(now - 120, now - 20, "v1", false), policy(now - 20, now, "v2", true),
] };
const match = { src: "^/PRIVATE$", dest: "/v1/PRIVATE", methods: ["GET", "POST"] };
const manifest = { ...pair, manifest: "published", approved: [{ ...match, route: "checkout", type: "initial" }] };
function record(id) {
  const first = id === baselineId;
  return { ownerId: teamId, projectId, id, target: scope.target, readyState: "READY",
    createdAt: (now - (first ? 90 : 20)) * 1000 + 500, ready: (now - (first ? 80 : 10)) * 1000,
    prebuilt: !first, ...(first && { previewCommentsEnabled: false }),
    meta: { releaseExceptionsV1: JSON.stringify([true, [
      ["festival", "v1", "known"], ["PRIVATE", "PRIVATE", "unknown"],
    ]]) },
    routes: first ? [match] : [{ handle: "filesystem" }, { ...match, methods: ["GET"], dest: "/PRIVATE" },
      { src: "/PRIVATE-alt" }] };
}
const key = randomBytes(32).toString("hex");
function batch(id, options, { mutate = () => {}, calls = [], init, history, clock = now, replay = false } = {}) {
  const config = { version: 1, sources: [{ id, options }], ...(history && { history }) };
  const env = { HUGR_MCP_HISTORY_KEY: key };
  if (replay) return replayBatch(config, { env, clock: () => clock * 1000 });
  return collectBatch(config, {
    env: { ...env, VERCEL_TOKEN: "synthetic" }, clock: () => clock * 1000,
    async fetchImpl(url, request) {
      checkRequest(id, url, request);
      assert.equal(url.origin, "https://api.vercel.com");
      assert.equal(url.search, "?teamId=" + teamId);
      const deploymentId = url.pathname.split("/").at(-1);
      calls.push(deploymentId);
      const data = record(deploymentId);
      mutate(data);
      return Response.json(data, init);
    },
  });
}
async function report(...args) {
  const [tool] = (await batch(...args)).registry.values();
  const signal = new AbortController().signal;
  assert.equal((await tool.invoke({ projectId }, signal)).isError, true);
  const { structuredContent } = await tool.invoke({}, signal);
  assert.equal(structuredContent.findings.kind, "hybrid");
  assert.ok(Buffer.byteLength(JSON.stringify(structuredContent)) <= 20000);
  assert.doesNotMatch(JSON.stringify(structuredContent), /PRIVATE|dpl_|team_|prj_|synthetic/);
  return structuredContent.findings.answer;
}

test("Vercel reads only the scoped deployment declaration and independently dates approvals", async () => {
  const calls = [];
  const result = await report(approvals, ledger, { calls });
  assert.deepEqual(calls, [revisedId]);
  assert.equal(result.at, now - 20);
  assert.equal(result.rows[0].scopeMatch, true);
  assert.equal(result.rows[0].approval, "current");
  assert.equal(result.rows[1].approval, "missing");
  assert.deepEqual(result.review, [result.rows[1].exception]);
  assert.match(result.review[0], /^ref_[0-9a-f]{24}$/);
  const ambiguous = await report(approvals, { ...ledger, approvals: [approval, { ...approval, owner: null }] });
  assert.equal(ambiguous.rows[0].approval, "ambiguous");
  const partial = await report(approvals, ledger, { mutate: d => { d.meta.releaseExceptionsV1 = "[false,[]]"; } });
  assert.equal(partial.complete, false);
  const row = ["duplicate", null, "missing"];
  for (const value of [undefined, "{", "[]", "[true,{}]", JSON.stringify([true, [row, row]])])
    await assert.rejects(batch(approvals, ledger, { mutate: d => { d.meta.releaseExceptionsV1 = value; } }),
      { code: "invalid_observation" });
});

test("Deployment policy comparisons keep missing booleans and ambiguous policy windows unknown", async () => {
  const calls = [];
  const result = await report(settings, selection, { calls });
  assert.deepEqual(calls, [baselineId, revisedId]);
  assert.equal(result.rows[0].state, "planned_change");
  assert.equal(result.rows[1].before.observed, false);
  assert.equal(result.rows[1].after.observed, null);
  assert.equal(result.rows[1].state, "inconclusive");
  assert.equal(result.policyTimeline.minimumChanges, 1);
  const overlap = await report(settings, { ...selection, policies: [...selection.policies, selection.policies[1]] });
  assert.equal(overlap.policyTimeline.overlapSeconds, 1);
  assert.equal(overlap.rows[0].state, "inconclusive");
  await assert.rejects(batch(settings, selection, { mutate: d => { d.prebuilt = "true"; } }), { code: "invalid_observation" });
});

test("Vercel Source fields use exact src identities and Handler phases without claiming complete coverage", async () => {
  const result = await report(routes, manifest);
  assert.deepEqual(result.rows, [{ route: "checkout", methods: "new", destination: "new", type: "new",
    missing: ["POST"], extra: [] }]);
  assert.equal(result.reportFit.oneReport, true);
  assert.equal(result.outsideManifest[0].state, "without_history");
  assert.match(result.outsideManifest[0].route, /^ref_[0-9a-f]{24}$/);
  const unknown = await report(routes, manifest, { mutate: d => { d.routes = [{ src: match.src }]; } });
  assert.equal(unknown.rows[0].methods, "unknown");
  assert.equal(unknown.rows[0].destination, "unknown");
  assert.equal(unknown.reportFit.oneReport, null);
  for (const data of [null, [match, match], [{ handle: "unsupported" }], [{ methods: [] }],
    [{ src: "/A", methods: ["GET", "GET"] }], Array.from({ length: 25 }, (_, i) => ({ src: "/" + i }))])
    await assert.rejects(batch(routes, manifest, { mutate: d => { d.routes = data; } }), { code: "invalid_observation" });
  const maximal = await report(routes, manifest, { mutate: d => {
    d.routes = Array.from({ length: 24 }, (_, i) => ({ src: d.id + i }));
  } });
  assert.equal(maximal.outsideManifest.length, 48);
});

test("Unscoped, reversed, paged, premature or ambiguous release records fail closed", async () => {
  for (const fields of [{ id: "dpl_other" }, { projectId: "prj_other" }, { ownerId: "team_other" },
    { target: null }, { customEnvironment: { id: "custom" } }, { readyState: "BUILDING" },
    { deletedAt: now * 1000 }, { createdAt: now }, { ready: (now + 1) * 1000 }, { createdAt: (now - 90) * 1000 },
    { pagination: { next: "more" } }]) {
    await assert.rejects(batch(routes, manifest, { mutate: d => Object.assign(d, fields) }), { code: "invalid_observation" });
  }
  await assert.rejects(batch(routes, manifest, { init: { headers: { link: "next" } } }), { code: "invalid_observation" });
  await assert.rejects(batch(settings, selection, { init: { status: 429 } }), { code: "rate_limited" });
  const calls = [];
  for (const patch of [{ baselineId: revisedId }, { track: { environment: "prod", series: "A" } },
    { approved: [...manifest.approved, { ...manifest.approved[0], route: "other" }] }])
    await assert.rejects(batch(routes, { ...manifest, ...patch }, { calls }), { code: "invalid_config" });
  assert.deepEqual(calls, []);
});

test("Encrypted release checkpoints isolate manifest and settings and reject repeated or stale observations", async t => {
  const directory = await mkdtemp(join(tmpdir(), "release-history-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const history = { directory, snapshotTtlSeconds: 60, maxAgeSeconds: 30 };
  for (const [id, { baselineId, ...fields }, change] of [
    [routes, manifest, { manifest: "other" }], [settings, selection, { settings: ["prebuilt"] }],
  ]) {
    const next = { ...fields, track: { environment: "prod", series: "A" } };
    const first = { ...next, revisedId: baselineId };
    assert.deepEqual((await batch(id, first, { history })).seeded, [id]);
    assert.deepEqual((await batch(id, { ...next, ...change }, { history, clock: now + 1 })).seeded, [id]);
    await assert.rejects(batch(id, first, { history, clock: now + 2 }), { code: "invalid_observation" });
    const result = await report(id, next, { history, clock: now + 3 });
    assert.equal(result.from, now - 90);
    assert.deepEqual(await report(id, next, { history, clock: now + 4, replay: true }), result);
    assert.deepEqual((await batch(id, next, { history, clock: now + 34 })).seeded, [id]);
    // Advance the second stream independently of the first stream's clock.
    history.directory = join(directory, "other");
  }
});
