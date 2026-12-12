import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadCatalog, summarizeCatalog } from "./catalog.js";
import { buildRegistry } from "./registry.js";
import { createLocalServer } from "./server.js";
import { qualifiedTools } from "./qualified.js";
import { readResultTextMode } from "./result-text.js";
import { parseCliArgs, selectTools } from "./tool-selection.js";

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const catalog = await loadCatalog();
  const registry = buildRegistry(catalog, qualifiedTools);
  if (args.mode === "catalog") {
    process.stdout.write(JSON.stringify(summarizeCatalog(catalog), null, 2) + "\n");
    return;
  }
  const server = createLocalServer(selectTools(registry, args.names), {textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE)});
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR MCP startup failed. Check the local installation, qualified catalog and arguments (--catalog alone or repeated --tool <name>).\n");
  process.exitCode = 1;
});
