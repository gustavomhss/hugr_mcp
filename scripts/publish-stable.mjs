// Operator-only promotion. Never rebuild or execute the downloaded package.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { archive as releaseUrl, archiveName, packageName, tag, version } from "../packages/runtime/bin/release.mjs";
import { checkArchiveListing, checkManifest, containedPath, expectedFiles } from "./check-experimental.mjs";
import { githubClient, sha256, validateJobs } from "./publish-standalone.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const repo = "gustavomhss/hugr_mcp", repoId = 1489383282;
const url = "https://github.com/" + repo;
const prefix = "hugr-mcp-experimental-";
const artifactFiles = [archiveName, "build-receipt.json", "acceptance-receipt.json", "SHA256SUMS"];
const examples = ["investigation.json", "investigation-apis.json"];
const hex = /^[0-9a-f]{40}$/;
const positive = n => Number.isSafeInteger(n) && n > 0;
const command = (program, args, input) => execFileSync(program, args, {
  cwd: root, input, maxBuffer: 12_000_000, timeout: 30_000, stdio: ["pipe", "pipe", "pipe"],
});
const git = (...args) => command("git", args).toString().trimEnd();
const source = path => readFileSync(containedPath(root, path));

export function releasePolicy(value) {
  assert.match(value, /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}(?:-rc\.[1-9]\d*)?$/,
    "Publication requires a stable version or a numbered release candidate");
  const prerelease = value.includes("-rc.");
  return { prerelease, make_latest: prerelease ? "false" : "true" };
}

export function options(args) {
  const [runFlag, id, shaFlag, sha, flag] = args;
  assert(runFlag === "--run" && /^[1-9]\d*$/.test(id) && positive(Number(id)) && shaFlag === "--sha"
    && hex.test(sha) && (args.length === 4 || (args.length === 5 && flag === "--publish")),
  "Usage: node scripts/publish-stable.mjs --run ID --sha FULL_HEAD_SHA [--publish]");
  return { id: Number(id), sha, publish: flag === "--publish" };
}

export function verifyRun(run, { id, sha }) {
  assert(run.id === id && run.name === "Foundation" && run.workflow_id === 446469641
    && run.path === ".github/workflows/foundation.yml" && run.head_sha === sha
    && [run.repository, run.head_repository].every(r => r?.id === repoId && r.full_name === repo)
    && run.repository.private === false && run.status === "completed" && run.conclusion === "success"
    && positive(run.run_attempt), "Expected a successful Foundation run on the requested source");
  assert((run.event === "push" && run.head_branch === "main") || (run.event === "pull_request"
    && run.pull_requests.length === 1 && run.pull_requests[0].base.ref === "main"
    && run.pull_requests[0].head.sha === sha), "Expected main or its exact pull request head");
}

export function verifyCheckout(run, artifact, commit, tree) {
  assert(positive(artifact.id) && artifact.expired === false && positive(artifact.size_in_bytes)
    && artifact.name === prefix + commit.sha && hex.test(commit.sha) && commit.tree.sha === tree
    && artifact.workflow_run?.id === run.id && artifact.workflow_run.head_sha === run.head_sha
    && artifact.workflow_run.repository_id === repoId && artifact.workflow_run.head_repository_id === repoId
    && Date.parse(artifact.created_at) >= Date.parse(run.run_started_at), "Artifact provenance mismatch");
  if (run.event === "push") assert.equal(commit.sha, run.head_sha);
  else assert.deepEqual(commit.parents.map(p => p.sha), [run.pull_requests[0].base.sha, run.head_sha],
    "Expected the tested merge of this PR onto its recorded base");
}

function checkRecord(bytes, record) {
  assert(bytes.length === record.bytes && sha256(bytes) === record.sha256, "Content mismatch for " + record.path);
}

