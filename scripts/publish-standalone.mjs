// Publication consumes a green main run's exact artifact. It never builds,
// invokes tools, moves a tag, replaces an asset or promotes a connected pilot.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile, mkdtemp, writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { planWorkspaces } from "./ci-workspaces.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const shaPattern = /^[a-f0-9]{40}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const receiptName = "release-receipt.json";
export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");
const requireThat = (condition, message) => { if (!condition) throw Error(message); };
const positive = value => Number.isSafeInteger(value) && value > 0;

export function validatePlan(plan) {
  requireThat(plan.schemaVersion === 1 && plan.repository === "gustavomhss/hugr_mcp"
    && plan.repositoryId === 1489383282 && plan.foundationWorkflowId === 446469641,
  "Unexpected publication repository or workflow");
  requireThat(/^\d+\.\d+\.\d+$/.test(plan.version) && plan.tag === "v" + plan.version
    && plan.prerelease === true && typeof plan.name === "string" && plan.name.length < 100
    && plan.notes === `docs/releases/${plan.tag}.md`, "Invalid preview release plan");
  const names = [`hugr-mcp-${plan.version}.tgz`, "build-receipt.json", "distribution-receipt.json", "SHA256SUMS"];
  requireThat(Array.isArray(plan.assets) && plan.assets.length === names.length
    && names.every(name => plan.assets.filter(asset => asset.name === name).length === 1)
    && plan.assets.every(asset => positive(asset.bytes) && asset.bytes < 2_000_000
      && digestPattern.test(asset.sha256)), "Invalid immutable asset plan");
  return plan;
}

export function validateRun(run, event, plan) {
  requireThat(event.action === "completed" && event.repository?.id === plan.repositoryId
    && event.repository.full_name === plan.repository && event.workflow_run?.id === run.id,
  "Untrusted workflow event");
  requireThat(positive(run.id) && run.name === "Foundation" && run.workflow_id === plan.foundationWorkflowId
    && run.path === ".github/workflows/foundation.yml" && run.event === "push"
    && run.head_branch === "main" && run.repository?.id === plan.repositoryId
    && run.head_repository?.id === plan.repositoryId && run.repository.full_name === plan.repository
    && run.head_repository.full_name === plan.repository && shaPattern.test(run.head_sha)
    && run.head_sha === event.workflow_run.head_sha && run.status === "completed"
    && run.conclusion === "success" && positive(run.run_attempt), "Foundation source is not accepted");
}

export function validateJobs(jobs, inventory) {
  const expected = ["Inventory and CI plan", "Kernel and shared protocol", "Standalone production install",
    "Standalone distribution artifact", "Experimental decision artifact", "Historical operational utility evidence", "Foundation gates",
    ...planWorkspaces(inventory).map(name => "Workspace / " + name)].sort();
  requireThat(JSON.stringify(jobs.map(job => job.name).sort()) === JSON.stringify(expected),
    "Foundation job coverage differs from the catalog");
  requireThat(jobs.every(job => job.status === "completed" && job.conclusion === "success"
    && job.labels?.some(label => /^ubuntu-/.test(label)) && job.steps?.length > 0
    && job.steps.every(step => step.status === "completed" && step.conclusion === "success")),
  "Foundation contains an unfinished, failed, skipped or non-Linux step");
}

export function validateArtifact(artifact, run, plan) {
  requireThat(positive(artifact.id) && artifact.name === "hugr-mcp-standalone-" + run.head_sha
    && artifact.expired === false && positive(artifact.size_in_bytes) && artifact.size_in_bytes < 2_000_000
    && /^sha256:[a-f0-9]{64}$/.test(artifact.digest) && artifact.workflow_run?.id === run.id
    && artifact.workflow_run.head_sha === run.head_sha && artifact.workflow_run.head_branch === "main"
    && artifact.workflow_run.repository_id === plan.repositoryId
    && artifact.workflow_run.head_repository_id === plan.repositoryId, "Artifact does not belong to the accepted run");
}

