// Test-only synthetic stdio fixture.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createCommunicationInventoryProcessingCandidates } from "../src/candidates/communication-inventory-processing-snapshots.js";
import { buildRegistry,type Catalog } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { readResultTextMode } from "../src/result-text.js";
const tools=createCommunicationInventoryProcessingCandidates(()=>new Date("2026-01-01T00:00:00Z"));
const catalog:Catalog={schemaVersion:1,tools:tools.map(t=>({id:t.id,status:"qualified",mcpName:t.descriptor.name,contractVersion:"hugr/1",qualificationScope:"offline_snapshot",evidence:"evidence/synthetic-test-only.md"})),designs:[],unresolvedRefactorNames:[]};
await createLocalServer(buildRegistry(catalog,tools),{textMode:readResultTextMode(process.argv[2])}).connect(new StdioServerTransport());
