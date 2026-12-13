// Minimal source MCP. One call returns all normalized, authorized rows.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(new URL("../../packages/runtime/package.json", import.meta.url));
const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { ListToolsRequestSchema, CallToolRequestSchema } = require("@modelcontextprotocol/sdk/types.js");
const server = new Server({name:"timings",version:"1"},{capabilities:{tools:{}}});
const { data } = JSON.parse(readFileSync(process.argv[2])).sources[0];
const name = "list_timings";
server.setRequestHandler(ListToolsRequestSchema, async () => ({tools:[{
  name, description:"All measured durations by route in milliseconds. The split starts the second window.",
  inputSchema:{type:"object",properties:{service:{type:"string"},start:{type:"integer"},split:{type:"integer"},end:{type:"integer"}},required:["service","start","split","end"],additionalProperties:false},
}]}));
server.setRequestHandler(CallToolRequestSchema, async request => {
  const query = request.params.arguments;
  if (request.params.name !== name || query?.service !== data.service || !(query.start < query.split && query.split < query.end)) throw Error("Unexpected request");
  const structuredContent = {data,query};
  return {structuredContent,content:[{type:"text",text:JSON.stringify(structuredContent)}]};
});
await server.connect(new StdioServerTransport());
