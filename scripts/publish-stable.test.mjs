import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { archive as releaseUrl, archiveName, packageName, tag, version } from "../packages/runtime/bin/release.mjs";
import { expectedFiles } from "./check-experimental.mjs";
import { sha256 } from "./publish-standalone.mjs";
import { options, promote, releasePolicy, verifyCheckout, verifyReceipts, verifyRun } from "./publish-stable.mjs";

const sha = "a".repeat(40), base = "b".repeat(40), merge = "c".repeat(40), tree = "d".repeat(40);
const repository = { id: 1489383282, full_name: "gustavomhss/hugr_mcp", private: false };
const run = { id: 10, head_sha: sha, name: "Foundation", workflow_id: 446469641,
  path: ".github/workflows/foundation.yml", repository, head_repository: repository, run_attempt: 1,
  run_started_at: "2026-01-01T00:00:00Z", event: "push", head_branch: "main", status: "completed", conclusion: "success" };
const request = { id: 10, sha, publish: false };
const pr = { ...run, event: "pull_request", head_branch: "candidate",
  pull_requests: [{ number: 8, head: { sha }, base: { sha: base, ref: "main" } }] };

test("only stable versions can become latest and only numbered RCs can be prereleases", () => {
  assert.deepEqual(releasePolicy("2.0.0"), { prerelease: false, make_latest: "true" });
  assert.deepEqual(releasePolicy("2.0.0-rc.1"), { prerelease: true, make_latest: "false" });
  for (const invalid of ["2.0.0-dev.0", "2.0.0-beta.1", "v2.0.0", "2.0.0-rc", "2.0.0-rc.0",
    "2.0.0-rc.01", "02.0.0", "2.0.0-rc.1+build", "2.0.0-rc.1/other"]) assert.throws(() => releasePolicy(invalid));
});

test("requires the exact run and full SHA, with explicit opt-in to write", () => {
  const args = ["--run", "10", "--sha", sha];
  assert.deepEqual(options(args), request);
  assert.equal(options([...args, "--publish"]).publish, true);
  for (const invalid of [args.slice(0, 3), [...args, "--force"], [...args, "--publish", "--publish"],
    ["--run", "1e1", "--sha", sha], ["--run", "10", "--sha", "abc"]]) assert.throws(() => options(invalid));
});

test("binds main or the exact ordered PR merge to the successful workflow and source tree", () => {
  const commit = { sha: merge, tree: { sha: tree }, parents: [{ sha: base }, { sha }] };
  const artifact = { id: 9, expired: false, created_at: "2026-01-01T00:02:00Z", size_in_bytes: 10,
    name: "hugr-mcp-experimental-" + merge, workflow_run: { id: 10, head_sha: sha,
      repository_id: repository.id, head_repository_id: repository.id } };
  verifyRun(run, request);
  verifyRun(pr, request);
  for (const overrides of [{ conclusion: "failure" }, { workflow_id: 99 }, { head_branch: "other" },
    { head_sha: base }, { head_repository: { ...repository, id: 4 } }]) {
    assert.throws(() => verifyRun({ ...run, ...overrides }, request));
  }
  verifyCheckout(pr, artifact, commit, tree);
  verifyCheckout(run, { ...artifact, name: "hugr-mcp-experimental-" + sha }, { sha, tree: { sha: tree } }, tree);
  assert.throws(() => verifyCheckout(run, artifact, commit, tree));
  assert.throws(() => verifyCheckout(pr, artifact, commit, base));
  assert.throws(() => verifyCheckout(pr, artifact, { ...commit, parents: [...commit.parents].reverse() }, tree));
  assert.throws(() => verifyCheckout(pr, { ...artifact, expired: true }, commit, tree));
  assert.throws(() => verifyCheckout(pr, { ...artifact, created_at: "2025-12-31T23:59:59Z" }, commit, tree));
});

