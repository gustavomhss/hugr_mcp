import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadCatalog } from "./catalog.js";
import { offlineSession } from "./offline-session.js";
import { createLocalServer } from "./server.js";
import { qualifiedTools } from "./qualified.js";
import { readResultTextMode } from "./result-text.js";
import { parseCliArgs, selectTools } from "./tool-selection.js";

async function main() {
  const args = process.argv.slice(2);
  const catalogOnly = args[0] === "--catalog";
  if (catalogOnly) args.shift();
  // The repeatable --tool form is serve-only and cannot mix with preview filters.
  let names: readonly string[] | undefined;
  if (args[0] === "--tool") {
    const exact = parseCliArgs(args);
    if (catalogOnly || exact.mode !== "serve") throw Error("invalid CLI arguments");
    names = exact.names;
  }
  const { registry, preview } = offlineSession(await loadCatalog(), qualifiedTools, names ? [] : args);
  if (catalogOnly) {
    process.stdout.write(JSON.stringify(preview(), null, 2) + "\n");
    return;
  }
  const server = createLocalServer(selectTools(registry, names), {textMode:readResultTextMode(process.env.HUGR_MCP_TEXT_MODE)});
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR MCP startup failed. Check the local installation, qualified catalog and arguments (--catalog alone or repeated --tool <name>).\n");
  process.exitCode = 1;
});