// Inspect the ZIP central directory before inflating. unzip only writes to
// stdout; no member name is used as a destination path. ZIP64 is unnecessary
// for this bounded artifact and is deliberately not accepted.
export function zipMembers(bytes, plan) {
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65_557) && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  requireThat(end >= 0 && bytes.readUInt32LE(end) === 0x06054b50
    && end + 22 + bytes.readUInt16LE(end + 20) === bytes.length,
    "Invalid artifact ZIP footer");
  requireThat(bytes.readUInt16LE(end + 4) === 0 && bytes.readUInt16LE(end + 6) === 0
    && bytes.readUInt16LE(end + 8) === plan.assets.length && bytes.readUInt16LE(end + 10) === plan.assets.length,
  "Unexpected artifact ZIP members");
  let offset = bytes.readUInt32LE(end + 16);
  const finish = offset + bytes.readUInt32LE(end + 12);
  requireThat(finish === end, "Invalid artifact ZIP directory");
  const names = [];
  for (let i = 0; i < plan.assets.length; i++) {
    requireThat(offset + 46 <= finish && bytes.readUInt32LE(offset) === 0x02014b50, "Invalid artifact ZIP entry");
    const length = bytes.readUInt16LE(offset + 28), extra = bytes.readUInt16LE(offset + 30), comment = bytes.readUInt16LE(offset + 32);
    const next = offset + 46 + length + extra + comment;
    requireThat(next <= finish, "Invalid artifact ZIP lengths");
    const name = bytes.subarray(offset + 46, offset + 46 + length).toString("utf8");
    const asset = plan.assets.find(asset => asset.name === name);
    const flags = bytes.readUInt16LE(offset + 8), method = bytes.readUInt16LE(offset + 10);
    const mode = bytes.readUInt32LE(offset + 38), kind = (mode >>> 16) & 0xf000;
    requireThat(asset && !names.includes(name) && (flags & 1) === 0 && [0, 8].includes(method)
      && [0, 0x8000].includes(kind) && (mode & 0x10) === 0
      && bytes.readUInt32LE(offset + 24) === asset.bytes
      && bytes.readUInt32LE(offset + 20) <= bytes.length, "Unsafe or unexpected artifact ZIP member");
    names.push(name); offset = next;
  }
  requireThat(offset === finish, "Trailing artifact ZIP directory data");
  return names;
}

export function validateFiles(files, plan) {
  requireThat(files.size === plan.assets.length, "Unexpected artifact file count");
  for (const asset of plan.assets) {
    const bytes = files.get(asset.name);
    requireThat(bytes?.length === asset.bytes && sha256(bytes) === asset.sha256, "Artifact file differs from approved bytes");
  }
  const build = JSON.parse(files.get("build-receipt.json"));
  const checked = JSON.parse(files.get("distribution-receipt.json"));
  const archive = plan.assets.find(asset => asset.name.endsWith(".tgz"));
  const expectedArchive = { file: archive.name, bytes: archive.bytes, sha256: archive.sha256 };
  const sameArchive = actual => actual?.file === expectedArchive.file && actual?.bytes === expectedArchive.bytes
    && actual?.sha256 === expectedArchive.sha256;
  requireThat(build.schemaVersion === 1 && build.packageName === "hugr-mcp" && build.version === plan.version
    && build.qualificationScope === "offline_snapshot" && build.qualifiedTools === 108
    && sameArchive(build.archive) && checked.schemaVersion === 1 && checked.distribution === "PASS"
    && sameArchive(checked.archive) && checked.buildReceiptSha256 === sha256(files.get("build-receipt.json"))
    && checked.reproducibleArchive && checked.archiveFiles === 7 && checked.sourceCatalogExact
    && checked.licensesVerified && checked.provenance?.liveSdkInputs === 0
    && checked.provenance?.developmentRuntimeInputs === 0, "Archive acceptance receipt does not match publication");
  const matrix = checked.matrix;
  requireThat(matrix?.standalone === "PASS" && matrix.qualified === 108 && matrix.invoked === 108
    && matrix.unscoredInvoked === 108 && matrix.unscoredDistinctionCases === 3 && matrix.textModes === 2
    && matrix.canonicalByteLimit === 20_000 && matrix.scoredEvidenceParity && matrix.unscoredEvidenceParity
    && matrix.dependencyFree && matrix.toolSelection?.toolSelection === "PASS", "Incomplete archive acceptance matrix");
  const sums = `${archive.sha256}  ${archive.name}\n${sha256(files.get("build-receipt.json"))}  build-receipt.json\n`;
  requireThat(files.get("SHA256SUMS").toString("utf8") === sums, "Checksum file does not match the deliverables");
  return { build, checked };
}