function record(path) {
  const data = readFileSync(new URL("../" + path, import.meta.url));
  return { path, bytes: data.length, sha256: sha256(data) };
}

function fixture(edit = () => {}) {
  const bytes = Buffer.from("synthetic archive");
  const identity = { schemaVersion: 1, version, packageName, qualificationScope: "operational_decisions",
    candidateTools: 108, candidateAnalyzers: 38, archive: { file: archiveName, sha256: sha256(bytes), bytes: bytes.length } };
  const build = { ...identity, files: expectedFiles.map(path => ({ path })), metafile: { inputs: { "package.json": {} } },
    sourceInputs: ["packages/runtime/bin/release.mjs", "scripts/build-experimental.mjs", "pnpm-lock.yaml",
      "catalog/inventory.json", "package.json", "LICENSE", "packages/runtime/examples/investigation.json",
      "docs/experimental-package-readme.md", "packages/runtime/examples/refunds.source.json"].map(record) };
  const checked = { ...identity, operationalDistribution: "PASS", tag, releaseUrl, archiveFiles: 7, retiredCommandsRejected: 9,
    reproducibleArchive: true, reproducibleBuildReceipt: true, licensesVerified: true, npxOffline: true,
    credentialFreeExample: true, dependencyFreeRuntime: true, npxConsumer: { version, offline: true,
      published: false, demo: true, wizard: true, isolation: true, refreshPolicy: true },
    provenance: { liveSdkInputs: 0, testInputs: 0, developmentRuntimeInputs: 0 },
    matrix: { primary: { passed: 38 }, counterexamples: { passed: 30 }, fullResultModeParity: true, canonicalByteLimit: 20000 },
    operatorExamples: { passed: 108, producerImports: 60, mappedExports: 60, completeResultReplay: true, unexpectedProviderReads: 0 },
    schemaParity: { local: 38, provider: 108 }, fixtures: ["cases", "counterexamples", "sources", "alternate-sources"]
      .map(file => record("evidence/operational-decisions/" + file + ".json")) };
  edit(build, checked);
  const receipt = Buffer.from(JSON.stringify(build));
  checked.buildReceiptSha256 = sha256(receipt);
  return new Map([[archiveName, bytes], ["build-receipt.json", receipt],
    ["acceptance-receipt.json", Buffer.from(JSON.stringify(checked))],
    ["SHA256SUMS", Buffer.from(sha256(bytes) + "  " + archiveName + "\n" + sha256(receipt) + "  build-receipt.json\n")]]);
}

test("ties both receipts to the checksum file, package, checkout and Linux acceptance", () => {
  verifyReceipts(fixture());
  assert.throws(() => verifyReceipts(fixture((_, checked) => delete checked.retiredCommandsRejected)));
  for (const name of [archiveName, "SHA256SUMS", "build-receipt.json", "acceptance-receipt.json"])
    assert.throws(() => verifyReceipts(fixture().set(name, Buffer.from("{}"))));
  assert.throws(() => verifyReceipts(fixture(build => build.sourceInputs[0].sha256 = "0".repeat(64))), /Content mismatch/);
  assert.throws(() => verifyReceipts(fixture((_, checked) => checked.operatorExamples.passed--)), /Incomplete/);
});

const candidate = version.includes("-rc.");

