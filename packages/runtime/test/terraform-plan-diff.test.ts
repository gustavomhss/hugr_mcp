import { createHash, createHmac } from "node:crypto";
import { mkdtemp, writeFile, rm, symlink, truncate } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { expect, it } from "vitest";
import { createPlanDiffTool, PLAN_DIFF_NAME } from "../src/candidates/terraform-plan-diff.js";
import { errorResult } from "../src/registry.js";
import { qualifiedTools } from "../src/qualified.js";

const key = Buffer.alloc(32, 7);
const scope = "fixture";
const secret = "NEVER_PUBLISH_SYNTHETIC_SECRET";
const address = "module.private.aws_instance.secret";
const alias = (a: string, deposed: string | null = null) => createHmac("sha256", key).update(JSON.stringify([scope, a, deposed])).digest("hex");
const resource = (a: string, actions: string[], extra: Record<string, unknown> = {}) => ({
  address: a, mode: "managed", change: { actions, before: { password: secret }, after: { password: secret } }, ...extra,
});
const plan = (rows: unknown[], extra: Record<string, unknown> = {}) => ({
  format_version: "1.2", configuration: { variables: { password: secret } }, planned_values: {},
  complete: true, errored: false, applyable: true, resource_changes: rows, ...extra,
});
const signal = () => new AbortController().signal;
async function fixture<T>(fn: (x: { paths: [string, string, string, string]; tool: ReturnType<typeof createPlanDiffTool>; write: (left: unknown, right: unknown, a?: string, b?: string) => Promise<void> }) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), "hugr-tf-evidence-"));
  const paths = ["r.tfplan", "r.json", "s.tfplan", "s.json"].map(x => join(dir, x)) as [string, string, string, string];
  const tool = createPlanDiffTool({ scopeAlias: scope, reviewedArtifact: paths[0], reviewedExport: paths[1], selectedArtifact: paths[2], selectedExport: paths[3] }, key);
  try {
    return await fn({ paths, tool, write: async (left, right, a = "binary-a", b = "binary-b") => {
      await Promise.all([writeFile(paths[0], a), writeFile(paths[1], JSON.stringify(left)), writeFile(paths[2], b), writeFile(paths[3], JSON.stringify(right))]);
    } });
  } finally { await rm(dir, { recursive: true, force: true }); }
}
it("keeps artifact identity independent of action equivalence and never emits plaintext", async () => fixture(async ({ write, tool }) => {
  const p = plan([resource(address, ["update"])]);
  await write(p, p, "same", "same");
  const match = await tool.invoke({}, signal());
  expect(match.structuredContent).toMatchObject({ tool: PLAN_DIFF_NAME, findings: {
    artifactRelation: "same_sha256", actionComparison: "complete_list_match", unchangedRows: 1, differences: [],
    reviewed: { artifactSha256: createHash("sha256").update("same").digest("hex"), listedRows: 1 },
    semanticEquivalence: "not_established", applyOutcome: "not_established",
  } });
  await write(p, plan([resource(address, ["update"])], { configuration: { password: "different" } }));
  const r = await tool.invoke({}, signal());
  expect(r.structuredContent).toMatchObject({ findings: { artifactRelation: "different_sha256", actionComparison: "complete_list_match" } });
  for (const v of [secret, address, key.toString("hex")]) expect(JSON.stringify(r)).not.toContain(v);
}));
it("joins exact object identities, preserves replacement order, moves, deposed instances and import presence", async () => fixture(async ({ write, tool }) => {
  await write(plan([resource(address, ["delete", "create"]), resource(address, ["delete"], { deposed: "old" }), resource("moved", ["no-op"], { previous_address: "old-address" })]),
    plan([resource(address, ["create", "delete"]), resource("new", ["create"], { change: { actions: ["create"], importing: { id: secret } } }), resource("moved", ["no-op"])]));
  const r = await tool.invoke({}, signal());
  const ordinary = { mode: "managed", previousKey: null, deposed: false, importing: false };
  const expected = [
    { key: alias(address), reviewed: { ...ordinary, action: "delete,create" }, selected: { ...ordinary, action: "create,delete" } },
    { key: alias(address, "old"), reviewed: { ...ordinary, deposed: true, action: "delete" }, selected: null },
    { key: alias("moved"), reviewed: { ...ordinary, action: "no-op", previousKey: alias("old-address") }, selected: { ...ordinary, action: "no-op" } },
    { key: alias("new"), reviewed: null, selected: { ...ordinary, action: "create", importing: true } },
  ].sort((a,b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  expect(r.structuredContent).toMatchObject({ findings: { artifactRelation: "different_sha256", actionComparison: "complete_list_diff", unchangedRows: 0, differences: expected } });
  expect(JSON.stringify(r)).not.toContain(secret);
  expect(JSON.stringify(r)).not.toContain(address);
}));
it("does not claim absence from incomplete lists or accept an inconsistent same artifact", async () => fixture(async ({ write, tool }) => {
  const left = plan([resource(address, ["create"])]);
  await write(left, plan([], { complete: false }), "same", "same");
  expect(await tool.invoke({}, signal())).toMatchObject({ structuredContent: { findings: { artifactRelation: "same_sha256", actionComparison: "partial_observations", differences: [{ key: alias(address), selected: null }] } } });
  await write(left, plan([]), "same", "same");
  expect(await tool.invoke({}, signal())).toMatchObject({ structuredContent: { findings: { actionComparison: "inconsistent_same_artifact" } } });
  await write(left, plan([], { complete: undefined }));
  expect(await tool.invoke({}, signal())).toMatchObject({ structuredContent: { findings: { actionComparison: "partial_observations", selected: { flags: { complete: null } } } } });
}));
it("reports missing, invalid, unsupported, duplicate and oversized sources without fabricating a comparison", async () => fixture(async ({ paths, write, tool }) => {
  const p = plan([]);
  for (const [right, state] of [
    [{ ...p, resource_changes: undefined }, "invalid"],
    [plan([resource(address, ["delete,create"])]), "unsupported"],
    [plan([resource(address, ["create"]), resource(address, ["delete"])]), "invalid"],
    [{ ...p, format_version: "2.0" }, "unsupported"],
    [plan(Array.from({ length: 4097 }, (_, i) => resource("x" + i, ["create"]))), "too_large"],
  ] as const) {
    await write(p, right, "same", "same");
    expect(await tool.invoke({}, signal())).toMatchObject({ structuredContent: { findings: { artifactRelation: "same_sha256", actionComparison: "unavailable", selected: { exportState: state, listedRows: null } } } });
  }
  await rm(paths[3]);
  expect(await tool.invoke({}, signal())).toMatchObject({ structuredContent: { findings: { selected: { exportState: "unavailable" } } } });
  await symlink(paths[1], paths[3]);
  expect(await tool.invoke({}, signal())).toMatchObject({ structuredContent: { findings: { selected: { exportState: "unavailable" } } } });
  await rm(paths[3]);
  await writeFile(paths[3], "{}");
  await truncate(paths[3], 16 * 1024 * 1024 + 1);
  expect(await tool.invoke({}, signal())).toMatchObject({ structuredContent: { findings: { selected: { exportState: "too_large" } } } });
}));
it("retains the runtime atomic report cap and rejects input overrides and cancellation", async () => fixture(async ({ write, tool }) => {
  expect(await tool.invoke({ path: secret }, signal())).toEqual(errorResult("invalid_arguments"));
  expect(await tool.invoke({}, AbortSignal.abort())).toEqual(errorResult("cancelled"));
  await write(plan(Array.from({length: 300}, (_, i) => resource("r" + i, ["create"]))), plan([]));
  expect(await tool.invoke({}, signal())).toEqual(errorResult("payload_too_large"));
  expect(qualifiedTools.some(t => t.descriptor.name === PLAN_DIFF_NAME)).toBe(false);
}));
it("exposes exactly the isolated candidate through real MCP stdio and preserves both text modes", async () => fixture(async ({ paths, write }) => {
  await write(plan([resource(address, ["update"])]), plan([resource(address, ["delete"])]));
  const cwd = fileURLToPath(new URL("..", import.meta.url));
  const entry = fileURLToPath(new URL("../src/candidates/terraform-plan-diff-cli.ts", import.meta.url));
  const run = async (mode: string) => {
    const client = new Client({ name: "terraform-plan-diff-test", version: "0.1.0" });
    const transport = new StdioClientTransport({ command: process.execPath, args: ["--import", "tsx", entry, scope, ...paths],
      cwd, stderr: "pipe", env: { HUGR_MCP_TEXT_MODE: mode, HUGR_TF_PLAN_ALIAS_KEY: key.toString("hex") } });
    try {
      await client.connect(transport);
      const list = await client.listTools();
      expect(list.tools.map(t => t.name)).toEqual([PLAN_DIFF_NAME]);
      expect(list.tools[0]?.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      const result = await client.callTool({ name: PLAN_DIFF_NAME, arguments: {} });
      expect(result).toMatchObject({ structuredContent: { protocol: "hugr/observation/1", tool: PLAN_DIFF_NAME, findings: {
        artifactRelation: "different_sha256", actionComparison: "complete_list_diff",
        differences: [{ key: alias(address), reviewed: { action: "update" }, selected: { action: "delete" } }],
      } } });
      expect(await client.callTool({name: PLAN_DIFF_NAME, arguments: { path: secret }})).toEqual(errorResult("invalid_arguments"));
      expect(JSON.stringify(result)).not.toContain(secret);
      expect(JSON.stringify(result)).not.toContain(address);
      return result;
    } finally { await client.close(); }
  };
  expect(await run("summary")).toEqual(await run("json"));
}));
