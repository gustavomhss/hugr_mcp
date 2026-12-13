#!/usr/bin/env node
// Build a private, relocatable offline package. This command never publishes it.
import { build, version as esbuildVersion } from "esbuild";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { isBuiltin } from "node:module";
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const bundlePath = "packages/runtime/src/cli.mjs";
const readmePath = "docs/distribution-package-readme.md";
const allowedThirdParty = new Set([
  "@modelcontextprotocol/sdk", "ajv", "ajv-formats", "fast-deep-equal",
  "fast-uri", "json-schema-traverse", "zod", "zod-to-json-schema",
]);
const allowedHelpers = new Set([
  "packages/stripe/src/offline/snapshot-report.ts",
  "packages/aws-cloudwatch/src/offline/metric-math.ts",
  "packages/aws-lambda/src/offline/capacity.ts",
  "packages/aws-rds/src/tools/tl_db_cost_optimizer/assessment.ts",
]);
const allowedRuntimeFiles = new Set([
  "catalog.ts", "cli.ts", "qualified.ts", "registry.ts", "result-text.ts",
  "server.ts", "tool-selection.ts", "unscored-evidence.ts",
  "offline-session.ts", "output-schema.ts", "summary-observations.ts",
]);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const posix = path => path.split(sep).join("/");
const sorted = object => Array.isArray(object) ? object.map(sorted)
  : object !== null && typeof object === "object"
    ? Object.fromEntries(Object.keys(object).sort().map(key => [key, sorted(object[key])])) : object;
const json = object => JSON.stringify(sorted(object), null, 2) + "\n";

function sourcePath(path) {
  if (isAbsolute(path) || path.split(/[\\/]/).includes("..")) throw Error("Non-relative build input: " + path);
  return posix(path);
}

async function exists(path) {
  try { await lstat(path); return true; }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
}