function mockApi(tamper, main = sha) {
  let release;
  const writes = [];
  return {
    writes,
    async json(path, { method, body } = {}) {
      if (method) writes.push(method);
      if (path === "/git/ref/heads/main") return { object: { sha: main } };
      if (path === "/git/commits/" + main) return { tree: { sha: tamper === "diverged" ? base : tree } };
      if (path === "/pulls/8") return { base: { ref: "main" }, head: { sha: tamper === "advanced" ? merge : sha,
        repo: repository }, state: tamper === "closed" ? "closed" : "open" };
      if (path === "/git/ref/tags/" + tag) return release?.draft === false || tamper === "tag" ? { object: { sha } } : null;
      if (path === "/releases?per_page=100") return tamper === "existing" ? [{ tag_name: tag }] : [];
      if (path === "/releases/latest") {
        if (release?.draft === false && tamper === "changed latest")
          return { id: 6, tag_name: "v1.5.0", draft: false, prerelease: false };
        if (release?.draft === false && !candidate) return release;
        return { id: release && tamper === "new stable" ? 5 : 4, tag_name: "v1.4.0", draft: false, prerelease: false };
      }
      if (path === "/releases" && method === "POST") {
        assert.equal(body.target_commitish, sha);
        assert.equal(body.tag_name, tag);
        assert.equal(body.make_latest, "false");
        assert.equal(body.prerelease, candidate);
        return release = { id: 7, ...body, assets: [] };
      }
      if (path === "/releases/7" && method === "PATCH") {
        assert.deepEqual(body, { draft: false, prerelease: candidate, make_latest: candidate ? "false" : "true" });
        release = { ...release, ...body };
        if (tamper === "published channel") release.prerelease = !candidate;
        return release;
      }
      if (path === "/releases/7") {
        if (tamper === "channel") release.prerelease = !candidate;
        if (tamper === "target") release.target_commitish = base;
        if (tamper === "asset") release.assets[0].digest = "sha256:" + "0".repeat(64);
        return release;
      }
      assert.fail(path);
    },
    async upload(id, name, bytes) {
      assert.equal(id, 7);
      assert.equal(release.draft, true);
      writes.push(name);
      release.assets.push({ name, state: "uploaded", size: bytes.length, digest: "sha256:" + sha256(bytes) });
    },
  };
}

test("dry run is read-only, existing tags and drafts are protected, changed uploads never go public", async () => {
  const files = fixture().set("investigation.json", Buffer.from("1")).set("investigation-apis.json", Buffer.from("2"));
  const api = mockApi();
  assert.equal(await promote(api, run, tree, files, "notes", false), "dry-run");
  assert.deepEqual(api.writes, []);
  for (const failure of ["tag", "existing", "target", "asset", "channel"]) {
    const broken = mockApi(failure);
    await assert.rejects(promote(broken, run, tree, files, "notes", true), /exists|mismatch/);
    assert.deepEqual(broken.writes, ["tag", "existing"].includes(failure) ? [] : ["POST", ...files.keys()]);
  }
  assert.equal(await promote(api, run, tree, files, "notes", true), "published");
  assert.deepEqual(api.writes, ["POST", ...files.keys(), "PATCH"]);
});

test("PR releases require a current head and either its recorded base or a main with the tested tree", async () => {
  const files = fixture().set("investigation.json", Buffer.from("1")).set("investigation-apis.json", Buffer.from("2"));
  for (const main of [base, merge]) {
    assert.equal(await promote(mockApi(null, main), pr, tree, files, "notes", true), "published");
  }
  for (const failure of ["advanced", "closed", "diverged"]) {
    const api = mockApi(failure, merge);
    await assert.rejects(promote(api, pr, tree, files, "notes", true), /changed|diverged/);
    assert.deepEqual(api.writes, []);
  }
});

test("stops on latest drift and checks the final channel and stable release after publication", async () => {
  const files = fixture().set("investigation.json", Buffer.from("1")).set("investigation-apis.json", Buffer.from("2"));
  if (candidate) {
    const changed = mockApi("new stable");
    await assert.rejects(promote(changed, run, tree, files, "notes", true), /Latest stable release changed/);
    assert.deepEqual(changed.writes, ["POST", ...files.keys()]);
  }
  for (const failure of ["changed latest", "published channel"]) {
    const api = mockApi(failure);
    await assert.rejects(promote(api, run, tree, files, "notes", true), /mismatch/);
    assert.deepEqual(api.writes, ["POST", ...files.keys(), "PATCH"]);
  }
});
