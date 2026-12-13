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
  const selected = selectTools(registry, names);
  let textMode;
  try {
    textMode = readResultTextMode(process.env.HUGR_MCP_TEXT_MODE);
  } catch {
    process.stderr.write("HuGR MCP startup failed. Set HUGR_MCP_TEXT_MODE to json or summary, or unset it.\n");
    process.exitCode = 1;
    return;
  }
  const server = createLocalServer(selected, { textMode });
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR MCP startup failed. Check the installation and qualified names with --catalog. Use repeated --tool <name> for stdio, or one --provider <id> or --tools <name,...> filter.\n");
  process.exitCode = 1;
});