export function verifyReceipts(files) {
  const archive = files.get(archiveName), receipt = files.get("build-receipt.json");
  const build = JSON.parse(receipt), checked = JSON.parse(files.get("acceptance-receipt.json"));
  for (const record of [build, checked]) {
    assert(record.schemaVersion === 1 && record.packageName === packageName && record.version === version
      && record.qualificationScope === "operational_decisions" && record.candidateTools === 108
      && record.candidateAnalyzers === 38, "Unexpected operational release identity");
    assert.deepEqual(record.archive, { file: archiveName, bytes: archive.length, sha256: sha256(archive) });
  }
  assert.equal(checked.buildReceiptSha256, sha256(receipt));
  assert.equal(files.get("SHA256SUMS").toString(), sha256(archive) + "  " + archiveName + "\n"
    + sha256(receipt) + "  build-receipt.json\n");
  assert(checked.operationalDistribution === "PASS" && checked.tag === tag && checked.releaseUrl === releaseUrl
    && checked.archiveFiles === expectedFiles.length && checked.reproducibleArchive === true
    && checked.reproducibleBuildReceipt === true && checked.licensesVerified === true && checked.npxOffline === true
    && checked.credentialFreeExample === true && checked.dependencyFreeRuntime === true
    && checked.provenance.liveSdkInputs === 0 && checked.provenance.testInputs === 0
    && checked.provenance.developmentRuntimeInputs === 0 && checked.matrix.primary.passed === 38
    && checked.matrix.counterexamples.passed === 30 && checked.matrix.fullResultModeParity === true
    && checked.matrix.canonicalByteLimit === 20000 && checked.operatorExamples.passed === 108
    && checked.operatorExamples.producerImports === 60 && checked.operatorExamples.mappedExports === 60
    && checked.operatorExamples.completeResultReplay === true && checked.operatorExamples.unexpectedProviderReads === 0,
  "Incomplete package acceptance");
  assert.equal(checked.retiredCommandsRejected, 9);
  assert.deepEqual(checked.npxConsumer, { version, published: false, offline: true, demo: true, wizard: true,
    isolation: true, refreshPolicy: true });
  assert.deepEqual(checked.schemaParity, { local: 38, provider: 108 });
  assert.deepEqual(build.files.map(f => f.path).sort(), expectedFiles);
  assert.deepEqual(checked.fixtures.map(f => f.path).sort(), ["alternate-sources", "cases", "counterexamples", "sources"]
    .map(name => "evidence/operational-decisions/" + name + ".json"));
  const paths = new Set(build.sourceInputs.map(f => f.path));
  assert.equal(paths.size, build.sourceInputs.length, "Duplicate source input");
  for (const path of ["packages/runtime/bin/release.mjs", "scripts/build-experimental.mjs", "pnpm-lock.yaml",
    "catalog/inventory.json", "package.json", "LICENSE", "packages/runtime/examples/investigation.json",
    "docs/experimental-package-readme.md", "packages/runtime/examples/refunds.source.json",
    ...Object.keys(build.metafile.inputs)]) assert(paths.has(path), "Missing source input " + path);
  const tracked = new Set(git("ls-files", "-z").split("\0"));
  for (const record of [...build.sourceInputs, ...checked.fixtures]) {
    containedPath(root, record.path);
    if (record.path.startsWith("node_modules/")) continue; // Verified in the frozen Linux build.
    assert(tracked.has(record.path), "Untracked source input");
    checkRecord(source(record.path), record);
  }
  return build;
}

