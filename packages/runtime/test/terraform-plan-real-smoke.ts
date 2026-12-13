// Separate explicit interoperability gate; never a default runtime dependency.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { PLAN_DIFF_NAME } from "../src/candidates/terraform-plan-diff.js";

const terraform = process.env.HUGR_TEST_TERRAFORM;
assert(terraform && isAbsolute(terraform), "explicit Terraform binary required");
const workspace = await mkdtemp(join(tmpdir(), "hugr-real-terraform-"));
const scope = "real-plan-fixture";
const key = Buffer.alloc(32, 11);
const secret = "SYNTHETIC_PRIVATE_VALUE_DO_NOT_EMIT";
const cliConfig = join(workspace, "terraform.rc");
const env = { PATH: process.env.PATH, HOME: workspace, TF_CLI_CONFIG_FILE: cliConfig,
  TF_IN_AUTOMATION: "1", CHECKPOINT_DISABLE: "1" };
const run = (args: string[]) => execFileSync(terraform, args, {
  cwd: workspace, env, encoding: "utf8", timeout: 60_000, maxBuffer: 8 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"],
});
const paths = (name: string): [string, string] => [join(workspace, name + ".tfplan"), join(workspace, name + ".json")];
const sha = async (p: string) => createHash("sha256").update(await readFile(p)).digest("hex");
const alias = (address: string) => createHmac("sha256", key).update(JSON.stringify([scope, address, null])).digest("hex");
const first = (value: string) => 'resource "terraform_data" "one" {\n  input = sensitive("' + value + '")\n}\n';
const second = 'resource "terraform_data" "two" {\n  input = "synthetic"\n}\n';
const runtime = fileURLToPath(new URL("..", import.meta.url));
const entry = fileURLToPath(new URL("../src/candidates/terraform-plan-diff-cli.ts", import.meta.url));

async function generate(name: string, hcl: string) {
  const pair = paths(name);
  await writeFile(join(workspace, "main.tf"), hcl, { mode: 0o600 });
  run(["plan", "-input=false", "-no-color", "-out=" + pair[0]]);
  await writeFile(pair[1], run(["show", "-json", pair[0]]), { mode: 0o600 });
  return pair;
}
async function compare(reviewed: [string, string], selected: [string, string], mode: "json" | "summary") {
  const client = new Client({ name: "terraform-real-fixture", version: "0.1.0" });
  const transport = new StdioClientTransport({ command: process.execPath,
    args: ["--import", "tsx", entry, scope, ...reviewed, ...selected], cwd: runtime, stderr: "pipe",
    env: { HUGR_MCP_TEXT_MODE: mode, HUGR_TF_PLAN_ALIAS_KEY: key.toString("hex") } });
  try {
    await client.connect(transport);
    assert.deepEqual((await client.listTools()).tools.map(t => t.name), [PLAN_DIFF_NAME]);
    const result = await client.callTool({ name: PLAN_DIFF_NAME, arguments: {} });
    assert(!result.isError, "candidate returned an error");
    const wrapper = result.structuredContent;
    assert(wrapper && typeof wrapper === "object" && "protocol" in wrapper && "tool" in wrapper && "findings" in wrapper);
    assert(wrapper.protocol === "hugr/observation/1" && wrapper.tool === PLAN_DIFF_NAME);
    assert(wrapper.findings && typeof wrapper.findings === "object" && !Array.isArray(wrapper.findings));
    const raw = JSON.stringify(result);
    for (const forbidden of [secret, "terraform_data.one", "terraform_data.two", workspace, key.toString("hex")])
      assert(!raw.includes(forbidden), "private fixture field leaked");
    const f = wrapper.findings as Record<string, unknown>;
    assert.equal(f.applyOutcome, "not_established");
    assert.equal(f.semanticEquivalence, "not_established");
    assert.equal(f.scopeProvenance, "host_asserted_not_verified");
    assert.equal((f.reviewed as Record<string, unknown>).artifactSha256, await sha(reviewed[0]));
    assert.equal((f.selected as Record<string, unknown>).artifactSha256, await sha(selected[0]));
    assert.equal((f.reviewed as Record<string, unknown>).exportState, "observed");
    assert.equal((f.selected as Record<string, unknown>).exportState, "observed");
    return f;
  } finally { await client.close(); }
}
try {
  await writeFile(cliConfig, "", { mode: 0o600 });
  await writeFile(join(workspace, "main.tf"), first(secret), { mode: 0o600 });
  const version = JSON.parse(run(["version", "-json"])).terraform_version;
  assert.equal(version, "1.13.5");
  run(["init", "-backend=false", "-input=false", "-no-color"]);
  const reviewed = await generate("reviewed", first(secret));
  const expanded = await generate("expanded", first(secret) + second);
  const changedValue = await generate("changed-value", first(secret + "_OTHER"));
  assert((await readFile(reviewed[1], "utf8")).includes(secret), "fixture must contain secret");
  const same = await compare(reviewed, reviewed, "json");
  assert.equal(same.artifactRelation, "same_sha256");
  assert.equal(same.actionComparison, "complete_list_match");
  assert.equal(same.unchangedRows, 1);
  assert.deepEqual(same.differences, []);
  const changed = await compare(reviewed, expanded, "json");
  assert.equal(changed.artifactRelation, "different_sha256");
  assert.equal(changed.actionComparison, "complete_list_diff");
  assert.equal(changed.unchangedRows, 1);
  assert.deepEqual(changed.differences, [{ key: alias("terraform_data.two"), reviewed: null,
    selected: { mode: "managed", action: "create", previousKey: null, deposed: false, importing: false } }]);
  assert.deepEqual(await compare(reviewed, expanded, "summary"), changed);
  const values = await compare(reviewed, changedValue, "json");
  assert.equal(values.artifactRelation, "different_sha256");
  assert.equal(values.actionComparison, "complete_list_match");
  assert.deepEqual(values.differences, []);
  console.log("HUGR_TERRAFORM_PLAN_INTEROP " + JSON.stringify({ status: "PASS", terraform: version, generatedPlans: 3,
    officialClientCalls: 4, sameArtifact: true, changedActions: true, changedValuesNotSemanticMatch: true,
    textModeParity: true, privateFieldLeakage: false, applyExecuted: false, externalProviderResources: 0,
    receiptScope: "local_saved_plan_interoperability", utility: "not_measured" }));
} finally {
  await rm(workspace, { recursive: true, force: true });
}
