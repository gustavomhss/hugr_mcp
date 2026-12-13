#!/usr/bin/env node
// A separate, private artifact for the existing experimental decision launcher.
// The qualified 108-tool packager and its source policy remain independent.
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
const packageName = "hugr-mcp-experimental";
const bundlePath = "lib/local-decisions.mjs";
const entryPoint = "packages/runtime/bin/local-decisions-bundle.mjs";
const readmePath = "docs/experimental-package-readme.md";
const examplePath = "packages/runtime/examples/refunds.source.json";
const allowedThirdParty = new Set([
  "@modelcontextprotocol/sdk", "ajv", "ajv-formats", "fast-deep-equal",
  "fast-uri", "json-schema-traverse", "zod", "zod-to-json-schema",
]);
const decisionIds = [
  "stripe/ops_charge_refund_resolver", "stripe/payment_failure_triage",
  "supabase/schema_deploy_gate", "sentry/deploy_regression_report",
  "vercel/canary_health_snapshot", "pagerduty/incident_health_snapshot",
  "supabase/connection_pool_diagnostics", "aws-cloudwatch/alarm_triage",
  "aws-cloudwatch/log_error_investigation", "aws-ec2/instance_health_triage",
  "aws-iam/role_permission_blast_radius", "aws-lambda/concurrency_capacity_planner",
  "aws-rds/db_cost_optimizer", "aws-rds/db_instance_health", "aws-security/secrets_rotation_compliance",
  "cloudflare/account_security_investigation", "cloudflare/connectivity_investigation",
  "cloudflare/device_posture_triage", "cloudflare/dns_incident_triage",
  "cloudflare/sre_alert_investigation", "cloudflare/worker_dependency_diagnosis",
  "pagerduty/alert_grouping_diagnosis", "pagerduty/incident_context", "pagerduty/oncall_program_health_audit",
  "sentry/alert_noise_audit", "sentry/latency_spike_investigation", "sentry/release_regression_analysis",
  "stripe/account_capability_inspector", "stripe/cancellation_spike_analysis", "stripe/entitlement_rollout_verifier",
  "supabase/fleet_cost_audit", "supabase/incident_triage", "supabase/pitr_restore_readiness",
  "vercel/broken_env_recovery_check", "vercel/deployment_failure_triage", "vercel/log_drain_health_check",
  "vercel/sandbox_incident_inspector", "vercel/sso_lockout_diagnosis",
];
const decisionFiles = new Set(decisionIds.map(id => {
  const [provider, tool] = id.split("/");
  return `packages/${provider}/src/tools/tl_${tool}/decision.ts`;
}));
const allowedRuntime = new Set([
  "bin/local-decisions-bundle.mjs", "bin/local-decisions-main.mjs",
  "src/candidates/operational-decisions.ts", "src/observation-tool.ts", "src/server.ts",
  "src/registry.ts", "src/result-text.ts", "src/output-schema.ts", "src/unscored-evidence.ts",
  "src/summary-observations.ts",
  ...["session", "files", "transport", "history", "evidence", "stripe", "pagerduty", "sentry", "vercel",
    "supabase", "cloudflare", "aws-metrics", "aws-records"].map(name => `providers/${name}.mjs`),
]);
const allowedProtocol = new Set([
  "index", "degraded", "skill", "types", "rate-comparison", "schema", "snapshot",
  "qualification", "onset", "observation", "memory", "envelope", "aws",
].map(name => `packages/shared/src/protocol/${name}.ts`));
const forbiddenInput = /(?:^|\/)(?:test|tests|__tests__|fixtures?|preloads?|captures?)(?:[./-]|$)|\.(?:test|examples|fixture|preload|capture)\./;
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const posix = path => path.split(sep).join("/");
const sorted = value => Array.isArray(value) ? value.map(sorted)
  : value !== null && typeof value === "object"
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value;
const json = value => JSON.stringify(sorted(value), null, 2) + "\n";

