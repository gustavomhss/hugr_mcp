// Synthetic operator view. Supply known identifiers explicitly, without a model.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { createLocalServer } from "../../src/server.js";
import { target } from "./check-cases.js";
import { pairedFixture } from "./paired.js";
import type { Trial } from "./model-tasks.js";

export async function deliver(task: Trial) {
  const setup = pairedFixture(task, "revised");
  const tool = setup.tools[0]!;
  const name = tool.descriptor.name;
  const server = createLocalServer(new Map([[name, tool]]));
  const client = new Client({ name: "offline-operator", version: "1" });
  const [local, remote] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(remote);
    await client.connect(local);
    const args = name === "inspect_grouping" ? { serviceName: "Checkout" }
      : { deploymentId: target.deploymentId, alias: target.alias };
    const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
    if (result.isError || !result.structuredContent) throw Error("Pilot report unavailable");
    return { name, report: result.structuredContent, coverage: setup.coverage() };
  } finally {
    await client.close();
    await server.close();
  }
}
