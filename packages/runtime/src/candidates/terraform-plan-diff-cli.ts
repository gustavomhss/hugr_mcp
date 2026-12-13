// Explicit, isolated local candidate. Never registered in the production CLI.
import { randomBytes } from "node:crypto";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createLocalServer } from "../server.js";
import { readResultTextMode } from "../result-text.js";
import { createPlanDiffTool, PLAN_DIFF_NAME } from "./terraform-plan-diff.js";

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 5) throw Error("invalid configuration");
  const [scopeAlias, reviewedArtifact, reviewedExport, selectedArtifact, selectedExport] = args as [string, string, string, string, string];
  const configured = process.env.HUGR_TF_PLAN_ALIAS_KEY;
  if (configured !== undefined && !/^[0-9a-fA-F]{64}$/.test(configured)) throw Error("invalid alias key");
  const key = configured === undefined ? randomBytes(32) : Buffer.from(configured, "hex");
  const tool = createPlanDiffTool({ scopeAlias, reviewedArtifact, reviewedExport, selectedArtifact, selectedExport }, key);
  key.fill(0);
  const server = createLocalServer(new Map([[PLAN_DIFF_NAME, tool]]), { textMode: readResultTextMode(process.env.HUGR_MCP_TEXT_MODE) });
  await server.connect(new StdioServerTransport());
}
main().catch(() => {
  process.stderr.write("HuGR Terraform plan evidence startup failed. Check scope alias, four absolute paths, text mode and optional local alias key.\n");
  process.exitCode = 1;
});
