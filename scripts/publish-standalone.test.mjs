import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { validatePlan, validateRun, validateJobs, validateArtifact, validateFiles,
  zipMembers, unpackArtifact, githubClient, publish, sha256 } from "./publish-standalone.mjs";

const approved = JSON.parse(await readFile(new URL("../release/standalone.json", import.meta.url), "utf8"));
const clone = value => structuredClone(value);
const head = "a".repeat(40), tree = "b".repeat(40);
const inventory = { schemaVersion: 1, tools: [{ id: "stripe/example" }] };
const names = ["Inventory and CI plan", "Kernel and shared protocol", "Standalone production install",
  "Standalone distribution artifact", "Experimental decision artifact", "Historical operational utility evidence", "Foundation gates",
  "Workspace / @hugr/mcp-runtime", "Workspace / @hugr/stripe"];
const jobs = () => names.map(name => ({ name, status: "completed", conclusion: "success", labels: ["ubuntu-latest"],
  steps: [{ name: "check", status: "completed", conclusion: "success" }] }));
const repo = () => ({ id: approved.repositoryId, full_name: approved.repository, private: false, default_branch: "main" });
const run = () => ({ id: 22, name: "Foundation", workflow_id: approved.foundationWorkflowId,
  path: ".github/workflows/foundation.yml", event: "push", head_branch: "main", repository: repo(), head_repository: repo(),
  head_sha: head, status: "completed", conclusion: "success", run_attempt: 1 });
const event = () => ({ action: "completed", repository: repo(), workflow_run: run() });

function fixture() {
  const archive = Buffer.from("fixture archive");
  const archiveRecord = { file: "hugr-mcp-0.1.0.tgz", bytes: archive.length, sha256: sha256(archive) };
  const build = Buffer.from(JSON.stringify({ schemaVersion: 1, packageName: "hugr-mcp", version: "0.1.0",
    qualificationScope: "offline_snapshot", qualifiedTools: 108, archive: archiveRecord, sourceInputs: [] }));
  const checked = Buffer.from(JSON.stringify({ schemaVersion: 1, distribution: "PASS", archive: archiveRecord,
    buildReceiptSha256: sha256(build), reproducibleArchive: true, archiveFiles: 7, sourceCatalogExact: true, licensesVerified: true,
    provenance: { liveSdkInputs: 0, developmentRuntimeInputs: 0 }, matrix: { standalone: "PASS", qualified: 108, invoked: 108,
      unscoredInvoked: 108, unscoredDistinctionCases: 3, textModes: 2, canonicalByteLimit: 20000,
      scoredEvidenceParity: true, unscoredEvidenceParity: true, dependencyFree: true, toolSelection: { toolSelection: "PASS" } } }));
  const sums = Buffer.from(`${sha256(archive)}  ${archiveRecord.file}\n${sha256(build)}  build-receipt.json\n`);
  const files = new Map([[archiveRecord.file, archive], ["build-receipt.json", build], ["distribution-receipt.json", checked], ["SHA256SUMS", sums]]);
  const plan = { ...approved, assets: [...files].map(([name, bytes]) => ({ name, bytes: bytes.length, sha256: sha256(bytes) })) };
  const zip = Buffer.from("verified ZIP fixture");
  const artifact = { id: 33, name: "hugr-mcp-standalone-" + head, expired: false, size_in_bytes: zip.length,
    digest: "sha256:" + sha256(zip), workflow_run: { id: 22, head_sha: head, head_branch: "main",
      repository_id: approved.repositoryId, head_repository_id: approved.repositoryId } };
  return { files, plan, zip, artifact };
}

