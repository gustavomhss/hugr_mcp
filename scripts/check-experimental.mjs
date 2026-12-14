#!/usr/bin/env node
// Accept only the separately packaged operational tools. All observations
// below reuse local fixtures; this gate makes no live-account or utility claim.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { isBuiltin } from "node:module";
import { lstat, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { archive as releaseUrl, tag, archiveName, packageName, version } from "../packages/runtime/bin/release.mjs";

import { studioInputs } from "../packages/runtime/studio/package-inputs.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const exec = promisify(execFile);
const bundlePath = "lib/local-decisions.mjs";
const launcherPath = `bin/${packageName}.mjs`;
const exampleSource = "packages/runtime/examples/refunds.source.json";
const readmeSource = "docs/experimental-package-readme.md";
export const expectedFiles = [
  "LICENSE", "README.md", "THIRD_PARTY_LICENSES.md", launcherPath,
  bundlePath, "lib/studio.html", "examples/refunds.source.json", "package.json",
].sort();
const thirdParty = new Set([
  "@modelcontextprotocol/sdk", "ajv", "ajv-formats", "fast-deep-equal",
  "fast-uri", "json-schema-traverse", "zod", "zod-to-json-schema",
]);
const runtimeSources = new Set([
  "server.ts", "registry.ts", "observation-tool.ts", "output-schema.ts",
  "result-text.ts", "summary-observations.ts", "unscored-evidence.ts",
  "candidates/operational-decisions.ts",
].map(path => "packages/runtime/src/" + path));
const providerSources = new Set([
  "composition/operators", "composition/analysis", "composition/analysis-collection", "composition/delivery-recovery", "composition/rollout-exposure", "composition/settlement-reconciliation",
  "composition/expanded", "composition/semantic", "composition/review", "composition/sets", "composition/hypotheses",
  "checkout-live", "composition/deep", "composition/v2", "composition/contracts", "composition/planner", "composition/catalog", "composition/index", "query-history",
  "coincidence",
  "recipes",
  "recipe-checkout",
  "recipe-payments",
  "recipe-focus",
  "recipe-focus-live",
  "recipe-policy",
  "recipe-sources",
  "candidates/01-data/index",
  "candidates/01-data/adapters",
  "candidates/01-data/cohort",
  "candidates/01-data/composer",
  "candidates/01-data/json",
  "candidates/02-delivery/index",
  "candidates/02-delivery/core",
  "candidates/02-delivery/focus",
  "candidates/02-delivery/transport",
  "candidates/03-commerce/index",
  "candidates/03-commerce/core",
  "candidates/03-commerce/reads",
  "candidates/03-commerce/exports",

  "aws-metrics", "aws-records", "cloudflare", "stripe", "vercel", "pagerduty",
  "sentry", "sentry.pagination", "supabase", "session", "transport", "files", "history", "evidence", "artifacts",
  "refresh", "isolation", "investigations", "investigation-signals", "investigation-billing", "investigation-review",
  "revenue", "revenue-collector", "revenue-decisions",
  "release-intelligence", "release-collection", "release-mcp", "ops-mcp",
  "tasks/index", "tasks/bind", "tasks/aws-metrics", "tasks/aws-records", "tasks/cloudflare",
  "tasks/pagerduty", "tasks/sentry", "tasks/stripe", "tasks/supabase", "tasks/vercel",
].map(name => "packages/runtime/providers/" + name + ".mjs"));
const entrySources = new Set([
  "packages/runtime/studio/model.mjs", "packages/runtime/studio/server.mjs",
  "packages/runtime/studio/questions.mjs", "packages/runtime/studio/profiles.mjs", "packages/runtime/studio/discovery.mjs",
  "packages/runtime/bin/query-commands.mjs",
  "packages/runtime/bin/configure.mjs",
  "packages/runtime/bin/configure-search.mjs",
  "packages/runtime/bin/configure-investigations.mjs",
  "packages/runtime/examples/delivery-recovery.json", "packages/runtime/examples/rollout-exposure.json", "packages/runtime/examples/settlement-reconciliation.json",
  "packages/runtime/examples/investigation.json",
  "packages/runtime/examples/release-intelligence.json",
  "catalog/release-intelligence.json",
  "catalog/ops-intelligence.json",
  "packages/runtime/examples/ops-intelligence.json",
  ...["01","04","10","11","12"].flatMap(id=>["analyze","collect"].map(file=>`packages/runtime/experiments/ops-${id}/${file}.mjs`)),
  "packages/runtime/bin/release.mjs",
  "packages/runtime/bin/local-decisions-main.mjs",
  "packages/runtime/bin/local-decisions-bundle.mjs",
]);
const sharedSources = new Set([
  "aws", "degraded", "envelope", "index", "memory", "observation", "onset", "qualification", "schema", "skill",
].map(name => "packages/shared/src/protocol/" + name + ".ts"));
const sha256 = value => createHash("sha256").update(value).digest("hex");

export function containedPath(base, path) {
  assert.equal(typeof path, "string", "File paths must be strings");
  assert(path.length > 0 && !path.includes("\\") && !path.includes("\0") && !isAbsolute(path),
    "Expected a relative POSIX path");
  assert(!path.split("/").some(part => part === "" || part === "." || part === ".."), "Unsafe path");
  const full = resolve(base, path);
  assert(full.startsWith(resolve(base) + sep), "Path escapes its root");
  return full;
}

async function regularBytes(base, path) {
  const full = containedPath(base, path);
  const info = await lstat(full);
  assert(info.isFile() && !info.isSymbolicLink(), "Expected a regular file: " + path);
  assert.equal(await realpath(full), full, "Symlinked ancestor: " + path);
  return readFile(full);
}

async function sourceBytes(path) {
  const full = containedPath(root, path);
  const actual = await realpath(full);
  assert(actual.startsWith(resolve(root) + sep), "Source input escapes the checkout");
  assert((await stat(actual)).isFile(), "Expected a source file");
  return readFile(actual);
}

async function filesUnder(base, at = "") {
  const files = [];
  for (const entry of await readdir(join(base, at), { withFileTypes: true })) {
    const path = at ? at + "/" + entry.name : entry.name;
    assert(!entry.isSymbolicLink(), "Archive must not contain symlinks");
    if (entry.isDirectory()) files.push(...await filesUnder(base, path));
    else { assert(entry.isFile(), "Archive must contain only regular files"); files.push(path); }
  }
  return files.sort();
}

export function checkArchiveListing(listing, metadata) {
  const entries = listing.trim().split("\n");
  assert.equal(new Set(entries).size, entries.length, "Duplicate archive entry");
  const directories = new Set(["package"]);
  for (const file of expectedFiles) {
    let directory = dirname("package/" + file);
    while (directory !== ".") { directories.add(directory); directory = dirname(directory); }
  }
  const files = [];
  for (const entry of entries) {
    assert.match(entry, /^[A-Za-z0-9._/-]+$/, "Portable archive names required");
    const directory = entry.endsWith("/");
    const path = directory ? entry.slice(0, -1) : entry;
    containedPath("/archive", path);
    if (directory) assert(directories.has(path), "Unexpected archive directory");
    else {
      assert(path.startsWith("package/"), "Archive root must be package/");
      files.push(path.slice(8));
    }
  }
  assert.deepEqual(files.sort(), expectedFiles, "Archive file allowlist");
  const records = metadata.trim().split("\n");
  assert.equal(records.length, entries.length, "One metadata record per archive entry");
  const names = [];
  for (const line of records) {
    const name = line.trim().split(/\s+/).at(-1);
    names.push(name);
    assert(entries.includes(name), "Unexpected verbose archive entry");
    const mode = name.endsWith("/") ? "drwxr-xr-x"
      : name === "package/" + launcherPath ? "-rwxr-xr-x" : "-rw-r--r--";
    assert.equal(line.slice(0, 10), mode, "Only declared regular files and safe modes are allowed");
  }
  assert.deepEqual(names.sort(), [...entries].sort(), "Archive metadata identity");
}

export function checkManifest(manifest) {
  assert.equal(manifest.name, packageName);
  assert.equal(manifest.version, version);
  assert.equal(manifest.private, false);
  assert.deepEqual(manifest.repository, { type: "git", url: "git+https://github.com/gustavomhss/hugr_mcp.git" });
  assert.equal(manifest.homepage, "https://github.com/gustavomhss/hugr_mcp");
  assert.equal(manifest.license, "MIT");
  assert.equal(manifest.type, "module");
  assert.deepEqual(manifest.engines, { node: ">=22.12.0" });
  assert.deepEqual(manifest.bin, { [packageName]: launcherPath });
  assert.deepEqual([...manifest.files].sort(), expectedFiles.filter(path => path !== "package.json"));
  for (const key of [
    "dependencies", "devDependencies", "peerDependencies", "optionalDependencies",
    "bundledDependencies", "bundleDependencies", "scripts",
  ]) assert(!Object.hasOwn(manifest, key), "Portable manifest must omit " + key);
}

export function checkProjectInput(path, decisions) {
  containedPath(root, path);
  assert(!/(?:^|\/)(?:tests?|__tests__|fixtures|benchmarks|captures)(?:\/|$)|\.(?:test|examples|tasks)\.|preload/.test(path),
    "Test or capture input in shipped bundle");
  assert(entrySources.has(path) || runtimeSources.has(path) || providerSources.has(path)
    || decisions.has(path) || sharedSources.has(path),
  "Unreviewed source in experimental bundle: " + path);
}

function dependencyRoot(path) {
  const parts = path.split("/");
  const index = parts.lastIndexOf("node_modules");
  if (index < 0) return null;
  const length = parts[index + 1]?.startsWith("@") ? 2 : 1;
  assert(parts.length > index + length + 1, "Invalid dependency input");
  return parts.slice(0, index + length + 1).join("/");
}

function dependencyName(directory) {
  const parts = directory.split("/");
  const index = parts.lastIndexOf("node_modules");
  const name = parts.slice(index + 1).join("/");
  assert(thirdParty.has(name), "Unreviewed dependency path");
  const prefix = parts.slice(0, index + 1).join("/");
  assert(prefix === "node_modules" || /^node_modules\/\.pnpm\/[^/]+\/node_modules$/.test(prefix),
    "Unexpected dependency layout");
  return name;
}

async function checkProvenance(receipt, packageRoot, cases) {
  assert.equal(receipt.schemaVersion, 1);
  assert.equal(receipt.packageName, packageName);
  assert.equal(receipt.version, version);
  assert.equal(receipt.qualificationScope, "operational_decisions");
  assert.equal(receipt.candidateTools, 108);
  assert.equal(receipt.candidateAnalyzers, 38);
  for (const key of ["node", "npm", "esbuild"]) assert.equal(typeof receipt.toolchain?.[key], "string");
  assert.equal(receipt.toolchain.node.replace(/^v/, ""), process.versions.node, "Build/check Node toolchain parity");
  assert(Array.isArray(receipt.sourceInputs) && receipt.sourceInputs.length > 0, "Source provenance required");
  const sourcePaths = new Set();
  for (const input of receipt.sourceInputs) {
    containedPath(root, input.path);
    assert(!sourcePaths.has(input.path), "Duplicate source input");
    sourcePaths.add(input.path);
  }
  const permittedSources = new Set([
    ...studioInputs,
    "scripts/build-experimental.mjs", "package.json", "pnpm-lock.yaml", "LICENSE", readmeSource, exampleSource,
    "catalog/inventory.json",
  ]);
  for (const path of permittedSources) assert(sourcePaths.has(path), "Missing build provenance: " + path);
  const meta = receipt.metafile;
  assert(meta && Object.keys(meta.inputs ?? {}).length > 0, "Bundle metafile required");
  assert.deepEqual(Object.keys(meta.outputs ?? {}), [bundlePath], "Exactly one portable bundle");
  const output = meta.outputs[bundlePath];
  assert.equal(output.entryPoint, "packages/runtime/bin/local-decisions-bundle.mjs");
  assert(output.inputs["packages/runtime/bin/release.mjs"]?.bytesInOutput > 0, "Missing bundled release metadata");
  assert.equal(output.bytes, (await regularBytes(packageRoot, bundlePath)).length);
  const externals = [];
  for (const item of output.imports ?? []) {
    assert.equal(item.external, true, "No unresolved bundle chunks");
    assert(isBuiltin(item.path), "Only Node builtins may remain external");
    externals.push(item.path);
  }
  assert.deepEqual(receipt.externalImports, [...new Set(externals)].sort());
  const decisions = new Set(cases.map(({ id }) => {
    const [provider, name] = id.split("/");
    return "packages/" + provider + "/src/tools/tl_" + name + "/decision.ts";
  }));
  const includedPackages = new Set();
  const observedDecisions = [];
  for (const path of Object.keys(meta.inputs)) {
    containedPath(root, path);
    assert(sourcePaths.has(path), "Bundle input missing provenance");
    assert(!/(?:^|\/)(?:tests?|__tests__|fixtures|benchmarks|captures)(?:\/|$)|\.(?:test|examples|tasks)\.|preload/.test(path),
      "Test input in shipped bundle");
    if (!path.startsWith("node_modules/")) checkProjectInput(path, decisions);
    else {
      const owner = dependencyRoot(path);
      assert(owner, "Dependency ownership required");
      dependencyName(owner);
      assert(/\.(?:[cm]?js|json)$/.test(path), "Only dependency code/schema inputs may be bundled");
      assert(!/(?:^|\/)node_modules\/(?:\.pnpm\/)?(?:@aws-sdk(?:[\/+])|tsx(?:@|\/)|typescript(?:@|\/)|vitest(?:@|\/)|esbuild(?:@|\/))/.test(path),
        "Live SDK or development runtime in bundle");
      if (output.inputs?.[path]?.bytesInOutput > 0) includedPackages.add(owner);
    }
    permittedSources.add(path);
    if (decisions.has(path)) observedDecisions.push(path);
  }
  assert.deepEqual(observedDecisions.sort(), [...decisions].sort(), "Exactly the existing 38 analyzers");
  for (const path of [...providerSources, ...entrySources]) assert(Object.hasOwn(meta.inputs, path), "Missing runtime source: " + path);
  for (const path of Object.keys(output.inputs ?? {})) {
    containedPath(root, path);
    assert(Object.hasOwn(meta.inputs, path), "Unknown output provenance");
  }
  const actualPackages = new Map();
  for (const directory of includedPackages) {
    const name = dependencyName(directory);
    permittedSources.add(directory + "/package.json");
    const manifest = JSON.parse(await sourceBytes(directory + "/package.json"));
    assert.equal(manifest.name, name, "Dependency path and manifest identity");
    assert(!actualPackages.has(manifest.name), "Multiple bundled versions");
    assert(sourcePaths.has(directory + "/package.json"), "Dependency manifest provenance required");
    actualPackages.set(manifest.name, { directory, manifest });
  }
  assert(Array.isArray(receipt.bundledPackages), "Bundled license inventory required");
  assert.deepEqual(receipt.bundledPackages.map(pkg => pkg.name).sort(), [...actualPackages.keys()].sort());
  const notices = (await regularBytes(packageRoot, "THIRD_PARTY_LICENSES.md")).toString("utf8");
  for (const pkg of receipt.bundledPackages) {
    const actual = actualPackages.get(pkg.name);
    assert.equal(pkg.version, actual.manifest.version);
    assert.equal(pkg.license, actual.manifest.license);
    assert(Array.isArray(pkg.licenseFiles) && pkg.licenseFiles.length > 0, "Complete license text required");
    for (const license of pkg.licenseFiles) {
      containedPath(join(root, actual.directory), license.path);
      assert.match(license.path, /^(?:licen[sc]e|copying|notice)(?:\.[A-Za-z0-9._-]+)?$/i,
        "Only package license/notice files may enter license provenance");
      const path = actual.directory + "/" + license.path;
      permittedSources.add(path);
      assert(sourcePaths.has(path), "License provenance required");
      const bytes = await sourceBytes(path);
      assert(bytes.length > 0);
      assert.equal(sha256(bytes), license.sha256);
      assert(notices.includes(bytes.toString("utf8").trim()), "Complete dependency license must be shipped");
    }
  }
  assert.deepEqual([...sourcePaths].sort(), [...permittedSources].sort(), "Exact permitted provenance paths");
  for (const input of receipt.sourceInputs) {
    const bytes = await sourceBytes(input.path);
    assert.equal(bytes.length, input.bytes, input.path + " source bytes");
    assert.equal(sha256(bytes), input.sha256, input.path + " source digest");
  }
  return { bundleInputs: Object.keys(meta.inputs).length, bundledPackages: actualPackages.size,
    externalImports: receipt.externalImports, candidateAnalyzers: observedDecisions.length,
    developmentRuntimeInputs: 0, liveSdkInputs: 0, testInputs: 0 };
}

async function noDependencyDirectories(packageRoot) {
  for (let directory = join(packageRoot, "lib"); ; directory = dirname(directory)) {
    await assert.rejects(lstat(join(directory, "node_modules")), error => error.code === "ENOENT",
      "Runtime must not resolve a node_modules directory");
    if (directory === dirname(directory)) break;
  }
}

async function runSmoke(script, args, temporaryDirectory, { typescript = false, timeout = 60_000 } = {}) {
  const result = await exec(process.execPath, [
    ...(typescript ? ["--import", "tsx"] : []), join(root, "packages/runtime/test", script), ...args,
  ], {
    cwd: join(root, "packages/runtime"),
    env: { PATH: process.env.PATH ?? "", HOME: temporaryDirectory },
    timeout, maxBuffer: 4_000_000,
  });
  assert.equal(result.stderr, "", script + " diagnostics");
  assert(result.stdout.trim(), script + " receipt required");
  return result.stdout.trim().split("\n").map(line => JSON.parse(line));
}

async function checkNpx(temp, archive, schemas) {
  // Use a clean home, cache and cwd so neither developer credentials nor a
  // preinstalled package can satisfy the smoke test. No registry is needed.
  const cwd = await mkdtemp(join(temp, "npx consumer "));
  const env = {
    PATH: process.env.PATH ?? "", HOME: cwd, npm_config_cache: join(cwd, "cache"),
    npm_config_update_notifier: "false", npm_config_audit: "false", npm_config_fund: "false",
  };
  const run = async (args, stdin = "") => {
    const pending = exec("npx", [
      "--offline", "--yes", "--ignore-scripts", "--package=" + archive, packageName, ...args,
    ], { cwd, env, timeout: 45_000, maxBuffer: 4_000_000 });
    pending.child.stdin.end(stdin);
    return JSON.parse((await pending).stdout);
  };
  assert.deepEqual(await run(["--provider-schemas"]), schemas, "npx provider schema parity");
  const path = join(cwd, "selection.json");
  const config = await run(["--init", path], "demo\n\n");
  assert.deepEqual(config.mcpServers.hugr, {
    command: "npx",
    args: ["--yes", "--ignore-scripts", "--package=" + releaseUrl, packageName, "--providers", path],
  });
  const status = await run(["--preflight", path]);
  assert.equal(status.status, "configuration_valid");
  assert.equal(status.providerAccess, "not_checked");
  assert.deepEqual(status.sources.map(({ id, kind }) => [id, kind]), [["cloudflare/platform_incident_triage", "local"]]);
}

// Check runnable examples independently of the packaged README byte comparison.
export function checkReleaseDocs(markdown, { demo = false } = {}) {
  assert(markdown.includes("--package=" + releaseUrl), "Missing release URL");
  for (const [file] of markdown.matchAll(/hugr-mcp-[\w.+-]+\.tgz/g))
    assert.equal(file, archiveName, "Stale archive filename");
  for (const [, url] of markdown.matchAll(/--package=(https?:\/\/[^\s"'`]+)/g))
    assert.equal(url, releaseUrl, "Stale npx package URL");
  for (const [, ref] of markdown.matchAll(/github\.com\/gustavomhss\/hugr_mcp\/releases\/download\/([^/]+)\//g))
    assert.equal(ref, tag, "Stale release asset");
  if (!demo) return;
  const examples = [...markdown.matchAll(/^```json\r?\n([\s\S]*?)^```/gm)]
    .filter(([, block]) => block.includes('"mcpServers"') && block.includes('"--demo"'));
  assert(examples.length > 0, "Missing MCP demo");
  for (const [, block] of examples) assert.deepEqual(JSON.parse(block).mcpServers.hugr, {
    command: "npx", args: ["--yes", "--ignore-scripts", "--package=" + releaseUrl, packageName, "--demo"],
  });
}

export async function checkExperimental(directory) {
  const outDir = resolve(directory);
  let stage = "archive", archiveSha;
  const temp = await mkdtemp(join(tmpdir(), "hugr experimental check "));
  const env = { PATH: process.env.PATH ?? "", HOME: temp, npm_config_update_notifier: "false" };
  try {
    const outputInfo = await lstat(outDir);
    assert(outputInfo.isDirectory() && !outputInfo.isSymbolicLink(), "Build output must be a real directory");
    assert.equal(await realpath(outDir), outDir, "Output ancestors must not be symlinks");
    await assert.rejects(lstat(join(outDir, "acceptance-receipt.json")), error => error.code === "ENOENT",
      "Acceptance receipt already exists; use a fresh build directory");
    const archive = await regularBytes(outDir, archiveName);
    archiveSha = sha256(archive);
    const receiptBytes = await regularBytes(outDir, "build-receipt.json");
    const receipt = JSON.parse(receiptBytes);
    assert.deepEqual(receipt.archive, { file: archiveName, sha256: archiveSha, bytes: archive.length });
    const sums = (await regularBytes(outDir, "SHA256SUMS")).toString("utf8");
    assert.equal(sums, archiveSha + "  " + archiveName + "\n" + sha256(receiptBytes) + "  build-receipt.json\n",
      "Exact artifact and receipt checksums required");

    stage = "safe-extraction";
    const archiveFile = join(outDir, archiveName);
    const listing = await exec("tar", ["-tzf", archiveFile], { env, maxBuffer: 4_000_000 });
    const metadata = await exec("tar", ["-tvzf", archiveFile], { env, maxBuffer: 4_000_000 });
    assert.equal(listing.stderr, ""); assert.equal(metadata.stderr, "");
    checkArchiveListing(listing.stdout, metadata.stdout);
    const extracted = await exec("tar", ["-xzf", archiveFile, "--no-same-owner", "--same-permissions", "-C", temp],
      { env, maxBuffer: 4_000_000 });
    assert.equal(extracted.stderr, "");
    const packageRoot = join(temp, "package");
    assert(!packageRoot.startsWith(resolve(root) + sep), "Package must be outside checkout");
    assert.deepEqual(await filesUnder(packageRoot), expectedFiles);
    assert(Array.isArray(receipt.files));
    assert.deepEqual(receipt.files.map(file => file.path).sort(), expectedFiles);
    for (const item of receipt.files) {
      const bytes = await regularBytes(packageRoot, item.path);
      assert.equal(bytes.length, item.bytes);
      assert.equal(sha256(bytes), item.sha256);
      const mode = item.path === launcherPath ? 0o755 : 0o644;
      assert.equal((await stat(containedPath(packageRoot, item.path))).mode & 0o777, mode);
    }
    for (const [artifact, source] of [
      ["LICENSE", "LICENSE"], ["README.md", readmeSource], ["examples/refunds.source.json", exampleSource],
    ]) assert.deepEqual(await regularBytes(packageRoot, artifact), await sourceBytes(source), artifact + " source parity");
    checkManifest(JSON.parse(await regularBytes(packageRoot, "package.json")));
    await noDependencyDirectories(packageRoot);
    const cases = JSON.parse(await sourceBytes("evidence/operational-decisions/cases.json"));
    assert.equal(cases.length, 38); assert.equal(new Set(cases.map(item => item.id)).size, 38);
    const { tools: catalog } = JSON.parse(await sourceBytes("catalog/inventory.json"));
    assert.equal(catalog.length, 108); assert.equal(new Set(catalog.map(item => item.id)).size, 108);
    stage = "release-docs";
    for (const path of ["README.md", readmeSource, "docs/experimental-distribution.md"])
      checkReleaseDocs((await sourceBytes(path)).toString("utf8"), { demo: path !== "docs/experimental-distribution.md" });
    stage = "provenance";
    const provenance = await checkProvenance(receipt, packageRoot, cases);

    stage = "reproducible-build";
    const second = join(temp, "second-build");
    const build = await exec(process.execPath, [join(root, "scripts/build-experimental.mjs"), "--out-dir", second],
      { cwd: root, env, timeout: 60_000, maxBuffer: 4_000_000 });
    assert.equal(build.stderr, "");
    assert.deepEqual(await regularBytes(second, archiveName), archive, "Independent build must reproduce every archive byte");
    assert.deepEqual(await regularBytes(second, "build-receipt.json"), receiptBytes, "Reproduced provenance must be identical");
    assert.deepEqual(await regularBytes(second, "SHA256SUMS"), Buffer.from(sums));

    stage = "schemas";
    const launcher = join(packageRoot, launcherPath);
    const clean = { PATH: "", HOME: temp };
    for (const flag of ["--schemas", "--provider-schemas"]) {
      const expectedIds = (flag === "--schemas" ? cases : catalog).map(item => item.id).sort();
      const target = await exec(process.execPath, [launcher, flag],
        { cwd: temp, env: clean, timeout: 15_000, maxBuffer: 4_000_000 });
      const source = await exec(process.execPath, [join(root, "packages/runtime/bin/local-decisions.mjs"), flag],
        { cwd: temp, env: clean, timeout: 15_000, maxBuffer: 4_000_000 });
      assert.equal(target.stderr, ""); assert.equal(source.stderr, "");
      const schema = JSON.parse(target.stdout);
      assert.deepEqual(schema, JSON.parse(source.stdout), "Complete schema parity for " + flag);
      assert.deepEqual(schema.map(item => item.id).sort(), expectedIds);
      if (flag === "--provider-schemas") {
        stage = "npx-offline";
        await checkNpx(temp, archiveFile, schema);
        stage = "schemas";
      }
    }
    for (const args of [[], ["--unknown", "never_echo_this"]]) {
      await assert.rejects(exec(process.execPath, [launcher, ...args],
        { cwd: temp, env: clean, timeout: 15_000 }), error =>
        error.code === 1 && error.stdout === "" && !error.stderr.includes("never_echo_this"));
    }

    stage = "studio-consumer";
    const [studio, ...studioExtra] = await runSmoke("studio-package-smoke.mjs", [archiveFile], temp, { timeout: 120_000 });
    assert.equal(studioExtra.length, 0);
    assert.deepEqual(studio, { offlineInstall: true, npxStudio: true, sourceParity: true,
      missingCredentialsBlocked: true, simulatedChange: -17, reviewConsumed: true,
      persistedMcp: true, agentTemplates: 24, deepTemplates: 15, expandedTemplates: 8, semanticContracts: 7, reviewed: true, demand: true, fixedPlan: true, history: true });

    stage = "release-intelligence";
    const [releaseIntelligence,...releaseExtra] = await runSmoke("release-intelligence-smoke.mjs",[launcher],temp,{timeout:120_000});
    assert.equal(releaseExtra.length,0);
    assert.deepEqual(releaseIntelligence,{releaseIntelligence:4,packagedLauncher:true,sourceParity:true,schemas:true,
      modes:2,syntheticDemos:4,invalidArgumentRejection:true,credentialFreePreview:true,missingCredentialAbstention:true,
      liveAccountAcceptance:"NOT_RUN"});

    stage = "ops-intelligence";
    const [opsIntelligence,...opsExtra] = await runSmoke("ops-intelligence-smoke.mjs",[launcher],temp,{timeout:120_000});
    assert.equal(opsExtra.length,0);
    assert.deepEqual(opsIntelligence,{opsIntelligence:5,packagedLauncher:true,sourceParity:true,schemas:true,
      modes:2,syntheticDemos:5,invalidArgumentRejection:true,credentialFreePreview:true,missingCredentialAbstention:true,
      liveAccountAcceptance:"NOT_RUN"});

    stage = "npx-offline-stdio";
    const [consumer, ...extra] = await runSmoke("beta-smoke.mjs", ["--archive", archiveFile], temp, { timeout: 120_000 });
    assert.equal(extra.length, 0);
    assert.deepEqual(consumer, { version, published: false, offline: true, demo: true, wizard: true,
      isolation: true, refreshPolicy: true });

    stage = "local-matrix";
    const local = await runSmoke("local-decisions-smoke.mjs", ["--launcher", launcher], temp);
    const primary = local.filter(item => item.label === "primary" && Object.hasOwn(item, "passed"));
    const counterexamples = local.filter(item => item.label === "counterexample" && Object.hasOwn(item, "passed"));
    assert.deepEqual(primary, [{ label: "primary", tools: 38, modes: 2, passed: 38, invalidArguments: 76 }]);
    assert.deepEqual(counterexamples, [{ label: "counterexample", tools: 30, modes: 2, passed: 30, invalidArguments: 60 }]);
    assert.deepEqual(local.at(-1), { localFiles: 3, duplicateIdRejected: true });

    stage = "credential-free-example";
    const demo = await runSmoke("refund-status-smoke.mjs",
      ["--launcher", launcher, "--local-source", join(packageRoot, "examples/refunds.source.json")], temp);
    assert.equal(demo.length, 1); assert.equal(demo[0].localRefunds, true);

    stage = "simulated-provider";
    const provider = await runSmoke("refund-status-smoke.mjs", ["--launcher", launcher], temp);
    assert.equal(provider.length, 1); assert.equal(provider[0].simulatedRefunds, true);
    stage = "revenue-queries";
    const revenue = await runSmoke("revenue-smoke.mjs", [launcher], temp);
    assert.deepEqual(revenue, [{ revenueCandidates: 4, passed: 4, packagedLauncher: true, hostScopeLocked: true, mockProvider: true }]);
    stage = "preflight-and-replay";
    const history = await runSmoke("history-smoke.mjs", ["--launcher", launcher, "--commands-only"], temp,
      { typescript: true });
    assert.deepEqual(history, [{
      commandHistory: 1, preflight: true, collectOnce: true, replay: true, evidenceTemplates: true, crossProcess: true,
    }]);

    stage = "operator-examples";
    const examples = await runSmoke("provider-tasks.mjs", ["--all", "--launcher", launcher], temp,
      { typescript: true, timeout: 300_000 });
    assert.equal(examples.length, 108);
    assert.deepEqual(examples.map(item => item.id).sort(), catalog.map(item => item.id).sort());
    assert.equal(new Set(examples.map(item => item.simulatedTask)).size, 108);
    assert(examples.every(item => item.packagedLauncher === true));
    assert.equal(examples.filter(item => item.importedFields?.length).length, 60);

    const fixtures = await Promise.all(["cases", "counterexamples", "sources", "alternate-sources"].map(async name => {
      const path = "evidence/operational-decisions/" + name + ".json";
      const bytes = await sourceBytes(path);
      return { path, sha256: sha256(bytes), bytes: bytes.length };
    }));
    const result = {
      schemaVersion: 1, operationalDistribution: "PASS", packageName: receipt.packageName, version,
      studio, npxOffline: true, npxConsumer: consumer, releaseUrl, tag,
      qualificationScope: "operational_decisions", candidateTools: 108, candidateAnalyzers: 38,
      buildReceiptSha256: sha256(receiptBytes), archive: receipt.archive, archiveFiles: expectedFiles.length,
      reproducibleArchive: true, reproducibleBuildReceipt: true, licensesVerified: true, provenance,
      schemaParity: { local: 38, provider: 108 },
      matrix: { primary: primary[0], counterexamples: counterexamples[0], localFiles: 3,
        duplicateIdRejected: true, fullResultModeParity: true, canonicalByteLimit: 20000 },
      fixtures, credentialFreeExample: true, selectedSourceRejection: true, simulatedRefunds: true,
      releaseIntelligence, opsIntelligence, revenueCandidates: revenue[0], history: history[0], operatorExamples: { passed: 108, producerImports: 60, mappedExports: 60,
        completeResultReplay: true, unexpectedProviderReads: 0 },
      cwdIndependent: true, dependencyFreeRuntime: true, loaderEnvironmentCleared: true,
      runtimePathEmpty: true, fixturePreloadsBundled: true, liveAcceptance: "not_run", utility: "not_measured",
    };
    await writeFile(join(outDir, "acceptance-receipt.json"), JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
    console.log("HUGR_EXPERIMENTAL_DISTRIBUTION " + JSON.stringify(result));
    return result;
  } catch (error) {
    console.error("HUGR_EXPERIMENTAL_DISTRIBUTION_FAIL " + JSON.stringify({
      stage, archiveSha256: archiveSha ?? null, message: error instanceof Error ? error.message : String(error),
    }));
    throw error;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (!(args.length === 0 || (args.length === 2 && args[0] === "--dir" && isAbsolute(args[1])))) {
    console.error("Usage: node scripts/check-experimental.mjs [--dir ABSOLUTE_PATH]");
    process.exitCode = 1;
  } else {
    await checkExperimental(args[1] ?? join(root, "dist/experimental")).catch(() => { process.exitCode = 1; });
  }
}
