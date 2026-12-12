import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadCatalog, summarizeCatalog } from "./catalog.js";
import { buildRegistry } from "./registry.js";
import { createLocalServer } from "./server.js";
import { qualifiedTools } from "./qualified.js";
import { readResultTextMode } from "./result-text.js";

async function main() {
  const args = process.argv.slice(2);
  const catalogOnly = args[0] === "--catalog";
  if (catalogOnly) args.shift();
  if (args.length && (args.length !== 2 || args[0] !== "--provider")) throw Error("unsupported CLI argument");
  const provider = args[1];
  const catalog = await loadCatalog();
  // Check the entire compiled registry before narrowing either discovery or calls.
  const all = buildRegistry(catalog, qualifiedTools);
  const registry = provider === undefined ? all
    : new Map([...all].filter(([, entry]) => entry.id.split("/")[0] === provider));
  if (registry.size === 0 && provider !== undefined) throw Error("unknown or empty provider");
  if (catalogOnly) {
    const summary = summarizeCatalog(catalog);
    const output = provider === undefined ? summary : {
      provider, qualified: summary.qualified.filter(t => t.name !== undefined && registry.has(t.name)),
    };
    process.stdout.write(JSON.stringify(output, null, 2) + "\n");
    return;
  }
  const server = createLocalServer(registry, {textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE)});
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR MCP startup failed. Check the local installation and qualified catalog.\n");
  process.exitCode = 1;
});
