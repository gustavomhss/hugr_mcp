import { strict as assert } from "node:assert";
import { setImmediate } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { createLocalServer, DEFAULT_MAX_ACTIVE } from "../../../src/server.js";
import type { LocalTool } from "../../../src/registry.js";

export const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));

// Logical SDK objects, as in Utility48. Argument bytes are already in requestBytes.
export async function invoke(client: Client, name: string, args: Record<string, unknown>) {
  const params = { name, arguments: args };
  const result = CallToolResultSchema.parse(await client.callTool(params));
  assert(!JSON.stringify(result).includes("private-fixture"));
  return { result, cost: {
    argumentBytes: bytes(args), requestBytes: bytes({ method: "tools/call", params }), resultBytes: bytes(result),
  } };
}

// Discover each group once. Measure the full listing, without allocating its
// shared framing to individual tools. Every session keeps the runtime cap.
export async function dispatch<T extends { tool: LocalTool }, R>(
  calls: T[], execute: (client: Client, call: T) => Promise<R>,
) {
  let active = 0, peak = 0;
  const sessions = [];
  for (let i = 0; i < calls.length; i += DEFAULT_MAX_ACTIVE) {
    const group = calls.slice(i, i + DEFAULT_MAX_ACTIVE);
    const tools = group.map(({ tool }) => ({
      ...tool, async invoke(raw: unknown, signal: AbortSignal) {
        peak = Math.max(peak, ++active);
        try {
          await setImmediate(); // Show overlap without making latency claims.
          return await tool.invoke(raw, signal);
        } finally { active--; }
      },
    }));
    const server = createLocalServer(new Map(tools.map(t => [t.descriptor.name, t])));
    const client = new Client({ name: "offline-operations", version: "1" });
    sessions.push({ server, client, group });
  }
  try {
    const discovery = await Promise.all(sessions.map(async ({ server, client, group }) => {
      const [local, remote] = InMemoryTransport.createLinkedPair();
      await server.connect(remote);
      await client.connect(local);
      const listing = await client.listTools();
      assert.deepEqual(listing.tools.map(t => t.name).sort(), group.map(c => c.tool.descriptor.name).sort());
      return { requestBytes: bytes({ method: "tools/list", params: {} }), resultBytes: bytes(listing) };
    }));
    const rows = await Promise.all(sessions.flatMap(({ client, group }) => group.map(call => execute(client, call))));
    assert.equal(peak, calls.length, "all targets should overlap across isolated sessions");
    return { rows, peak, sessions: sessions.length, discovery };
  } finally {
    await Promise.all(sessions.map(async ({ client, server }) => {
      try { await client.close(); } finally { await server.close(); }
    }));
  }
}
