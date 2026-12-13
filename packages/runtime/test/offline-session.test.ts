import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { expect, it } from "vitest";
import { fixtureCatalog, fixtureName, makeFixtureTool } from "./fixture.js";
import { offlineSession } from "../src/offline-session.js";
import { summarizeCatalog } from "../src/catalog.js";

const fixture = makeFixtureTool();
it("preserves the entire validated catalog without flags", () => {
  const catalog = fixtureCatalog();
  const { registry, preview } = offlineSession(catalog, [fixture], []);
  expect([...registry.keys()]).toEqual([fixtureName]);
  expect(preview()).toEqual(summarizeCatalog(catalog));
});

it.each([
  ["--tools"], ["--tools", ""], ["--tools", fixtureName + ","], ["--tools", "," + fixtureName],
  ["--tools", fixtureName + ",unknown"], ["--tools", fixtureName + "," + fixtureName],
  ["--tools", " " + fixtureName], ["--tools", "*"], ["--tools", fixture.id],
  ["--tools", fixtureName, "--provider", "fixture"], ["--tools", fixtureName, "--tools", fixtureName],
  ["--tools", fixtureName + ",fixture_connected"],
].map(args => ({ args })))("rejects the entire invalid selection $args", ({ args }) => {
  const catalog = fixtureCatalog();
  catalog.tools[0]!.connected = {
    status: "qualified", contractVersion: "hugr/1", qualificationScope: "provider_read_only",
    mcpName: "fixture_connected", evidence: "evidence/connected.md",
  };
  expect(() => offlineSession(catalog, [fixture], args)).toThrow();
});

it("cannot hide an unregistered entry by naming only working tools", () => {
  const catalog = fixtureCatalog();
  catalog.tools.push({ ...catalog.tools[0]!, id: "fixture/unbound", mcpName: "fixture_unbound" });
  expect(() => offlineSession(catalog, [fixture], ["--tools", fixtureName])).toThrow("registry incomplete");
});

const names = ["stripe_payment_attempt_outcome_snapshot", "aws_rds_event_volume_snapshot",
  "pd_related_review_coverage_snapshot"];
const launcher = fileURLToPath(new URL("../bin/hugr-mcp.mjs", import.meta.url));
const flags = ["--tools", names.join(",")];
it("previews a cross-provider set of exact MCP names", async () => {
  const { stdout } = await promisify(execFile)(process.execPath, [launcher, "--catalog", ...flags]);
  const preview = JSON.parse(stdout);
  expect(preview.tools).toEqual(names);
  expect(preview.qualified.map((t: { name: string }) => t.name).sort()).toEqual([...names].sort());
});

it("uses the same names for discovery and invocation over stdio", async () => {
  const client = new Client({ name: "offline-session", version: "1" });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [launcher, ...flags] }));
    const listed = await client.listTools();
    expect(listed.tools.map(t => t.name).sort()).toEqual([...names].sort());
    for (const name of names) {
      expect(await client.callTool({ name, arguments: {} })).toMatchObject({
        isError: true, content: [{ type: "text", text: '{"error":"invalid_arguments"}' }],
      });
    }
    for (const name of ["aws_rds_db_cost_optimizer", "aws_rds_cost_review_snapshot"]) {
      expect(await client.callTool({ name, arguments: {} })).toMatchObject({
        isError: true, content: [{ type: "text", text: '{"error":"unknown_tool"}' }],
      });
    }
    console.info("HUGR_SELECTED_TOOLS", JSON.stringify({ names, bytes: Buffer.byteLength(JSON.stringify(listed)) }));
  } finally {
    await client.close();
  }
});

it.each([
  ["--tools", fixtureName, "--tool", fixtureName],
  ["--provider", "fixture", "--tool", fixtureName],
].map(args => ({ args })))("rejects a repeatable flag mixed into a preview filter $args", ({ args }) => {
  expect(() => offlineSession(fixtureCatalog(), [fixture], args)).toThrow();
});