function sourcePath(path) {
  if (isAbsolute(path) || path.split(/[\\/]/).includes("..")) throw Error("Non-relative build input: " + path);
  return posix(path);
}
async function exists(path) {
  try { await lstat(path); return true; }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
}
async function fileRecord(base, path) {
  const bytes = await readFile(join(base, path));
  return { path, sha256: sha256(bytes), bytes: bytes.length };
}
async function filesUnder(base, prefix = "") {
  const entries = await readdir(join(base, prefix), { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0)) {
    const path = posix(join(prefix, entry.name));
    if (entry.isSymbolicLink()) throw Error("Symlink in generated package: " + path);
    if (entry.isDirectory()) files.push(...await filesUnder(base, path));
    else if (entry.isFile()) files.push(path);
    else throw Error("Non-regular package entry: " + path);
  }
  return files;
}
function assertExperimentalSource(path) {
  if (allowedProtocol.has(path)) return;
  if (path.startsWith("packages/runtime/") && allowedRuntime.has(path.slice("packages/runtime/".length))) return;
  if (decisionFiles.has(path)) return;
  throw Error("Unreviewed source in experimental distribution: " + path);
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
  const bundledPackages = [], sourceFiles = [];
  let notices = "# Third-party licenses\n\nThese complete license notices cover the third-party packages included in the experimental bundle. HuGR source is covered by LICENSE.\n";
  for (const [identity, { directory, manifest }] of [...packages].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (typeof manifest.license !== "string" || !manifest.license) throw Error("Missing license declaration: " + identity);
    const licensePaths = (await readdir(directory, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /^(?:licen[sc]e|copying|notice)(?:\..+)?$/i.test(entry.name))
      .map(entry => entry.name).sort();
    if (!licensePaths.length) throw Error("Missing full license text: " + identity);
    const licenseFiles = [];
    notices += `\n## ${identity}\n\nDeclared license: ${manifest.license}\n`;
    for (const path of licensePaths) {
      const bytes = await readFile(join(directory, path));
      if (!bytes.length) throw Error("Empty license text: " + identity + "/" + path);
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
  if (args.length && (args.length !== 2 || args[0] !== "--out-dir" || !isAbsolute(args[1])))
    throw Error("Usage: node scripts/build-experimental.mjs [--out-dir ABSOLUTE_PATH]");
  const output = args.length ? resolve(args[1]) : join(root, "dist", "experimental");
  if (output === root || relative(output, root).split(sep)[0] !== "..") throw Error("Output cannot contain the source checkout");
  if (await exists(output)) throw Error("Output already exists; choose a fresh --out-dir");
  const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version)) throw Error("Invalid package version");
  await mkdir(dirname(output), { recursive: true });
  const staging = await mkdtemp(join(dirname(output), ".hugr-experimental-build-"));
  try {
    const packageDir = join(staging, "package");
    await mkdir(packageDir);
    const result = await build({
      absWorkingDir: root, entryPoints: [entryPoint], outfile: bundlePath,
      platform: "node", target: "node22.12", format: "esm", bundle: true, metafile: true,
      write: false, legalComments: "eof", logLevel: "silent",
      logOverride: { "unsupported-dynamic-import": "error", "unsupported-require-call": "error" },
    });
    if (result.warnings.length) throw Error("Bundle has warnings: " + result.warnings.map(w => w.text).join("; "));
    const outputs = Object.entries(result.metafile.outputs);
    if (outputs.length !== 1 || outputs[0][0] !== bundlePath || result.outputFiles.length !== 1) throw Error("Unexpected bundle outputs");
    const bundleMeta = outputs[0][1];
    const externalImports = [...new Set(bundleMeta.imports.filter(item => item.external).map(item => item.path))].sort();
    if (bundleMeta.imports.some(item => !item.external || !isBuiltin(item.path))) throw Error("Bundle requires a non-builtin external module");
    for (const path of Object.keys(result.metafile.inputs)) {
      sourcePath(path);
      if (forbiddenInput.test(path)) throw Error("Test or private input in experimental distribution: " + path);
      if (!path.startsWith("node_modules/")) assertExperimentalSource(path);
    }
    if (decisionFiles.size !== 38 || [...decisionFiles].some(path => !Object.hasOwn(result.metafile.inputs, path)))
      throw Error("Experimental bundle does not contain the reviewed 38 decisions");
    const includedInputs = new Set(Object.entries(bundleMeta.inputs).filter(([, value]) => value.bytesInOutput > 0).map(([path]) => path));
    const licenses = await collectLicenses(result.metafile, includedInputs);
    const generatedManifest = {
      name: packageName, version: manifest.version, private: true, license: "MIT", type: "module",
      description: "Experimental scoped MCP decisions; no production qualification or live acceptance implied",
      engines: { node: ">=22.12.0" }, bin: { "hugr-mcp-experimental": "bin/hugr-mcp-experimental.mjs" },
      files: ["bin/hugr-mcp-experimental.mjs", bundlePath, "examples/refunds.source.json", "LICENSE", "THIRD_PARTY_LICENSES.md", "README.md"],
    };
    const launcher = '#!/usr/bin/env node\ntry {\n  const [major, minor] = process.versions.node.split(".").map(Number);\n  if (major < 22 || (major === 22 && minor < 12)) throw Error("unsupported_node");\n  await import("../lib/local-decisions.mjs");\n} catch {\n  process.stderr.write("HuGR experimental startup failed. Use Node.js 22.12+ and an intact experimental package.\\n");\n  process.exitCode = 1;\n}\n';
    const generatedFiles = {
      "package.json": json(generatedManifest), "bin/hugr-mcp-experimental.mjs": launcher,
      [bundlePath]: result.outputFiles[0].contents, "THIRD_PARTY_LICENSES.md": licenses.notices,
    };
    for (const [path, content] of Object.entries(generatedFiles)) {
      await mkdir(dirname(join(packageDir, path)), { recursive: true });
      await writeFile(join(packageDir, path), content);
    }
    for (const [source, destination] of [["LICENSE", "LICENSE"], [readmePath, "README.md"], [examplePath, "examples/refunds.source.json"]]) {
      await mkdir(dirname(join(packageDir, destination)), { recursive: true });
      await copyFile(join(root, source), join(packageDir, destination));
    }
    const paths = (await filesUnder(packageDir)).sort();
    for (const path of paths) await chmod(join(packageDir, path), path === "bin/hugr-mcp-experimental.mjs" ? 0o755 : 0o644);
    const files = await Promise.all(paths.map(path => fileRecord(packageDir, path)));
    const env = { ...process.env, npm_config_offline: "true", npm_config_ignore_scripts: "true", npm_config_audit: "false", npm_config_fund: "false", npm_config_cache: join(staging, "npm-cache") };
    delete env.NODE_OPTIONS;
    delete env.NODE_PATH;
    for (const name of ["userconfig", "globalconfig"]) {
      env["npm_config_" + name] = join(staging, "npm-" + name);
      await writeFile(env["npm_config_" + name], "");
    }
    const { stdout: npmVersion } = await exec("npm", ["--version"], { cwd: packageDir, env });
    const { stdout: packOutput } = await exec("npm", ["pack", "--offline", "--ignore-scripts", "--json", "--pack-destination", staging], { cwd: packageDir, env, maxBuffer: 1_048_576 });
    const packed = JSON.parse(packOutput);
    const archiveName = `${packageName}-${manifest.version}.tgz`;
    if (packed.length !== 1 || packed[0].filename !== archiveName ||
      JSON.stringify(packed[0].files.map(file => file.path).sort()) !== JSON.stringify(paths)) throw Error("npm pack file list differs from the generated package");
    const archiveBytes = await readFile(join(staging, archiveName));
    const sourcePaths = [...new Set([
      ...Object.keys(result.metafile.inputs), ...licenses.sourceFiles, "scripts/build-experimental.mjs",
      "package.json", "pnpm-lock.yaml", "LICENSE", readmePath, examplePath,
    ])].sort();
    const sourceInputs = await Promise.all(sourcePaths.map(path => fileRecord(root, sourcePath(path))));
    const receipt = {
      schemaVersion: 1, packageName, version: manifest.version,
      qualificationScope: "experimental_candidates", candidateTools: decisionFiles.size,
      archive: { file: archiveName, sha256: sha256(archiveBytes), bytes: archiveBytes.length }, files,
      toolchain: { node: process.versions.node, npm: npmVersion.trim(), esbuild: esbuildVersion },
      externalImports, bundledPackages: licenses.bundledPackages, metafile: result.metafile, sourceInputs,
    };
    const receiptBytes = json(receipt);
    await writeFile(join(staging, "build-receipt.json"), receiptBytes);
    await writeFile(join(staging, "SHA256SUMS"), `${receipt.archive.sha256}  ${archiveName}\n${sha256(receiptBytes)}  build-receipt.json\n`);
    // Reserve a new destination atomically. Existing files or directories are never removed.
    await mkdir(output, { mode: 0o700 });
    for (const name of ["package", archiveName, "build-receipt.json", "SHA256SUMS"])
      await rename(join(staging, name), join(output, name));
    process.stdout.write(JSON.stringify({ experimentalBuild: "PASS", archive: archiveName, sha256: receipt.archive.sha256,
      files: files.length, candidates: receipt.candidateTools, bundledPackages: licenses.bundledPackages.length, externalImports }) + "\n");
  } finally { await rm(staging, { recursive: true, force: true }); }
}

main().catch(error => { process.stderr.write("Experimental package build failed: " + error.message + "\n"); process.exitCode = 1; });
