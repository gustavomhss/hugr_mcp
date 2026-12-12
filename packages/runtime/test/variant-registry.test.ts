import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { expect, it } from "vitest";
import { fixtureCatalog, makeFixtureTool } from "./fixture.js";
import { buildRegistry, catalogSchema, type Catalog } from "../src/registry.js";
import { loadCatalog } from "../src/catalog.js";
import { qualifiedTools } from "../src/qualified.js";

function variants(status: "candidate" | "qualified" = "candidate") {
  const catalog = fixtureCatalog();
  const row = catalog.tools[0]!;
  row.qualificationScope = "offline_snapshot";
  row.connected = {
    status, mcpName: "fixture_connected", qualificationScope: "provider_read_only",
    evidence: "evidence/fixture-connected.md", contractVersion: "hugr/1",
  };
  const raw = makeFixtureTool();
  const entry = (name: string, openWorldHint: boolean) => ({
    ...raw, descriptor: { ...raw.descriptor, name,
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint } },
  });
  return {
    catalog, row, offline: entry(row.mcpName!, false), connected: entry(row.connected.mcpName, true),
  };
}

it("allows an independently qualified read variant only with a host-supplied entry", () => {
  const { catalog, offline, connected } = variants("qualified");
  const parsed = catalogSchema.parse(catalog);
  expect([...buildRegistry(parsed, [offline]).keys()]).toEqual([offline.descriptor.name]);
  expect([...buildRegistry(parsed, [offline], [connected]).keys()]).toEqual([
    offline.descriptor.name, connected.descriptor.name,
  ]);
  expect(() => buildRegistry(parsed, [], [connected])).toThrow("registry incomplete");
  expect(() => buildRegistry(parsed, [offline, connected])).toThrow("registry differs");
  expect(() => buildRegistry(parsed, [offline], [connected, connected])).toThrow("invalid connected");
  expect(() => buildRegistry(parsed, [offline], [{ ...connected, id: "other/unit" }])).toThrow();
  for (const patch of [{ openWorldHint: false }, { readOnlyHint: false }, { destructiveHint: true }]) {
    const descriptor = { ...connected.descriptor, annotations: { ...connected.descriptor.annotations, ...patch } };
    expect(() => buildRegistry(parsed, [offline], [{ ...connected, descriptor }])).toThrow("invalid connected");
  }
});

it("reserves names without exposing candidates or reusing proof", () => {
  const { catalog, row, offline, connected } = variants();
  expect(() => buildRegistry(catalog, [offline], [connected])).toThrow("invalid connected");
  const original = row.connected!;
  for (const patch of [
    { mcpName: row.mcpName }, { evidence: row.evidence }, { evidence: "evidence/../bad.md" },
    { qualificationScope: "offline_snapshot" }, { status: "invalid" }, { contractVersion: "legacy" },
  ]) {
    const broken = { ...catalog, tools: [{ ...row, connected: { ...original, ...patch } }] };
    expect(() => buildRegistry(broken as Catalog, [offline])).toThrow();
  }
  catalog.tools[1]!.connected = original;
  expect(() => buildRegistry(catalog, [offline])).toThrow("separate name");
});

const launcher = fileURLToPath(new URL("../bin/hugr-mcp.mjs", import.meta.url));
const run = promisify(execFile);
const provider = "aws-rds";
const args = ["--provider", provider];

it("keeps catalog, discovery and invocation in the same offline provider selection", async () => {
  const catalog = await loadCatalog();
  const all = buildRegistry(catalog, qualifiedTools);
  const expected = [...all].filter(([, t]) => t.id.startsWith(provider + "/")).map(([n]) => n).sort();
  const staged = catalog.tools.find(t => t.id === "aws-rds/db_cost_optimizer")!.connected!;
  expect(staged.status).toBe("candidate");
  const { stdout } = await run(process.execPath, [launcher, "--catalog", ...args]);
  const report = JSON.parse(stdout);
  expect(report.provider).toBe(provider);
  expect(report.qualified.map((t: { name: string }) => t.name).sort()).toEqual(expected);

  const client = new Client({ name: "provider-selection", version: "1" });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [launcher, ...args] }));
    const result = await client.listTools();
    expect(result.tools.map(t => t.name).sort()).toEqual(expected);
    for (const name of [staged.mcpName, "stripe_price_migration_snapshot"]) {
      expect(await client.callTool({ name, arguments: {} })).toMatchObject({
        isError: true, content: [{ type: "text", text: '{"error":"unknown_tool"}' }],
      });
    }
    expect(await client.callTool({ name: expected[0]!, arguments: {} })).toMatchObject({
      isError: true, content: [{ type: "text", text: '{"error":"invalid_arguments"}' }],
    });
    console.info("HUGR_OFFLINE_PROVIDER", JSON.stringify({
      provider, listed: result.tools.length, discoveryBytes: Buffer.byteLength(JSON.stringify(result)),
    }));
  } finally {
    await client.close();
  }
}, 30000);

it("rejects an empty or unknown selection instead of defaulting to all tools", async () => {
  for (const flags of [["--provider"], ["--provider", "unknown"], ["--provider", ""], [...args, ...args]]) {
    await expect(run(process.execPath, [launcher, "--catalog", ...flags])).rejects.toMatchObject({
      code: 1, stdout: "",
    });
  }
}, 30000);
