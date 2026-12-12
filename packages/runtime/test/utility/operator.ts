// Synthetic operator view. Supply known identifiers explicitly, without a model.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import type { LocalTool } from "../../src/registry.js";
import { createLocalServer } from "../../src/server.js";
import { operatorView } from "./operator-view.js";
import { target } from "./check-cases.js";
import { pairedFixture } from "./paired.js";
import type { Trial } from "./model-tasks.js";

export function viewFor(name: string) {
  if (name === "inspect_grouping") {
    const args = { serviceName: "Checkout" };
    return { args, view: operatorView({ name, args }) };
  }
  if (name !== "inspect_checks" && name !== "read_deployment_bundle") throw Error("Unexpected pilot");
  const { deploymentId, alias, projectId, branch, required } = target;
  const args = { deploymentId, alias };
  return { args, view: operatorView({ name, args, policy: { projectId, branch, required } }) };
}

// Keep raw evidence on the MCP client. Only the text forwarded to the model
// changes in the summary arm. A withheld view never replaces the tool result.
export function batchSession() {
  const name = "read_deployment_bundle";
  const { view } = viewFor(name);
  let projections = 0;
  function modelText(called: string) {
    if (called !== name) return undefined;
    const display = view.current();
    if (display.status !== "supported") return undefined;
    projections++;
    return JSON.stringify(display);
  }
  return { ...view, modelText, projections: () => projections };
}

export async function callPilot(tool: LocalTool, args: Record<string, unknown>) {
  const name = tool.descriptor.name;
  const server = createLocalServer(new Map([[name, tool]]));
  const client = new Client({ name: "offline-operator", version: "1" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(remote);
    await client.connect(local);
    return CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
  } finally {
    await client.close();
    await server.close();
  }
}

export async function deliver(task: Trial, verified = false) {
  const setup = pairedFixture(task, "revised");
  const tool = setup.tools[0]!;
  const name = tool.descriptor.name;
  const { args, view } = viewFor(name);
  const result = await callPilot(tool, args);
  if (verified) {
    view.capture(result, name, args);
    return { name, report: view.current(), coverage: setup.coverage() };
  }
  if (result.isError || !result.structuredContent) throw Error("Pilot report unavailable");
  return { name, report: result.structuredContent, coverage: setup.coverage() };
}
