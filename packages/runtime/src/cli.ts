import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadCatalog, summarizeCatalog } from "./catalog.js";
import { buildRegistry } from "./registry.js";
import { createLocalServer } from "./server.js";
import { qualifiedTools } from "./qualified.js";
import { readResultTextMode } from "./result-text.js";

async function main() {
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 1 && args[0] === "--catalog")) throw new Error("unsupported CLI argument");
  const catalog = await loadCatalog();
  const registry = buildRegistry(catalog, qualifiedTools);
  if (args[0] === "--catalog") {
    process.stdout.write(JSON.stringify(summarizeCatalog(catalog), null, 2) + "\n");
    return;
  }
  const server = createLocalServer(registry, {textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE)});
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR MCP startup failed. Check the local installation and qualified catalog.\n");
  process.exitCode = 1;
});
