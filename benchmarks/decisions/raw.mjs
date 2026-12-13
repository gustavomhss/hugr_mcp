// Minimal source MCP. One call returns all normalized, authorized rows.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(new URL("../../packages/runtime/package.json", import.meta.url));
const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { ListToolsRequestSchema, CallToolRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const server = new Server({name:"observations",version:"1"},{capabilities:{tools:{}}});
const structuredContent = JSON.parse(readFileSync(process.argv[2],"utf8"));
const name = "read_case";
server.setRequestHandler(ListToolsRequestSchema, async () => ({tools:[{
  name,description:"Read all authorized observations and statement rows for this simulated case.",
  inputSchema:{type:"object",properties:{},additionalProperties:false},
}]}));
server.setRequestHandler(CallToolRequestSchema, async ({params}) => {
  if (params.name!==name || Object.keys(params.arguments ?? {}).length) throw Error("Unexpected request");
  return {structuredContent,content:[{type:"text",text:JSON.stringify(structuredContent)}]};
});
await server.connect(new StdioServerTransport());