async function fileRecord(base, path) {
  const fullPath = join(base, path);
  const stat = await lstat(fullPath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw Error("Expected a regular file: " + path);
  const bytes = await readFile(fullPath);
  return { path: posix(path), sha256: sha256(bytes), bytes: bytes.length, mode: stat.mode & 0o777 };
}

async function filesUnder(base, prefix = "") {
  const entries = await readdir(join(base, prefix), { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const path = posix(join(prefix, entry.name));
    if (entry.isSymbolicLink()) throw Error("Symlink in generated package: " + path);
    if (entry.isDirectory()) files.push(...await filesUnder(base, path));
    else if (entry.isFile()) files.push(path);
    else throw Error("Unexpected generated file type: " + path);
  }
  return files;
}

// Rebuild only a verified previous output; never delete arbitrary output folders.
async function verifyReplaceableOutput(output) {
  if (!await exists(output)) return;
  const stat = await lstat(output);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error("Output must be a real directory");
  const entries = (await readdir(output)).sort();
  if (entries.length === 0) return;
  const receipt = JSON.parse(await readFile(join(output, "build-receipt.json"), "utf8"));
  if (receipt.schemaVersion !== 1 || receipt.packageName !== "hugr-mcp"
    || !/^hugr-mcp-[0-9A-Za-z.+-]+\.tgz$/.test(receipt.archive?.file)
    || !Array.isArray(receipt.files)) throw Error("Output is not a prior standalone build");
  const hasDistributionReceipt = entries.includes("distribution-receipt.json");
  const expectedEntries = [receipt.archive.file, "package", "build-receipt.json", "SHA256SUMS",
    ...(hasDistributionReceipt ? ["distribution-receipt.json"] : [])].sort();
  if (JSON.stringify(entries) !== JSON.stringify(expectedEntries)) throw Error("Output contains unrelated files; choose a fresh --out-dir");
  const packageDir = join(output, "package");
  const packageStat = await lstat(packageDir);
  if (!packageStat.isDirectory() || packageStat.isSymbolicLink()) throw Error("Invalid previous package directory");
  const paths = await filesUnder(packageDir);
  if (JSON.stringify(paths) !== JSON.stringify(receipt.files.map(file => file.path).sort())) throw Error("Previous package file list changed");
  for (const file of receipt.files) {
    sourcePath(file.path);
    const current = await fileRecord(packageDir, file.path);
    if (current.sha256 !== file.sha256 || current.bytes !== file.bytes || current.mode !== file.mode) {
      throw Error("Previous output changed; choose a fresh --out-dir: " + file.path);
    }
  }
  const archive = await fileRecord(output, receipt.archive.file);
  if (archive.sha256 !== receipt.archive.sha256 || archive.bytes !== receipt.archive.bytes) throw Error("Previous archive changed; choose a fresh --out-dir");
  const buildReceiptSha256 = sha256(await readFile(join(output, "build-receipt.json")));
  const checksums = await readFile(join(output, "SHA256SUMS"), "utf8");
  const expectedChecksums = `${archive.sha256}  ${receipt.archive.file}\n${buildReceiptSha256}  build-receipt.json\n`;
  if (checksums !== expectedChecksums) throw Error("Previous checksum receipt changed; choose a fresh --out-dir");
  if (hasDistributionReceipt) {
    await fileRecord(output, "distribution-receipt.json");
    const proof = JSON.parse(await readFile(join(output, "distribution-receipt.json"), "utf8"));
    const matrix = proof.matrix;
    if (proof.schemaVersion !== 1 || proof.distribution !== "PASS"
      || proof.buildReceiptSha256 !== buildReceiptSha256
      || json(proof.archive) !== json(receipt.archive) || proof.archiveFiles !== receipt.files.length
      || ["reproducibleArchive", "sourceCatalogExact", "licensesVerified", "offlineNpmInstall", "npmBinWiring", "loaderEnvironmentCleared"].some(key => proof[key] !== true)
      || proof.provenance?.bundleInputs !== Object.keys(receipt.metafile.inputs).length
      || proof.provenance?.bundledPackages !== receipt.bundledPackages.length
      || json(proof.provenance?.externalImports) !== json(receipt.externalImports)
      || proof.provenance?.liveSdkInputs !== 0 || proof.provenance?.developmentRuntimeInputs !== 0
      || matrix?.standalone !== "PASS" || matrix.qualified !== receipt.qualifiedTools
      || matrix.invoked !== receipt.qualifiedTools || matrix.unscoredInvoked !== receipt.qualifiedTools
      || matrix.unscoredDistinctionCases !== 3 || matrix.textModes !== 2 || matrix.canonicalByteLimit !== 20_000
      || ["scoredEvidenceParity", "unscoredEvidenceParity", "cwdIndependent", "dependencyFree"].some(key => matrix[key] !== true)
      || matrix.productionDependenciesOnly !== false || matrix.excludedLiveSdkClients !== 0) {
      throw Error("Distribution receipt does not certify this build; choose a fresh --out-dir");
    }
  }
}

function assertProductionSource(path, inventory) {
  if (/(?:^|\/)(?:test|tests|__tests__)(?:\/|$)|\.test\./.test(path)) throw Error("Test input in distribution: " + path);
  if (path.startsWith("packages/shared/src/protocol/")) return;
  if (allowedHelpers.has(path)) return;
  if (path.startsWith("packages/runtime/src/")) {
    const name = path.slice("packages/runtime/src/".length);
    if (allowedRuntimeFiles.has(name)) return;
    if (/^candidates\/[a-z0-9-]+\.ts$/.test(name) &&
        !["candidates/rds-cost.ts", "candidates/rds-cost-evidence.ts", "candidates/incident-window.ts"].includes(name)) return;
  }
  const tool = inventory.tools.find(item => path.startsWith(item.path + "/"));
  if (tool?.status === "qualified" && tool.qualificationScope === "offline_snapshot"
    && /^snapshot(?:\.[a-z-]+)?\.ts$/.test(path.slice(tool.path.length + 1))) return;
  throw Error("Unreviewed source in distribution: " + path);
}

async function owningPackage(path) {
  let directory = dirname(await realpath(join(root, path)));
  while (directory !== dirname(directory)) {
    const manifestPath = join(directory, "package.json");
    if (await exists(manifestPath)) {
      const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
      if (manifest.name && manifest.version) return { directory, manifest };
    }
    directory = dirname(directory);
  }
  throw Error("No package identity for bundled input: " + path);
}

async function collectLicenses(metafile, includedInputs) {
  const packages = new Map();
  for (const path of Object.keys(metafile.inputs).sort()) {
    sourcePath(path);
    if (!path.startsWith("node_modules/")) continue;
    const owner = await owningPackage(path);
    if (!allowedThirdParty.has(owner.manifest.name)) throw Error("Unreviewed bundled dependency: " + owner.manifest.name);
    if (includedInputs.has(path)) packages.set(owner.manifest.name + "@" + owner.manifest.version, owner);
  }
  const bundledPackages = [];
  const sourceFiles = [];
  let notices = "# Third-party licenses\n\nThese complete license notices cover the third-party packages included in the standalone bundle. HuGR source is covered by LICENSE.\n";
  for (const [identity, { directory, manifest }] of [...packages].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (typeof manifest.license !== "string" || !manifest.license) throw Error("Missing license declaration: " + identity);
    const licensePaths = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /^(?:licen[sc]e|copying|notice)(?:\..+)?$/i.test(entry.name))
      .map(entry => entry.name).sort();
    if (licensePaths.length === 0) throw Error("Missing full license text: " + identity);
    const licenseFiles = [];
    notices += `\n## ${identity}\n\nDeclared license: ${manifest.license}\n`;
    for (const path of licensePaths) {
      const bytes = await readFile(join(directory, path));
      if (bytes.length === 0) throw Error("Empty license text: " + identity + "/" + path);
      licenseFiles.push({ path, sha256: sha256(bytes) });
      notices += `\n### ${path}\n\n` + bytes.toString("utf8") + "\n";
      sourceFiles.push(sourcePath(posix(relative(root, join(directory, path)))));
    }
    sourceFiles.push(sourcePath(posix(relative(root, join(directory, "package.json")))));
    bundledPackages.push({ name: manifest.name, version: manifest.version, license: manifest.license, licenseFiles });
  }
  return { notices, bundledPackages, sourceFiles };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 2 || args[0] !== "--out-dir" || !isAbsolute(args[1]))) {
    throw Error("Usage: node scripts/build-standalone.mjs [--out-dir ABSOLUTE_PATH]");
  }
  const output = args.length ? resolve(args[1]) : join(root, "dist", "standalone");
  if (output === root || relative(output, root).split(sep)[0] !== "..") throw Error("Output cannot contain the source checkout");
  await verifyReplaceableOutput(output);
  await mkdir(dirname(output), { recursive: true });
  const staging = await mkdtemp(join(dirname(output), ".hugr-mcp-build-"));
  try {
    const packageDir = join(staging, "package");
    await mkdir(packageDir);
    const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
    if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version)) throw Error("Invalid package version");
    const inventory = JSON.parse(await readFile(join(root, "catalog/inventory.json"), "utf8"));
    const result = await build({
      absWorkingDir: root, entryPoints: ["packages/runtime/src/cli.ts"], outfile: bundlePath,
      platform: "node", target: "node22.12", format: "esm", bundle: true, metafile: true,
      write: false, legalComments: "eof", logLevel: "silent",
      logOverride: { "unsupported-dynamic-import": "error", "unsupported-require-call": "error" },
    });
    if (result.warnings.length) throw Error("Bundle has warnings: " + result.warnings.map(warning => warning.text).join("; "));
    const outputs = Object.entries(result.metafile.outputs);
    if (outputs.length !== 1 || outputs[0][0] !== bundlePath || result.outputFiles.length !== 1) throw Error("Unexpected bundle outputs");
    const bundleMeta = outputs[0][1];
    const externalImports = [...new Set(bundleMeta.imports.filter(item => item.external).map(item => item.path))].sort();
    if (bundleMeta.imports.some(item => !item.external || !isBuiltin(item.path))) throw Error("Bundle requires a non-builtin external module");
    for (const path of Object.keys(result.metafile.inputs)) {
      sourcePath(path);
      if (!path.startsWith("node_modules/")) assertProductionSource(path, inventory);
    }
    const includedInputs = new Set(Object.entries(bundleMeta.inputs).filter(([, value]) => value.bytesInOutput > 0).map(([path]) => path));
    const licenses = await collectLicenses(result.metafile, includedInputs);
    const generatedManifest = {
      name: "hugr-mcp", version: manifest.version, private: true, license: "MIT", type: "module",
      description: "Standalone offline MCP snapshots; no provider access or installation dependencies",
      engines: { node: ">=22.12.0" }, bin: { "hugr-mcp": "bin/hugr-mcp.mjs" },
      files: ["bin/hugr-mcp.mjs", bundlePath, "catalog/inventory.json", "LICENSE", "THIRD_PARTY_LICENSES.md", "README.md"],
    };
    const launcher = '#!/usr/bin/env node\ntry {\n  const [major, minor] = process.versions.node.split(".").map(Number);\n  if (major < 22 || (major === 22 && minor < 12)) throw Error("unsupported_node");\n  await import("../packages/runtime/src/cli.mjs");\n} catch {\n  process.stderr.write("HuGR MCP startup failed. Use Node.js 22.12+ and an intact standalone package.\\n");\n  process.exitCode = 1;\n}\n';
    const generatedFiles = {
      "package.json": json(generatedManifest), "bin/hugr-mcp.mjs": launcher,
      [bundlePath]: result.outputFiles[0].contents, "THIRD_PARTY_LICENSES.md": licenses.notices,
    };
    for (const [path, content] of Object.entries(generatedFiles)) {
      await mkdir(dirname(join(packageDir, path)), { recursive: true });
      await writeFile(join(packageDir, path), content);
    }
    for (const [source, destination] of [["catalog/inventory.json", "catalog/inventory.json"], ["LICENSE", "LICENSE"], [readmePath, "README.md"]]) {
      await mkdir(dirname(join(packageDir, destination)), { recursive: true });
      await copyFile(join(root, source), join(packageDir, destination));
    }
    const paths = (await filesUnder(packageDir)).sort();
    for (const path of paths) await chmod(join(packageDir, path), path === "bin/hugr-mcp.mjs" ? 0o755 : 0o644);
    const files = await Promise.all(paths.map(path => fileRecord(packageDir, path)));
    const env = { ...process.env, npm_config_offline: "true", npm_config_ignore_scripts: "true", npm_config_audit: "false", npm_config_fund: "false", npm_config_cache: join(staging, "npm-cache") };
    delete env.NODE_OPTIONS;
    delete env.NODE_PATH;
    await writeFile(join(staging, "npm-userconfig"), "");
    await writeFile(join(staging, "npm-globalconfig"), "");
    env.npm_config_userconfig = join(staging, "npm-userconfig");
    env.npm_config_globalconfig = join(staging, "npm-globalconfig");
    const { stdout: npmVersion } = await exec("npm", ["--version"], { cwd: packageDir, env });
    const { stdout: packOutput } = await exec("npm", ["pack", "--offline", "--ignore-scripts", "--json", "--pack-destination", staging], { cwd: packageDir, env, maxBuffer: 1_048_576 });
    const packed = JSON.parse(packOutput);
    const archiveName = `hugr-mcp-${manifest.version}.tgz`;
    if (packed.length !== 1 || packed[0].filename !== archiveName
      || JSON.stringify(packed[0].files.map(file => file.path).sort()) !== JSON.stringify(paths)) throw Error("npm pack file list differs from the generated package");
    const archiveBytes = await readFile(join(staging, archiveName));
    const sourcePaths = [...new Set([
      ...Object.keys(result.metafile.inputs), ...licenses.sourceFiles, "scripts/build-standalone.mjs",
      "package.json", "pnpm-lock.yaml", "catalog/inventory.json", "LICENSE", readmePath,
    ])].sort();
    const sourceInputs = await Promise.all(sourcePaths.map(async path => {
      const bytes = await readFile(join(root, sourcePath(path)));
      return { path, sha256: sha256(bytes), bytes: bytes.length };
    }));
    const receipt = {
      schemaVersion: 1, packageName: "hugr-mcp", version: manifest.version,
      qualificationScope: "offline_snapshot", qualifiedTools: inventory.tools.filter(tool => tool.status === "qualified").length,
      archive: { file: archiveName, sha256: sha256(archiveBytes), bytes: archiveBytes.length }, files,
      toolchain: { node: process.versions.node, npm: npmVersion.trim(), esbuild: esbuildVersion },
      externalImports, bundledPackages: licenses.bundledPackages, metafile: result.metafile, sourceInputs,
    };
    const receiptBytes = json(receipt);
    await writeFile(join(staging, "build-receipt.json"), receiptBytes);
    await writeFile(join(staging, "SHA256SUMS"), `${receipt.archive.sha256}  ${archiveName}\n${sha256(receiptBytes)}  build-receipt.json\n`);
    for (const path of ["npm-cache", "npm-userconfig", "npm-globalconfig"]) await rm(join(staging, path), { recursive: true, force: true });
    // Only a previously verified generated output may be replaced.
    await verifyReplaceableOutput(output);
    if (await exists(output)) await rm(output, { recursive: true });
    await rename(staging, output);
    process.stdout.write(JSON.stringify({ standaloneBuild: "PASS", archive: archiveName, sha256: receipt.archive.sha256, files: files.length, qualified: receipt.qualifiedTools, bundledPackages: licenses.bundledPackages.length, externalImports }) + "\n");
  } finally { await rm(staging, { recursive: true, force: true }); }
}

main().catch(error => { process.stderr.write("Standalone package build failed: " + error.message + "\n"); process.exitCode = 1; });