export async function unpackArtifact(bytes, artifact, plan, checkoutRoot) {
  requireThat(bytes.length === artifact.size_in_bytes && "sha256:" + sha256(bytes) === artifact.digest,
    "Downloaded artifact ZIP integrity mismatch");
  const names = zipMembers(bytes, plan), directory = await mkdtemp(join(tmpdir(), "hugr-publication-"));
  try {
    const zip = join(directory, "artifact.zip"); await writeFile(zip, bytes);
    const files = new Map(names.map(name => [name, execFileSync("unzip", ["-p", zip, name],
      { maxBuffer: 2_000_000, timeout: 15_000, stdio: ["ignore", "pipe", "pipe"] })]));
    const { build } = validateFiles(files, plan);
    for (const input of build.sourceInputs) {
      requireThat(typeof input.path === "string" && !input.path.startsWith("/") && !input.path.includes("\\")
        && !input.path.split("/").includes("..") && digestPattern.test(input.sha256), "Invalid build input path");
      if (input.path.split("/").includes("node_modules")) continue;
      const source = await readFile(join(checkoutRoot, input.path));
      requireThat(source.length === input.bytes && sha256(source) === input.sha256, "Published source differs from the build receipt");
    }
    const archiveName = plan.assets.find(asset => asset.name.endsWith(".tgz")).name;
    const archivePath = join(directory, archiveName); await writeFile(archivePath, files.get(archiveName));
    const catalog = execFileSync("tar", ["-xOzf", archivePath, "package/catalog/inventory.json"],
      { maxBuffer: 500_000, timeout: 15_000, stdio: ["ignore", "pipe", "pipe"] });
    requireThat(catalog.equals(await readFile(join(checkoutRoot, "catalog/inventory.json"))), "Packaged catalog differs from source");
    const inventory = JSON.parse(catalog);
    requireThat(inventory.tools.length === 108 && inventory.tools.every(tool => tool.status === "qualified"
      && tool.qualificationScope === "offline_snapshot"), "Unexpected published qualification scope");
    return files;
  } finally { await rm(directory, { recursive: true, force: true }); }
}

function publicLocation(url) {
  const parsed = new URL(url);
  requireThat(parsed.protocol === "https:" && !parsed.username && !parsed.password && !parsed.port
    && (parsed.hostname === "github.com" || parsed.hostname.endsWith(".githubusercontent.com")
      || parsed.hostname.endsWith(".blob.core.windows.net") || parsed.hostname.endsWith(".s3.amazonaws.com")),
  "Unexpected GitHub download redirect");
  return parsed.href;
}

