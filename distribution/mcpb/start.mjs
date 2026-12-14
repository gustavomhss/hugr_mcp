// MCPB only supplies a case path. Dispatch to the unchanged operational launcher.
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const selected = process.argv[2];
if (process.argv.length > 3 || (selected && !isAbsolute(selected))) {
  process.stderr.write("Choose an absolute investigation case path or leave it empty for the demo.\n");
  process.exit(1);
}
process.argv = [process.execPath, fileURLToPath(new URL("./bin/hugr-mcp.mjs", import.meta.url)),
  "--investigate", selected || fileURLToPath(new URL("./investigation.json", import.meta.url))];
await import("./bin/hugr-mcp.mjs");