function server() {
  const f = fixture();
  const notes = "Offline preview documentation. ".repeat(5);
  const state = { run: run(), sourceRun: run(), main: head, jobs: jobs(), artifact: f.artifact, release: null, assets: [], tag: null,
    calls: [], bytes: new Map(), failUpload: null, reads: [], smokes: 0, unpacks: 0 };
  const view = () => state.release ? { ...state.release, assets: clone(state.assets) } : null;
  const api = {
    async json(path, options = {}) {
      const method = options.method ?? "GET";
      state.calls.push({ method, path, body: options.body });
      if (method === "GET") {
        if (path === "/actions/runs/" + state.run.id) return clone(state.run);
        if (path === "/actions/runs/22/attempts/1") return clone(state.sourceRun);
        if (path === "/releases/tags/v0.1.0") return state.release?.draft ? null : view();
        if (path === "/releases?per_page=100&page=1") return state.release ? [view()] : [];
        if (path === "") return repo();
        if (path === "/git/ref/heads/main") return { object: { type: "commit", sha: state.main } };
        if (path === "/actions/runs/22/attempts/1/jobs?per_page=100&page=1") return { jobs: clone(state.jobs) };
        if (path === "/actions/runs/22/artifacts?per_page=100&page=1") return { artifacts: [clone(state.artifact)] };
        if (path === "/git/commits/" + head) return { tree: { sha: tree } };
        if (path === "/contents/docs/releases/v0.1.0.md?ref=" + head) return {
          type: "file", encoding: "base64", content: Buffer.from(notes).toString("base64"), size: Buffer.byteLength(notes),
        };
        if (path === "/git/ref/tags/v0.1.0") return state.tag ? { object: { type: "commit", sha: state.tag } } : null;
        if (path === "/releases/44/assets?per_page=100&page=1") return clone(state.assets);
        if (path === "/releases/44") {
          if (state.injectFinalAsset) state.assets.push({ name: "unexpected", id: 999, size: 1, state: "uploaded" });
          return view();
        }
      }
      if (method === "POST" && path === "/releases") {
        assert.equal(options.body.target_commitish, state.run.head_sha);
        assert.equal(options.body.draft, true);
        state.release = { ...options.body, id: 44, html_url: "https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0" };
        return view();
      }
      if (method === "PATCH" && path === "/releases/44") {
        assert.equal(state.assets.length, 5, "publication must follow all five uploads");
        state.release.draft = false; state.tag ??= state.release.target_commitish; return view();
      }
      throw Error("Unexpected API request: " + method + " " + path);
    },
    async binary(path, authenticated = true) {
      state.reads.push({ path, authenticated });
      if (path === "/actions/artifacts/33/zip") return f.zip;
      const name = authenticated ? state.assets.find(asset => "/releases/assets/" + asset.id === path)?.name : path.split("/").at(-1);
      const bytes = state.bytes.get(name); assert.ok(bytes, "Known release download"); return bytes;
    },
    async upload(id, name, bytes) {
      state.calls.push({ method: "UPLOAD", name }); assert.equal(id, 44);
      if (state.failUpload === name) throw Error("Interrupted upload");
      assert.ok(!state.assets.some(asset => asset.name === name), "No overwrite");
      const asset = { id: state.assets.length + 100, name, state: "uploaded", size: bytes.length, digest: "sha256:" + sha256(bytes) };
      state.assets.push(asset); state.bytes.set(name, bytes); return clone(asset);
    },
  };
  const input = { api, plan: f.plan, inventory, event: event(), notes,
    unpack: async (bytes, artifact, plan) => {
      state.unpacks++; assert.deepEqual(bytes, f.zip); validateArtifact(artifact, state.run, plan);
      validateFiles(f.files, plan); return new Map(f.files);
    },
    smoke: async files => { state.smokes++; assert.equal(files.size, 4); return { qualified: 108, importedCandidates: 0, toolInvocations: 0 }; },
  };
  return { ...f, state, input };
}
const writes = state => state.calls.filter(call => call.method !== "GET");

test("the checked-in plan pins exactly the accepted preview assets", () => {
  assert.equal(validatePlan(approved).assets.length, 4);
  for (const patch of [{ repository: "attacker/repo" }, { repositoryId: 1 }, { foundationWorkflowId: 1 },
    { prerelease: false }, { tag: "main" }, { notes: "../../secret" }, { assets: [...approved.assets, approved.assets[0]] }]) {
    assert.throws(() => validatePlan({ ...approved, ...patch }));
  }
});

test("only the expected completed main push can authorize publication", () => {
  validateRun(run(), event(), approved);
  for (const patch of [{ event: "pull_request" }, { head_branch: "other" }, { workflow_id: 1 }, { path: "other.yml" },
    { conclusion: "failure" }, { status: "in_progress" }, { head_sha: "c".repeat(40) },
    { head_repository: { id: 1, full_name: "fork/repo" } }]) {
    assert.throws(() => validateRun({ ...run(), ...patch }, event(), approved));
  }
  assert.throws(() => validateRun(run(), { ...event(), action: "requested" }, approved));
  assert.throws(() => validateRun(run(), { ...event(), repository: { id: 1 } }, approved));
});

