// Synthetic read-only MCP baseline; never registered in the product.
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
const runtimeRequire = createRequire(new URL("../../packages/runtime/package.json", import.meta.url));
const { Server } = await import(runtimeRequire.resolve("@modelcontextprotocol/sdk/server/index.js"));
const { StdioServerTransport } = await import(runtimeRequire.resolve("@modelcontextprotocol/sdk/server/stdio.js"));
const { ListToolsRequestSchema, CallToolRequestSchema } = await import(runtimeRequire.resolve("@modelcontextprotocol/sdk/types.js"));
const sources = JSON.parse(await readFile(process.argv[2], "utf8"));
const descriptor = {
  name: "source_read",
  description: "Read one page of this task's synthetic raw observations. Continue with nextCursor if needed. No analysis or normalization is performed.",
  inputSchema: { type: "object", additionalProperties: false, properties: {
    sourceId: { type: "string" }, cursor: { anyOf: [{ type: "string" }, { type: "null" }] },
  }, required: ["sourceId"] },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
};
const server = new Server({ name: "utility48-synthetic-sources", version: "1.0.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [descriptor] }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const args = params.arguments ?? {};
  const source = sources.find(s => s.id === args.sourceId);
  const index = source?.pages.findIndex(p => p.cursor === (args.cursor ?? null)) ?? -1;
  if (params.name !== descriptor.name || Object.keys(args).some(k => !["sourceId", "cursor"].includes(k)) || index < 0) {
    return { isError: true, content: [{ type: "text", text: JSON.stringify({ error: "invalid_source_or_cursor" }) }] };
  }
  return {
    content: [{ type: "text", text: "Raw synthetic page is in structuredContent; no analysis has been applied." }],
    structuredContent: { sourceId: source.id, data: source.pages[index].data, nextCursor: source.pages[index + 1]?.cursor ?? null },
  };
});
await server.connect(new StdioServerTransport());
