import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadCatalog } from "./catalog.js";
import { offlineSession } from "./offline-session.js";
import { createLocalServer } from "./server.js";
import { qualifiedTools } from "./qualified.js";
import { readResultTextMode } from "./result-text.js";

async function main() {
  const args = process.argv.slice(2);
  const catalogOnly = args[0] === "--catalog";
  if (catalogOnly) args.shift();
  const { registry, preview } = offlineSession(await loadCatalog(), qualifiedTools, args);
  if (catalogOnly) {
    process.stdout.write(JSON.stringify(preview(), null, 2) + "\n");
    return;
  }
  const server = createLocalServer(registry, {textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE)});
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR MCP startup failed. Check the local installation and qualified catalog.\n");
  process.exitCode = 1;
});
