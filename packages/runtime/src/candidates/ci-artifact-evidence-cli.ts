// Explicit checkout-only candidate, not registered in the public tool set.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../server.js";
import { readResultTextMode } from "../result-text.js";
import { createCiArtifactEvidenceTool, CI_ARTIFACT_NAME } from "./ci-artifact-evidence.js";

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 5) throw Error("invalid configuration");
  const [scopeAlias, receiptPath, runPath, artifactListPath, archivePath] = args as [string, string, string, string, string];
  const tool = createCiArtifactEvidenceTool({ scopeAlias, receiptPath, runPath, artifactListPath, archivePath });
  const server = createLocalServer(new Map([[CI_ARTIFACT_NAME, tool]]), { textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE) });
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR GitHub Actions artifact evidence startup failed. Check scope alias, four absolute paths and text mode.\n");
  process.exitCode = 1;
});