test("all expected Linux jobs and steps are required, including unscored acceptance", () => {
  validateJobs(jobs(), inventory);
  for (const mutate of [j => j.pop(), j => j.push(j[0]), j => { j[0].conclusion = "skipped"; },
    j => { j[0].steps[0].conclusion = "failure"; }, j => { j[0].labels = ["windows-latest"]; }]) {
    const j = jobs(); mutate(j); assert.throws(() => validateJobs(j, inventory));
  }
  const f = fixture(); validateFiles(f.files, f.plan);
  const changed = new Map(f.files); changed.set("hugr-mcp-0.1.0.tgz", Buffer.from("different"));
  assert.throws(() => validateFiles(changed, f.plan), /approved bytes/);
  const receipt = JSON.parse(f.files.get("distribution-receipt.json")); receipt.matrix.unscoredEvidenceParity = false;
  changed.set("hugr-mcp-0.1.0.tgz", f.files.get("hugr-mcp-0.1.0.tgz"));
  changed.set("distribution-receipt.json", Buffer.from(JSON.stringify(receipt)));
  const plan = clone(f.plan), asset = plan.assets.find(a => a.name === "distribution-receipt.json");
  asset.bytes = changed.get(asset.name).length; asset.sha256 = sha256(changed.get(asset.name));
  assert.throws(() => validateFiles(changed, plan), /Incomplete archive/);
});

test("artifact identity and ZIP digest must match the accepted run before inflation", async () => {
  const f = fixture(); validateArtifact(f.artifact, run(), approved);
  for (const patch of [{ expired: true }, { name: "wrong" }, { size_in_bytes: 2_000_001 }, { digest: "bad" },
    { workflow_run: { ...f.artifact.workflow_run, id: 21 } }, { workflow_run: { ...f.artifact.workflow_run, head_sha: "c".repeat(40) } }]) {
    assert.throws(() => validateArtifact({ ...f.artifact, ...patch }, run(), approved));
  }
  await assert.rejects(unpackArtifact(Buffer.from("tampered"), f.artifact, f.plan, "/unused"), /integrity mismatch/);
});

// Directory fixtures test metadata validation independently of decompression.
function zipDirectory(plan, mutate = () => {}) {
  const entries = plan.assets.map(asset => ({ name: asset.name, bytes: asset.bytes, mode: 0x81a40000 })); mutate(entries);
  const headers = entries.map(entry => {
    const name = Buffer.from(entry.name), header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0); header.writeUInt32LE(entry.bytes, 20); header.writeUInt32LE(entry.bytes, 24);
    header.writeUInt16LE(name.length, 28); header.writeUInt32LE(entry.mode, 38); return Buffer.concat([header, name]);
  });
  const padding = Buffer.alloc(plan.assets.reduce((n, asset) => n + asset.bytes, 0));
  const central = Buffer.concat(headers), footer = Buffer.alloc(22);
  footer.writeUInt32LE(0x06054b50, 0); footer.writeUInt16LE(entries.length, 8); footer.writeUInt16LE(entries.length, 10);
  footer.writeUInt32LE(central.length, 12);
  footer.writeUInt32LE(padding.length, 16);
  return Buffer.concat([padding, central, footer]);
}

test("ZIP metadata rejects additional, duplicate, traversal, symlink and oversized members", () => {
  const plan = fixture().plan;
  assert.equal(zipMembers(zipDirectory(plan), plan).length, 4);
  for (const mutate of [e => e.push(e[0]), e => { e[1] = e[0]; }, e => { e[0].name = "../outside"; },
    e => { e[0].mode = 0xa1ff0000; }, e => { e[0].bytes = 10_000_000; }]) {
    assert.throws(() => zipMembers(zipDirectory(plan, mutate), plan));
  }
  assert.throws(() => zipMembers(Buffer.alloc(30), plan));
});