export function githubClient(repository, token, fetcher = fetch) {
  const prefix = "/repos/" + repository;
  async function request(url, options, limit = 2_000_000) {
    let response;
    try { response = await fetcher(url, { ...options, redirect: "manual", signal: AbortSignal.timeout(30_000) }); }
    catch { throw Error("GitHub network request failed"); }
    if (response.status >= 300 && response.status < 400) return { response };
    const chunks = []; let size = 0;
    requireThat(Number(response.headers.get("content-length") ?? 0) <= limit, "GitHub response exceeds size limit");
    for await (const chunk of response.body ?? []) {
      size += chunk.length;
      requireThat(size <= limit, "GitHub response exceeds size limit"); chunks.push(Buffer.from(chunk));
    }
    return { response, bytes: Buffer.concat(chunks) };
  }
  const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  async function binary(pathOrUrl, authenticated = true) {
    let url = authenticated ? "https://api.github.com" + prefix + pathOrUrl : publicLocation(pathOrUrl);
    let auth = authenticated;
    // Actions artifacts negotiate an API redirect; release assets negotiate binary data.
    const accept = /^\/actions\/artifacts\/[1-9]\d*\/zip$/.test(pathOrUrl)
      ? headers.Accept : "application/octet-stream";
    for (let redirects = 0; redirects <= 3; redirects++) {
      const { response, bytes } = await request(url, { headers: auth ? { ...headers, Accept: accept } : {} });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        url = publicLocation(response.headers.get("location")); auth = false; continue;
      }
      requireThat(response.status === 200, "GitHub download failed with status " + response.status);
      return bytes;
    }
    throw Error("Too many GitHub download redirects");
  }
  return {
    async json(path, { method = "GET", body, missing = false } = {}) {
      requireThat((path === "" || path.startsWith("/")) && !path.includes("..")
        && ["GET", "POST", "PATCH"].includes(method), "Invalid GitHub operation");
      const { response, bytes } = await request("https://api.github.com" + prefix + path,
        { method, headers: { ...headers, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }, 4_000_000);
      if (missing && response.status === 404) return null;
      requireThat(response.status >= 200 && response.status < 300, "GitHub API failed with status " + response.status);
      return JSON.parse(bytes);
    },
    binary,
    async upload(releaseId, name, bytes) {
      requireThat(positive(releaseId) && /^[a-zA-Z0-9.-]+$/.test(name), "Invalid release upload destination");
      const { response, bytes: result } = await request(`https://uploads.github.com${prefix}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`,
        { method: "POST", headers: { ...headers, "Content-Type": "application/octet-stream", "Content-Length": String(bytes.length) }, body: bytes });
      requireThat(response.status === 201, "GitHub upload failed with status " + response.status);
      return JSON.parse(result);
    },
  };
}

