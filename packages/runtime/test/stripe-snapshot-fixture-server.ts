// Test-only offline child process: no network, credentials or production imports.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createStripeSnapshotCandidates } from "../src/candidates/stripe-snapshots.js";
import { buildRegistry,type Catalog } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { readResultTextMode } from "../src/result-text.js";

const tools=createStripeSnapshotCandidates(()=>new Date("2026-01-01T00:00:00Z"));
const catalog:Catalog={
  schemaVersion:1,
  tools:tools.map(t=>({id:t.id,status:"qualified",contractVersion:"hugr/1",mcpName:t.descriptor.name,evidence:"evidence/synthetic-test-only.md"})),
  designs:[],unresolvedRefactorNames:[],
};
const server=createLocalServer(buildRegistry(catalog,tools),{textMode:readResultTextMode(process.argv[2])});
await server.connect(new StdioServerTransport());