test("publishes a draft only after every exact asset readback, then checks public downloads", async () => {
  const { state, input } = server();
  const result = await publish(input);
  assert.equal(result.status, "published"); assert.equal(state.release.draft, false);
  assert.equal(state.smokes, 1); assert.equal(state.unpacks, 1);
  const changes = writes(state); assert.equal(changes[0].method, "POST"); assert.equal(changes.at(-1).method, "PATCH");
  assert.equal(changes.filter(call => call.method === "UPLOAD").length, 5);
  assert.equal(state.reads.filter(read => !read.authenticated).length, 5);
  assert.ok(state.reads.filter(read => !read.authenticated).every(read => read.path.startsWith("https://github.com/gustavomhss/hugr_mcp/releases/download/v0.1.0/")));
});

test("untrusted source, incomplete gates, mismatched artifact and conflicting tag cause zero writes", async () => {
  for (const change of [s => { s.run.event = "pull_request"; }, s => { s.jobs[0].conclusion = "failure"; },
    s => { s.artifact.workflow_run.head_sha = "d".repeat(40); }, s => { s.main = "c".repeat(40); },
    s => { s.tag = "d".repeat(40); }]) {
    const { state, input } = server(); change(state);
    await assert.rejects(publish(input)); assert.equal(writes(state).length, 0);
  }
});

test("the experimental artifact lane must complete every Linux step before publication", async () => {
  for (const [scenario, change] of [
    ["missing", (list, lane) => list.splice(list.indexOf(lane), 1)],
    ["failed", (_list, lane) => { lane.conclusion = "failure"; }],
    ["skipped", (_list, lane) => { lane.conclusion = "skipped"; }],
    ["unfinished", (_list, lane) => { lane.status = "in_progress"; }],
    ["failed step", (_list, lane) => { lane.steps[0].conclusion = "failure"; }],
    ["skipped step", (_list, lane) => { lane.steps[0].conclusion = "skipped"; }],
    ["non-Linux", (_list, lane) => { lane.labels = ["windows-latest"]; }],
  ]) {
    const { state, input } = server();
    const lane = state.jobs.find(job => job.name === "Experimental decision artifact");
    assert.ok(lane, scenario); change(state.jobs, lane);
    await assert.rejects(publish(input), /Foundation/, scenario);
    assert.equal(writes(state).length, 0, scenario);
    assert.equal(state.reads.length, 0, scenario);
    assert.equal(state.unpacks, 0, scenario);
  }
});

test("an interrupted upload retains the draft and retry uploads only missing assets", async () => {
  const { state, input } = server(); state.failUpload = "distribution-receipt.json";
  await assert.rejects(publish(input), /Interrupted/);
  assert.equal(state.release.draft, true); assert.equal(state.assets.length, 2);
  assert.equal(writes(state).filter(call => call.method === "PATCH").length, 0);
  state.failUpload = null; state.calls = [];
  assert.equal((await publish(input)).status, "published");
  assert.equal(writes(state).filter(call => call.method === "POST").length, 0);
  assert.equal(writes(state).filter(call => call.method === "UPLOAD").length, 3);
});

test("an existing conflicting asset is never replaced or published", async () => {
  const { state, input } = server(); state.failUpload = "distribution-receipt.json";
  await assert.rejects(publish(input)); state.failUpload = null;
  state.bytes.set(state.assets[0].name, Buffer.from("wrong")); state.calls = [];
  await assert.rejects(publish(input), /readback differs/);
  assert.equal(writes(state).length, 0); assert.equal(state.release.draft, true);
});

test("a later accepted main push verifies the existing release without new artifact checks or writes", async () => {
  const { state, input } = server(); await publish(input);
  state.calls = []; state.reads = []; state.main = "c".repeat(40); state.run.head_sha = state.main; state.run.id = 23;
  input.event.workflow_run = clone(state.run); state.artifact.digest = "different future artifact";
  input.notes = "Later documentation may change independently of the accepted release.";
  state.jobs = state.jobs.filter(job => job.name !== "Experimental decision artifact");
  const result = await publish(input);
  assert.equal(result.status, "already_published"); assert.equal(result.sourceCommit, head);
  assert.equal(writes(state).length, 0); assert.equal(state.unpacks, 1); assert.equal(state.smokes, 2);
  assert.ok(state.reads.every(read => !read.authenticated));
  assert.ok(state.calls.some(call => call.path === "/actions/runs/22/attempts/1"));
  assert.ok(!state.calls.some(call => call.path.includes("/jobs?")));
});

test("an unexpected draft asset prevents promotion even when introduced after uploads", async () => {
  const { state, input } = server(); state.injectFinalAsset = true;
  await assert.rejects(publish(input), /Final draft/);
  assert.equal(state.release.draft, true);
  assert.equal(writes(state).filter(call => call.method === "PATCH").length, 0);
});

