// Test-only synthetic candidate registry. Production membership stays explicit.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createRecurrenceRelationshipThresholdCandidates } from "../src/candidates/recurrence-relationship-threshold-snapshots.js";
import { buildRegistry, type Catalog } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { readResultTextMode } from "../src/result-text.js";

const tools = createRecurrenceRelationshipThresholdCandidates(() => new Date("2026-01-01T00:00:00Z"));
const catalog: Catalog = {
  schemaVersion: 1,
  tools: tools.map(tool => ({
    id: tool.id,
    status: "qualified",
    mcpName: tool.descriptor.name,
    contractVersion: "hugr/1",
    qualificationScope: "offline_snapshot",
    evidence: "evidence/synthetic-test-only.md",
  })),
  designs: [],
  unresolvedRefactorNames: [],
};
await createLocalServer(buildRegistry(catalog, tools), {
  textMode: readResultTextMode(process.argv[2]),
}).connect(new StdioServerTransport());
