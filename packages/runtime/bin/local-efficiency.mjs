#!/usr/bin/env node
// Checkout-only candidate launcher. Stable CLI and public registry are unchanged.
import { isAbsolute } from "node:path";
await import("tsx");
const { loadFile } = await import("../providers/files.mjs");
const { efficiencyPlan, investigateEfficiency } = await import("../providers/efficiency-investigations.mjs");
const { CollectionFailure } = await import("../providers/transport.mjs");
try {
  const [flag, path, extra] = process.argv.slice(2);
  if (extra !== undefined || !path || !isAbsolute(path) || !["--plan","--serve"].includes(flag)) throw new CollectionFailure("invalid_config");
  const c = await loadFile(path);
  if(flag==="--plan") process.stdout.write(JSON.stringify(efficiencyPlan(c),null,2)+"\n");
  else {
    const { createLocalServer }=await import("../src/server.ts");
    const { readResultTextMode }=await import("../src/result-text.ts");
    const { StdioServerTransport }=await import("@modelcontextprotocol/sdk/server/stdio.js");
    const registry=await investigateEfficiency(c);
    const server=createLocalServer(registry,{serverInfo:{name:"hugr-mcp-efficiency-candidate",version:"0.1.0"},textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE)});
    await server.connect(new StdioServerTransport());
  }
} catch(e) {
  const codes=new Set(["invalid_config","not_configured","access_denied","timeout","invalid_observation","invalid_response","rate_limited"]);
  process.stderr.write("EFF candidate failed to start ("+(e instanceof CollectionFailure&&codes.has(e.code)?e.code:"invalid_setup")+"). Review the private host case and read-only selection.\n");
  process.exitCode=1;
}