function unpack(zip, artifact, sha) {
  assert(zip.length === artifact.size_in_bytes && "sha256:" + sha256(zip) === artifact.digest,
    "Actions artifact digest mismatch");
  const temp = mkdtempSync(join(tmpdir(), "hugr-stable-"));
  try {
    const path = join(temp, "artifact.zip");
    writeFileSync(path, zip);
    assert.deepEqual(command("unzip", ["-Z1", path]).toString().trimEnd().split("\n").sort(), [...artifactFiles].sort());
    const files = new Map(artifactFiles.map(name => [name, command("unzip", ["-p", path, name])]));
    const build = verifyReceipts(files);
    const tar = (...args) => command("tar", args, files.get(archiveName));
    checkArchiveListing(tar("-tzf", "-").toString(), tar("-tvzf", "-").toString());
    for (const file of build.files) {
      const bytes = tar("-xOzf", "-", "package/" + file.path);
      checkRecord(bytes, file);
      if (file.path === "package.json") checkManifest(JSON.parse(bytes));
    }
    for (const name of examples) files.set(name, command("git", ["show", sha + ":packages/runtime/examples/" + name]));
    return files;
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

function verifyRelease(release, metadata, files, draft) {
  assert(positive(release.id) && release.draft === draft && release.prerelease === metadata.prerelease
    && release.tag_name === tag && release.target_commitish === metadata.target_commitish
    && release.name === metadata.name && release.body === metadata.body, "Release metadata mismatch");
  assert.deepEqual(release.assets.map(a => a.name).sort(), [...files.keys()].sort());
  for (const asset of release.assets) {
    const bytes = files.get(asset.name);
    assert(asset.state === "uploaded" && asset.size === bytes.length && asset.digest === "sha256:" + sha256(bytes),
      "Release asset mismatch for " + asset.name);
  }
}

async function latestStable(api) {
  const latest = await api.json("/releases/latest");
  assert(positive(latest.id) && latest.prerelease === false && latest.draft === false
    && typeof latest.tag_name === "string" && latest.tag_name.length > 0, "Expected a published stable release");
  return { id: latest.id, tag: latest.tag_name };
}

async function preflight(api, run, tree) {
  const main = (await api.json("/git/ref/heads/main")).object.sha;
  if (run.event === "push") assert.equal(main, run.head_sha, "main advanced");
  else {
    const [pr] = run.pull_requests;
    assert(positive(pr.number), "Missing pull request number");
    const current = await api.json("/pulls/" + pr.number);
    assert(current.base.ref === "main" && current.head.repo?.id === repoId && current.head.sha === run.head_sha
      && (current.state === "open" || current.merged === true), "Pull request changed or closed without merge");
    if (main !== pr.base.sha)
      assert.equal((await api.json("/git/commits/" + main)).tree.sha, tree, "main diverged from tested tree");
  }
  assert.equal(await api.json("/git/ref/tags/" + tag, { missing: true }), null, "Tag already exists");
}

export async function promote(api, run, tree, files, body, publish) {
  const policy = releasePolicy(version);
  assert.deepEqual([...files.keys()].sort(), [...artifactFiles, ...examples].sort());
  await preflight(api, run, tree);
  const releases = await api.json("/releases?per_page=100");
  assert(releases.length < 100 && !releases.some(r => r.tag_name === tag), "Release exists or listing incomplete");
  const previous = policy.prerelease ? await latestStable(api) : null;
  if (!publish) return "dry-run";
  const metadata = { tag_name: tag, target_commitish: run.head_sha, name: "HuGR MCP " + version,
    prerelease: policy.prerelease, body };
  const draft = await api.json("/releases", { method: "POST", body: { ...metadata, draft: true, make_latest: "false" } });
  verifyRelease(draft, metadata, new Map(), true);
  for (const [name, bytes] of files) await api.upload(draft.id, name, bytes);
  const path = "/releases/" + draft.id;
  await preflight(api, run, tree);
  if (previous) assert.deepEqual(await latestStable(api), previous, "Latest stable release changed before publication");
  const uploaded = await api.json(path);
  assert.equal(uploaded.id, draft.id, "Draft ID mismatch");
  verifyRelease(uploaded, metadata, files, true);
  const published = await api.json(path, { method: "PATCH", body: { draft: false, ...policy } });
  assert.equal(published.id, draft.id, "Published ID mismatch");
  verifyRelease(published, metadata, files, false);
  assert.equal((await api.json("/git/ref/tags/" + tag)).object.sha, run.head_sha);
  assert.deepEqual(await latestStable(api), previous ?? { id: draft.id, tag }, "Latest stable release mismatch");
  return "published";
}

async function main(request) {
  const policy = releasePolicy(version);
  assert.equal(tag, "v" + version);
  assert.equal(archiveName, "hugr-mcp-" + version + ".tgz");
  assert.equal(releaseUrl, url + "/releases/download/" + tag + "/" + archiveName);
  assert.equal(git("rev-parse", "HEAD"), request.sha);
  assert.equal(git("status", "--porcelain"), "", "Require a clean checkout");
  const tree = git("rev-parse", "HEAD^{tree}");
  const api = githubClient(repo, command("gh", ["auth", "token", "--hostname", "github.com"]).toString().trim());
  const path = "/actions/runs/" + request.id;
  const run = await api.json(path);
  verifyRun(run, request);
  const result = await api.json(path + "/attempts/" + run.run_attempt + "/jobs?per_page=100");
  assert.equal(result.jobs.length, result.total_count, "Incomplete Foundation job list");
  validateJobs(result.jobs, JSON.parse(source("catalog/inventory.json")));
  const { artifacts, total_count } = await api.json(path + "/artifacts?per_page=100");
  assert.equal(artifacts.length, total_count, "Incomplete artifact list");
  const matches = artifacts.filter(a => a.name.startsWith(prefix));
  assert.equal(matches.length, 1, "Expected one operational artifact");
  const artifact = matches[0], checkout = artifact.name.slice(prefix.length);
  assert.match(checkout, hex);
  verifyCheckout(run, artifact, await api.json("/git/commits/" + checkout), tree);
  const files = unpack(await api.binary("/actions/artifacts/" + artifact.id + "/zip"), artifact, request.sha);
  const notes = git("show", request.sha + ":docs/releases/" + tag + ".md");
  assert(notes.length > 100 && notes.includes(releaseUrl), "Missing release notes or archive URL");
  const sums = [...files].map(([name, bytes]) => sha256(bytes) + "  " + name).join("\n");
  const body = notes + "\n\n### Linux verification\n\n"
    + "[Foundation " + run.id + "](" + url + "/actions/runs/" + run.id + "), attempt " + run.run_attempt
    + " tested checkout `" + checkout + "` with the same tree as [the release commit](" + url + "/commit/" + request.sha
    + ").\n\n### SHA-256\n\n```text\n" + sums + "\n```";
  const status = await promote(api, run, tree, files, body, request.publish);
  console.log(JSON.stringify({ status, tag, ...policy, source: request.sha, tree, checkout, run: run.id,
    attempt: run.run_attempt, artifact: artifact.id, digest: artifact.digest }));
  console.log(sums);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(options(process.argv.slice(2))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
