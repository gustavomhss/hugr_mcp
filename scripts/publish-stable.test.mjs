import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { archive as releaseUrl, archiveName, packageName, tag, version } from "../packages/runtime/bin/release.mjs";
import { expectedFiles } from "./check-experimental.mjs";
import { sha256 } from "./publish-standalone.mjs";
import { options, promote, verifyCheckout, verifyReceipts, verifyRun } from "./publish-stable.mjs";

const sha = "a".repeat(40), base = "b".repeat(40), merge = "c".repeat(40), tree = "d".repeat(40);
const repository = { id: 1489383282, full_name: "gustavomhss/hugr_mcp", private: false };
const run = { id: 10, head_sha: sha, name: "Foundation", workflow_id: 446469641,
  path: ".github/workflows/foundation.yml", repository, head_repository: repository, run_attempt: 1,
  run_started_at: "2026-01-01T00:00:00Z", event: "push", head_branch: "main", status: "completed", conclusion: "success" };
const request = { id: 10, sha, publish: false };

test("requires the exact run and full SHA, with explicit opt-in to write", () => {
  const args = ["--run", "10", "--sha", sha];
  assert.deepEqual(options(args), request);
  assert.equal(options([...args, "--publish"]).publish, true);
  for (const invalid of [args.slice(0, 3), [...args, "--force"], [...args, "--publish", "--publish"],
    ["--run", "1e1", "--sha", sha], ["--run", "10", "--sha", "abc"]]) assert.throws(() => options(invalid));
});

test("binds main or the exact ordered PR merge to the successful workflow and source tree", () => {
  const pr = { ...run, event: "pull_request", head_branch: "candidate",
    pull_requests: [{ head: { sha }, base: { sha: base, ref: "main" } }] };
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
  const checked = { ...identity, operationalDistribution: "PASS", tag, releaseUrl, archiveFiles: 8,
    studio: { offlineInstall: true, npxStudio: true, sourceParity: true,
      missingCredentialsBlocked: true, simulatedChange: -17, reviewConsumed: true,
      persistedMcp: true, agentTemplates: 24, deepTemplates: 15, expandedTemplates: 8, semanticContracts: 7, reviewed: true, demand: true, fixedPlan: true, history: true },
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
  assert.throws(() => verifyReceipts(fixture((_, checked) => delete checked.studio)));
  for (const key of ["persistedMcp", "agentTemplates", "deepTemplates", "expandedTemplates", "semanticContracts", "reviewed", "demand", "fixedPlan", "history"]) {
    assert.throws(() => verifyReceipts(fixture((_, checked) => delete checked.studio[key])));
  }
  for (const name of [archiveName, "SHA256SUMS", "build-receipt.json", "acceptance-receipt.json"])
    assert.throws(() => verifyReceipts(fixture().set(name, Buffer.from("{}"))));
  assert.throws(() => verifyReceipts(fixture(build => build.sourceInputs[0].sha256 = "0".repeat(64))), /Content mismatch/);
  assert.throws(() => verifyReceipts(fixture((_, checked) => checked.operatorExamples.passed--)), /Incomplete/);
});

function mockApi(tamper) {
  let release;
  const writes = [];
  return {
    writes,
    async json(path, { method, body } = {}) {
      if (method) writes.push(method);
      if (path === "/git/ref/heads/main") return { object: { sha } };
      if (path === "/git/ref/tags/" + tag) return release?.draft === false || tamper === "tag" ? { object: { sha } } : null;
      if (path === "/releases?per_page=100") return tamper === "existing" ? [{ tag_name: tag }] : [];
      if (path === "/releases" && method === "POST") return release = { id: 7, ...body, assets: [] };
      if (path === "/releases/7" && method === "PATCH") {
        assert.deepEqual(body, { draft: false, make_latest: "true" });
        return Object.assign(release, body);
      }
      if (path === "/releases/7" || path === "/releases/latest") {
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
  for (const failure of ["tag", "existing", "target", "asset"]) {
    const broken = mockApi(failure);
    await assert.rejects(promote(broken, run, tree, files, "notes", true), /exists|mismatch/);
    assert.deepEqual(broken.writes, ["tag", "existing"].includes(failure) ? [] : ["POST", ...files.keys()]);
  }
  assert.equal(await promote(api, run, tree, files, "notes", true), "published");
  assert.deepEqual(api.writes, ["POST", ...files.keys(), "PATCH"]);
});