async function list(api, path, key) {
  const values = [];
  for (let page = 1; page <= 10; page++) {
    const response = await api.json(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    const rows = key ? response[key] : response;
    requireThat(Array.isArray(rows), "Invalid GitHub collection"); values.push(...rows);
    if (rows.length < 100) return values;
  }
  throw Error("GitHub collection exceeds publication limit");
}

async function tagTarget(api, tag) {
  let ref = await api.json("/git/ref/tags/" + encodeURIComponent(tag), { missing: true });
  if (!ref) return null;
  for (let depth = 0; depth < 4; depth++) {
    requireThat(shaPattern.test(ref.object?.sha), "Invalid release tag target");
    if (ref.object.type === "commit") return ref.object.sha;
    requireThat(ref.object.type === "tag", "Invalid release tag type");
    ref = await api.json("/git/tags/" + ref.object.sha);
  }
  throw Error("Release tag nesting exceeds limit");
}

function validateAssetMetadata(asset, expected) {
  requireThat(asset?.name === expected.name && asset.state === "uploaded" && asset.size === expected.bytes
    && positive(asset.id) && (!asset.digest || asset.digest === "sha256:" + expected.sha256), "Release asset metadata differs");
}

async function assetBytes(api, asset, expected, publicUrl) {
  validateAssetMetadata(asset, expected);
  const bytes = await api.binary(publicUrl ?? "/releases/assets/" + asset.id, !publicUrl);
  requireThat(bytes.length === expected.bytes && sha256(bytes) === expected.sha256, "Release asset readback differs");
  return bytes;
}

export async function publicCatalogSmoke(files, plan) {
  const directory = await mkdtemp(join(tmpdir(), "hugr-public-download-"));
  try {
    const archiveName = plan.assets.find(asset => asset.name.endsWith(".tgz")).name;
    const archive = join(directory, archiveName); await writeFile(archive, files.get(archiveName));
    const build = JSON.parse(files.get("build-receipt.json"));
    const paths = execFileSync("tar", ["-tzf", archive], { maxBuffer: 20_000, timeout: 15_000 }).toString("utf8").trim().split("\n");
    requireThat(build.files.length === 7 && JSON.stringify(paths.sort()) === JSON.stringify(build.files.map(file => "package/" + file.path).sort()),
      "Public package member list differs");
    for (const file of build.files) {
      requireThat(typeof file.path === "string" && !file.path.startsWith("/") && !file.path.includes("\\")
        && !file.path.split("/").includes(".."), "Invalid public package path");
      const bytes = execFileSync("tar", ["-xOzf", archive, "package/" + file.path], { maxBuffer: 4_000_000, timeout: 15_000 });
      requireThat(bytes.length === file.bytes && sha256(bytes) === file.sha256, "Public package member integrity mismatch");
      const destination = join(directory, "package", file.path);
      await mkdir(dirname(destination), { recursive: true }); await writeFile(destination, bytes);
    }
    const catalog = JSON.parse(execFileSync(process.execPath, [join(directory, "package/bin/hugr-mcp.mjs"), "--catalog"],
      { cwd: directory, env: { TMPDIR: directory, LANG: "C.UTF-8" }, timeout: 15_000, maxBuffer: 500_000, stdio: ["ignore", "pipe", "pipe"] }));
    requireThat(catalog.qualified?.length === 108 && catalog.importedCandidates === 0, "Public package catalog smoke failed");
    return { qualified: 108, importedCandidates: 0, toolInvocations: 0 };
  } finally { await rm(directory, { recursive: true, force: true }); }
}

const publicationBody = (notes, plan, run) => notes
  + `\n\n## Publication evidence\n\nSource: [${run.head_sha}](https://github.com/${plan.repository}/commit/${run.head_sha}). `
  + `Foundation: [${run.id}](https://github.com/${plan.repository}/actions/runs/${run.id}), attempt ${run.run_attempt}. `
  + `The attached ${receiptName} binds these exact assets to that run and source tree.\n`;

async function verifyReleased(api, release, plan, smoke) {
  requireThat(!release.draft && release.prerelease === plan.prerelease && release.tag_name === plan.tag
    && release.name === plan.name && shaPattern.test(release.target_commitish), "Existing release metadata conflicts");
  requireThat(await tagTarget(api, plan.tag) === release.target_commitish, "Existing release tag moved");
  const expectedNames = [...plan.assets.map(asset => asset.name), receiptName].sort();
  requireThat(JSON.stringify(release.assets.map(asset => asset.name).sort()) === JSON.stringify(expectedNames), "Existing release asset set differs");
  const files = new Map();
  for (const expected of plan.assets) {
    files.set(expected.name, await assetBytes(api, release.assets.find(asset => asset.name === expected.name), expected,
      `https://github.com/${plan.repository}/releases/download/${plan.tag}/${expected.name}`));
  }
  const meta = release.assets.find(asset => asset.name === receiptName);
  requireThat(meta?.state === "uploaded" && positive(meta.id) && meta.size > 0 && meta.size < 20_000, "Missing publication receipt");
  const bytes = await api.binary(`https://github.com/${plan.repository}/releases/download/${plan.tag}/${receiptName}`, false);
  requireThat(bytes.length === meta.size && (!meta.digest || meta.digest === "sha256:" + sha256(bytes)), "Publication receipt readback differs");
  const receipt = JSON.parse(bytes);
  requireThat(receipt.schemaVersion === 1 && receipt.repository === plan.repository && receipt.tag === plan.tag
    && receipt.sourceCommit === release.target_commitish && shaPattern.test(receipt.sourceTree)
    && receipt.qualificationScope === "offline_snapshot" && receipt.qualifiedTools === 108
    && JSON.stringify(receipt.assets) === JSON.stringify(plan.assets) && positive(receipt.foundationRunId)
    && positive(receipt.foundationAttempt) && positive(receipt.artifactId)
    && /^sha256:[a-f0-9]{64}$/.test(receipt.artifactDigest), "Publication receipt does not bind the release");
  const sourceRun = await api.json(`/actions/runs/${receipt.foundationRunId}/attempts/${receipt.foundationAttempt}`, { missing: true });
  if (sourceRun) {
    validateRun(sourceRun, { action: "completed", repository: { id: plan.repositoryId, full_name: plan.repository },
      workflow_run: { id: receipt.foundationRunId, head_sha: receipt.sourceCommit } }, plan);
    requireThat(sourceRun.run_attempt === receipt.foundationAttempt, "Publication Foundation attempt differs");
  }
  const commit = await api.json("/git/commits/" + receipt.sourceCommit);
  requireThat(commit.tree?.sha === receipt.sourceTree, "Publication source tree differs");
  const notesFile = await api.json(`/contents/${plan.notes}?ref=${receipt.sourceCommit}`);
  requireThat(notesFile.type === "file" && notesFile.encoding === "base64"
    && positive(notesFile.size) && notesFile.size < 50_000, "Publication notes are unavailable");
  const notesBytes = Buffer.from(notesFile.content, "base64"), notes = notesBytes.toString("utf8");
  requireThat(notesBytes.length === notesFile.size && Buffer.from(notes).equals(notesBytes)
    && release.body === publicationBody(notes, plan, { head_sha: receipt.sourceCommit,
      id: receipt.foundationRunId, run_attempt: receipt.foundationAttempt }), "Published notes differ from accepted source");
  const catalog = await smoke(files, plan);
  return { status: "already_published", tag: plan.tag, sourceCommit: receipt.sourceCommit, url: release.html_url, publicCatalog: catalog,
    sourceRunMetadata: sourceRun ? "verified" : "unavailable_retained_receipt" };
}

export async function publish({ api, event, plan, inventory, notes, checkoutRoot, unpack = unpackArtifact, smoke = publicCatalogSmoke }) {
  validatePlan(plan);
  const run = await api.json("/actions/runs/" + event.workflow_run?.id); validateRun(run, event, plan);
  let release = await api.json("/releases/tags/" + encodeURIComponent(plan.tag), { missing: true });
  if (!release) {
    const matches = (await list(api, "/releases")).filter(item => item.tag_name === plan.tag);
    requireThat(matches.length <= 1, "Multiple releases use the planned tag"); release = matches[0];
  }
  // Future main pushes need not reproduce a version that is already public.
  // Validate its original tag and public bytes, and perform no writes.
  if (release && !release.draft) return verifyReleased(api, release, plan, smoke);

  const repository = await api.json("");
  requireThat(repository.id === plan.repositoryId && repository.private === false && repository.default_branch === "main", "Publication requires the expected public repository");
  const currentMain = await api.json("/git/ref/heads/main");
  requireThat(currentMain.object?.sha === run.head_sha, "Main advanced; wait for its accepted Foundation run");
  validateJobs(await list(api, `/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs`, "jobs"), inventory);
  const artifacts = (await list(api, `/actions/runs/${run.id}/artifacts`, "artifacts"))
    .filter(item => item.name === "hugr-mcp-standalone-" + run.head_sha);
  requireThat(artifacts.length === 1, "Expected exactly one standalone artifact");
  const artifact = artifacts[0]; validateArtifact(artifact, run, plan);
  const files = await unpack(await api.binary(`/actions/artifacts/${artifact.id}/zip`), artifact, plan, checkoutRoot);
  const commit = await api.json("/git/commits/" + run.head_sha);
  requireThat(shaPattern.test(commit.tree?.sha), "Invalid accepted source tree");
  const provenance = jsonBytes({ schemaVersion: 1, repository: plan.repository, tag: plan.tag,
    sourceCommit: run.head_sha, sourceTree: commit.tree.sha, foundationRunId: run.id,
    foundationAttempt: run.run_attempt, artifactId: artifact.id, artifactDigest: artifact.digest,
    qualificationScope: "offline_snapshot", qualifiedTools: 108, assets: plan.assets });
  files.set(receiptName, provenance);
  const target = await tagTarget(api, plan.tag);
  requireThat(target === null || target === run.head_sha, "Existing tag conflicts with accepted source");
  requireThat(typeof notes === "string" && notes.length > 100 && notes.length < 50_000, "Release notes missing or oversized");
  const body = publicationBody(notes, plan, run);
  if (release) {
    requireThat(release.draft && release.target_commitish === run.head_sha && release.tag_name === plan.tag
      && release.prerelease === plan.prerelease && release.body === body, "Existing draft belongs to another publication");
  } else {
    release = await api.json("/releases", { method: "POST", body: { tag_name: plan.tag,
      target_commitish: run.head_sha, name: plan.name, body, draft: true, prerelease: plan.prerelease, make_latest: "false" } });
  }
  requireThat(positive(release.id), "Invalid release identity");
  const existing = await list(api, `/releases/${release.id}/assets`);
  requireThat(new Set(existing.map(asset => asset.name)).size === existing.length
    && existing.every(asset => files.has(asset.name)), "Unexpected existing release assets");
  const verified = new Map();
  for (const asset of existing) {
    const bytes = files.get(asset.name);
    await assetBytes(api, asset, { name: asset.name, bytes: bytes.length, sha256: sha256(bytes) });
    verified.set(asset.name, asset);
  }
  for (const [name, bytes] of files) {
    const expected = { name, bytes: bytes.length, sha256: sha256(bytes) };
    if (!existing.some(asset => asset.name === name)) {
      const asset = await api.upload(release.id, name, bytes);
      await assetBytes(api, asset, expected);
      verified.set(name, asset);
    }
  }
  requireThat((await api.json("/git/ref/heads/main")).object?.sha === run.head_sha, "Main changed before publication");
  const finalTarget = await tagTarget(api, plan.tag);
  requireThat(finalTarget === null || finalTarget === run.head_sha, "Tag changed before publication");
  const finalDraft = await api.json(`/releases/${release.id}`);
  requireThat(finalDraft.draft && finalDraft.tag_name === plan.tag && finalDraft.target_commitish === run.head_sha
    && finalDraft.name === plan.name && finalDraft.prerelease === plan.prerelease && finalDraft.body === body
    && JSON.stringify(finalDraft.assets.map(asset => asset.name).sort()) === JSON.stringify([...files.keys()].sort()),
  "Final draft metadata or asset set changed");
  for (const asset of finalDraft.assets) {
    const bytes = files.get(asset.name);
    validateAssetMetadata(asset, { name: asset.name, bytes: bytes.length, sha256: sha256(bytes) });
    requireThat(asset.id === verified.get(asset.name).id, "An uploaded asset was replaced before publication");
  }
  release = await api.json(`/releases/${release.id}`, { method: "PATCH", body: { draft: false, make_latest: "false" } });
  const result = await verifyReleased(api, release, plan, smoke);
  return { ...result, status: "published" };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    requireThat(process.argv.length === 2 && process.env.GITHUB_EVENT_NAME === "workflow_run"
      && process.env.GITHUB_REPOSITORY === "gustavomhss/hugr_mcp" && process.env.GITHUB_TOKEN,
    "Publication requires the authorized workflow_run environment");
    const plan = validatePlan(JSON.parse(await readFile(join(root, "release/standalone.json"), "utf8")));
    const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, "utf8"));
    const result = await publish({ api: githubClient(plan.repository, process.env.GITHUB_TOKEN), event, plan,
      inventory: JSON.parse(await readFile(join(root, "catalog/inventory.json"), "utf8")),
      notes: await readFile(join(root, plan.notes), "utf8"), checkoutRoot: root });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error("Standalone publication failed: " + (error instanceof Error ? error.message : "unknown failure"));
    process.exitCode = 1;
  }
}
