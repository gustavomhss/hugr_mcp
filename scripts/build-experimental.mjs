#!/usr/bin/env node
// GitHub release archive for the existing operational decision launcher.
// The qualified 108-tool packager and its source policy remain independent.
import { build, version as esbuildVersion } from "esbuild";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { isBuiltin } from "node:module";
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { archiveName, packageName, version } from "../packages/runtime/bin/release.mjs";
import { studioInputs } from "../packages/runtime/studio/package-inputs.mjs";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const launcherPath = `bin/${packageName}.mjs`;
const bundlePath = "lib/local-decisions.mjs";
const entryPoint = "packages/runtime/bin/local-decisions-bundle.mjs";
const readmePath = "docs/experimental-package-readme.md";
const examplePath = "packages/runtime/examples/refunds.source.json";
const catalogPath = "catalog/inventory.json";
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
const taskGroups = {
  "aws-metrics": [
    "aws-cloudwatch/filter_log_events", "aws-cloudwatch/get_metric_data",
    "aws-cloudwatch/get_metric_statistics", "aws-cloudwatch/metric_anomaly_check",
    "aws-ec2/elastic_ip_inventory", "aws-ec2/network_interface_diagnosis",
    "aws-ec2/security_group_audit", "aws-iam/policy_overprivilege_scan",
  ],
  "aws-records": [
    "aws-lambda/event_source_triage", "aws-lambda/function_health_snapshot",
    "aws-lambda/function_url_exposure", "aws-rds/db_event_log",
    "aws-security-ext/detective_finding_groups", "aws-security-ext/macie_finding_summary",
    "aws-security/guardduty_finding_details", "aws-security/vulnerability_triage",
  ],
  cloudflare: [
    "cloudflare/bgp_anomaly_investigation", "cloudflare/campaign_ioc_investigation",
    "cloudflare/dlp_violation_triage", "cloudflare/emergency_network_triage",
    "cloudflare/identity_incident_triage", "cloudflare/incident_triage",
    "cloudflare/platform_incident_triage", "cloudflare/threat_triage",
    "cloudflare/waf_incident_triage", "cloudflare/waf_rule_investigation", "cloudflare/weekly_threat_landscape",
  ],
  pagerduty: [
    "pagerduty/deployment_rca", "pagerduty/escalation_resolver", "pagerduty/incident_automation_triage",
    "pagerduty/related_incident_audit", "pagerduty/required_field_audit", "pagerduty/service_topology_snapshot",
    "pagerduty/status_post_ready", "pagerduty/workflow_finder",
  ],
  sentry: [
    "sentry/error_backlog_overview", "sentry/incident_triage", "sentry/issue_triage_and_forensics",
    "sentry/postmortem_builder", "sentry/pre_deploy_baseline_snapshot", "sentry/prevent_security_context",
    "sentry/replay_evidence_harvest",
  ],
  stripe: [
    "stripe/authorization_pattern_analysis", "stripe/balance_fund_flow_reconciliation",
    "stripe/card_cancellation_verifier", "stripe/dispute_portfolio_review", "stripe/fraud_coverage_gap_analysis",
    "stripe/payment_3ds_diagnosis", "stripe/price_migration_verifier", "stripe/terminal_fleet_audit",
    "stripe/transaction_dispute_evidence_chain", "stripe/webhook_delivery_lag_vs_edge",
  ],
  supabase: [
    "supabase/edge_deploy_readiness", "supabase/jwt_rotation_scope", "supabase/network_threat_view",
    "supabase/replica_scale_readiness", "supabase/session_compromise_assessment", "supabase/storage_compliance_snapshot",
  ],
  vercel: [
    "vercel/access_group_restructure_audit", "vercel/artifact_storage_audit", "vercel/build_cache_health",
    "vercel/canary_rollback_context", "vercel/check_gated_promotion", "vercel/edge_config_investigation",
    "vercel/feature_flag_deployment_state", "vercel/firewall_bypass_audit", "vercel/firewall_incident_state",
    "vercel/route_exposure_audit", "vercel/ssl_cert_health", "vercel/webhook_registration_check",
  ],
};
const taskIds = Object.values(taskGroups).flat();
const candidateIds = [...decisionIds, ...taskIds].sort();
const taskFiles = new Set([
  "artifacts.mjs", "tasks/index.mjs", "tasks/bind.mjs",
  ...Object.keys(taskGroups).map(name => `tasks/${name}.mjs`),
].map(path => `packages/runtime/providers/${path}`));
const allowedRuntime = new Set([
  "studio/model.mjs", "studio/server.mjs", "studio/profiles.mjs", "studio/discovery.mjs",
  "bin/query-commands.mjs", "providers/query-history.mjs",
  "studio/questions.mjs", "providers/composition/deep.mjs", "providers/composition/contracts.mjs",
  "providers/composition/operators.mjs", "providers/composition/analysis.mjs", "providers/composition/analysis-collection.mjs", "providers/composition/delivery-recovery.mjs", "providers/composition/rollout-exposure.mjs", "providers/composition/settlement-reconciliation.mjs",
  "providers/composition/expanded.mjs", "providers/composition/semantic.mjs", "providers/composition/review.mjs", "providers/composition/sets.mjs", "providers/composition/hypotheses.mjs",
  "providers/composition/v2.mjs", "providers/composition/planner.mjs",
  "providers/composition/catalog.mjs", "providers/composition/index.mjs",
  "examples/delivery-recovery.json", "examples/rollout-exposure.json", "examples/settlement-reconciliation.json",
  "providers/checkout-live.mjs",
  "providers/coincidence.mjs",
  "providers/recipes.mjs",
  "providers/recipe-checkout.mjs",
  "providers/recipe-payments.mjs",
  "providers/recipe-focus.mjs",
  "providers/recipe-focus-live.mjs",
  "providers/recipe-policy.mjs",
  "providers/recipe-sources.mjs",
  "providers/candidates/01-data/index.mjs",
  "providers/candidates/01-data/adapters.mjs",
  "providers/candidates/01-data/cohort.mjs",
  "providers/candidates/01-data/composer.mjs",
  "providers/candidates/01-data/json.mjs",
  "providers/candidates/02-delivery/index.mjs",
  "providers/candidates/02-delivery/core.mjs",
  "providers/candidates/02-delivery/focus.mjs",
  "providers/candidates/02-delivery/transport.mjs",
  "providers/candidates/03-commerce/index.mjs",
  "providers/candidates/03-commerce/core.mjs",
  "providers/candidates/03-commerce/reads.mjs",
  "providers/candidates/03-commerce/exports.mjs",

  "bin/local-decisions-bundle.mjs", "bin/local-decisions-main.mjs", "bin/configure.mjs", "bin/release.mjs",
  "bin/configure-search.mjs", "bin/configure-investigations.mjs", "examples/investigation.json", "examples/release-intelligence.json",
  "providers/release-intelligence.mjs", "providers/release-collection.mjs", "providers/release-mcp.mjs",
  "providers/ops-mcp.mjs", "examples/ops-intelligence.json",
  ...["01","04","10","11","12"].flatMap(id=>["analyze","collect"].map(file=>`experiments/ops-${id}/${file}.mjs`)),
  "providers/refresh.mjs", "providers/isolation.mjs",
  "providers/investigations.mjs", "providers/investigation-signals.mjs", "providers/investigation-billing.mjs", "providers/investigation-review.mjs",
  "providers/revenue.mjs", "providers/revenue-collector.mjs", "providers/revenue-decisions.mjs",
  "src/candidates/operational-decisions.ts", "src/observation-tool.ts", "src/server.ts",
  "src/registry.ts", "src/result-text.ts", "src/output-schema.ts", "src/unscored-evidence.ts",
  "src/summary-observations.ts",
  ...["session", "files", "transport", "history", "evidence", "stripe", "pagerduty", "sentry", "sentry.pagination", "vercel",
    "supabase", "cloudflare", "aws-metrics", "aws-records"].map(name => `providers/${name}.mjs`),
]);
const allowedProtocol = new Set([
  "index", "degraded", "skill", "types", "rate-comparison", "schema", "snapshot",
  "qualification", "onset", "observation", "memory", "envelope", "aws",
].map(name => `packages/shared/src/protocol/${name}.ts`));
const forbiddenInput = /(?:^|\/)(?:test|tests|__tests__|fixtures?|preloads?|captures?)(?:[./-]|$)|\.(?:test|examples|tasks|fixture|preload|capture)\./;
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
  if (path === "catalog/release-intelligence.json" || path === "catalog/ops-intelligence.json") return;
  if (allowedProtocol.has(path)) return;
  if (path.startsWith("packages/runtime/") && allowedRuntime.has(path.slice("packages/runtime/".length))) return;
  if (decisionFiles.has(path)) return;
  if (taskFiles.has(path)) return;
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
  let notices = "# Third-party licenses\n\nThese complete license notices cover the third-party packages included in the operational bundle. HuGR source is covered by LICENSE.\n";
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
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(manifest.version)) throw Error("Invalid workspace version");
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw Error("Invalid package version");
  const inventory = JSON.parse(await readFile(join(root, catalogPath), "utf8"));
  // Reconcile identities only. Experimental questions do not inherit lifecycle or qualification status.
  if (inventory.schemaVersion !== 1 || !Array.isArray(inventory.tools)
    || decisionIds.length !== 38 || taskIds.length !== 70 || new Set(candidateIds).size !== 108
    || JSON.stringify(inventory.tools.map(tool => tool.id).sort()) !== JSON.stringify(candidateIds))
    throw Error("Experimental identities differ from the reviewed 38 analyzers, 70 fixed questions or inventory");
  await mkdir(dirname(output), { recursive: true });
  const staging = await mkdtemp(join(dirname(output), ".hugr-experimental-build-"));
  try {
    const packageDir = join(staging, "package");
    await mkdir(packageDir);
    const demos = await exec(process.execPath, ["--import", "tsx", "studio/pack.mjs", "--demo-reports"], {
      cwd: join(root, "packages/runtime"), timeout: 30000, maxBuffer: 1_000_000,
      env: { PATH: process.env.PATH, HOME: staging },
    });
    if (demos.stderr || Object.keys(JSON.parse(demos.stdout)).length !== 18) throw Error("Incomplete Studio demos");
    const result = await build({
      absWorkingDir: root, entryPoints: [entryPoint], outfile: bundlePath,
      // Only the four reviewed work adapters survive tree shaking. Refuse
      // the output below if either optional host driver remains reachable.
      define: { HUGR_PACKAGED_STUDIO: "true", HUGR_DEMO_REPORTS: JSON.stringify(demos.stdout) },
      external: ["parquetjs-lite", "@aws-sdk/client-s3"],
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
    if ([...taskFiles].some(path => !Object.hasOwn(result.metafile.inputs, path)))
      throw Error("Experimental bundle does not contain the reviewed fixed-question modules");
    const includedInputs = new Set(Object.entries(bundleMeta.inputs).filter(([, value]) => value.bytesInOutput > 0).map(([path]) => path));
    if (!includedInputs.has("packages/runtime/bin/release.mjs")) throw Error("Missing bundled release metadata");
    const licenses = await collectLicenses(result.metafile, includedInputs);
    const generatedManifest = {
      name: packageName, version, private: false, license: "MIT", type: "module",
      description: "Read-only MCP diagnostics and cross-provider investigations for self-hosted use",
      repository: { type: "git", url: "git+https://github.com/gustavomhss/hugr_mcp.git" },
      homepage: "https://github.com/gustavomhss/hugr_mcp",
      engines: { node: ">=22.12.0" }, bin: { [packageName]: launcherPath },
      files: [launcherPath, bundlePath, "lib/studio.html", "examples/refunds.source.json", "LICENSE", "THIRD_PARTY_LICENSES.md", "README.md"],
    };
    const launcher = '#!/usr/bin/env node\ntry {\n  const [major, minor] = process.versions.node.split(".").map(Number);\n  if (major < 22 || (major === 22 && minor < 12)) throw Error("unsupported_node");\n  await import("../lib/local-decisions.mjs");\n} catch {\n  process.stderr.write("HuGR MCP startup failed. Check Node.js 22.12+ and verify the release archive.\\n");\n  process.exitCode = 1;\n}\n';
    const page = await exec(process.execPath, ["--import", "tsx", "studio/pack.mjs"], {
      cwd: join(root, "packages/runtime"), timeout: 30000, maxBuffer: 1_000_000,
      env: { PATH: process.env.PATH, HOME: staging },
    });
    if (page.stderr || !page.stdout.startsWith("<!doctype html>")) throw Error("Studio build failed");
    const generatedFiles = {
      "lib/studio.html": page.stdout,
      "package.json": json(generatedManifest), [launcherPath]: launcher,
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
    for (const path of paths) await chmod(join(packageDir, path), path === launcherPath ? 0o755 : 0o644);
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
    if (packed.length !== 1 || packed[0].filename !== archiveName ||
      JSON.stringify(packed[0].files.map(file => file.path).sort()) !== JSON.stringify(paths)) throw Error("npm pack file list differs from the generated package");
    const archiveBytes = await readFile(join(staging, archiveName));
    const sourcePaths = [...new Set([
      ...Object.keys(result.metafile.inputs), ...licenses.sourceFiles, ...studioInputs, "scripts/build-experimental.mjs",
      "package.json", "pnpm-lock.yaml", "LICENSE", readmePath, examplePath, catalogPath,
    ])].sort();
    const sourceInputs = await Promise.all(sourcePaths.map(path => fileRecord(root, sourcePath(path))));
    const receipt = {
      schemaVersion: 1, packageName, version,
      qualificationScope: "operational_decisions", candidateTools: candidateIds.length, candidateAnalyzers: decisionFiles.size,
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
      files: files.length, candidates: receipt.candidateTools, candidateAnalyzers: receipt.candidateAnalyzers,
      bundledPackages: licenses.bundledPackages.length, externalImports }) + "\n");
  } finally { await rm(staging, { recursive: true, force: true }); }
}

main().catch(error => { process.stderr.write("Experimental package build failed: " + error.message + "\n"); process.exitCode = 1; });