test("CI retention never republishes an intact public release", async () => {
  const { state, input } = server(); await publish(input); state.calls = [];
  state.sourceRun = null;
  const result = await publish(input);
  assert.equal(result.status, "already_published");
  assert.equal(result.sourceRunMetadata, "unavailable_retained_receipt");
  assert.equal(writes(state).length, 0);
  assert.ok(!state.calls.some(call => call.path.includes("/artifacts")));
});

test("published provenance, source attempt and notes are verified on an idempotent run", async () => {
  for (const mutate of [s => { s.sourceRun.head_sha = "d".repeat(40); },
    s => { s.sourceRun.conclusion = "failure"; }, s => { s.sourceRun.run_attempt = 2; },
    s => { s.release.name = "Changed release"; }, s => { s.release.body += "changed"; },
    s => {
      const name = "release-receipt.json", receipt = JSON.parse(s.bytes.get(name)); receipt.artifactDigest = "invalid";
      const bytes = Buffer.from(JSON.stringify(receipt)); s.bytes.set(name, bytes);
      Object.assign(s.assets.find(asset => asset.name === name), { size: bytes.length, digest: "sha256:" + sha256(bytes) });
    }]) {
    const { state, input } = server(); await publish(input); state.calls = []; mutate(state);
    await assert.rejects(publish(input)); assert.equal(writes(state).length, 0);
  }
});

test("a moved published tag or modified public bytes fail idempotency without mutations", async () => {
  for (const mutate of [s => { s.tag = "d".repeat(40); }, s => { s.bytes.set(s.assets[0].name, Buffer.from("wrong")); }]) {
    const { state, input } = server(); await publish(input); state.calls = []; mutate(state);
    await assert.rejects(publish(input)); assert.equal(writes(state).length, 0);
  }
});

test("download negotiation distinguishes Actions artifact redirects from release asset bytes", async () => {
  for (const { path, accept, location } of [
    { path: "/actions/artifacts/1/zip", accept: "application/vnd.github+json", location: "https://results.blob.core.windows.net/artifact" },
    { path: "/releases/assets/2", accept: "application/octet-stream" },
  ]) {
    const calls = [], endpoint = "https://api.github.com/repos/" + approved.repository + path;
    const client = githubClient(approved.repository, "fixture-token", async (url, options) => {
      calls.push({ url, headers: options.headers, redirect: options.redirect });
      if (url === endpoint) {
        if (options.headers.Accept !== accept) return new Response("Unsupported Media Type", { status: 415 });
        if (location) return new Response(null, { status: 302, headers: { location } });
      }
      return new Response("downloaded bytes");
    });
    assert.equal((await client.binary(path)).toString(), "downloaded bytes");
    assert.equal(calls[0].headers.Accept, accept);
    assert.equal(calls[0].headers.Authorization, "Bearer fixture-token");
    assert.ok(calls.every(call => call.redirect === "manual"));
    assert.equal(calls.length, location ? 2 : 1);
    if (location) {
      assert.equal(calls[1].url, location);
      assert.deepEqual(calls[1].headers, {});
    }
  }
});

test("authenticated downloads drop Authorization on GitHub redirects; public reads never add it", async () => {
  const calls = [];
  const client = githubClient(approved.repository, "never-print-this-token", async (url, options) => {
    calls.push({ url, headers: options.headers });
    if (url.startsWith("https://api.github.com")) return new Response(null, { status: 302,
      headers: { location: "https://release-assets.githubusercontent.com/blob" } });
    return new Response("body");
  });
  assert.equal((await client.binary("/releases/assets/1")).toString(), "body");
  assert.equal(calls[0].headers.Authorization, "Bearer never-print-this-token");
  assert.equal(calls[1].headers.Authorization, undefined);
  await client.binary("https://github.com/gustavomhss/hugr_mcp/releases/download/v0.1.0/asset", false);
  assert.equal(calls[2].headers.Authorization, undefined);
  const bad = githubClient(approved.repository, "secret", async () => new Response(null,
    { status: 302, headers: { location: "https://unrelated.invalid/steal" } }));
  await assert.rejects(bad.binary("/actions/artifacts/1/zip"), /Unexpected GitHub download redirect/);
});
