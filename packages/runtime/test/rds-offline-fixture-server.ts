// Test-only stdio process. Imports the offline implementation only.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createRdsOfflineCandidate } from "../src/candidates/rds-offline.js";
import { buildRegistry,type Catalog } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { readResultTextMode } from "../src/result-text.js";
const tool=createRdsOfflineCandidate(()=>new Date("2026-01-01T00:00:00Z"));
const catalog:Catalog={schemaVersion:1,tools:[{id:tool.id,status:"qualified",mcpName:tool.descriptor.name,contractVersion:"hugr/1",qualificationScope:"offline_snapshot",evidence:"evidence/synthetic-test-only.md"}],designs:[],unresolvedRefactorNames:[]};
await createLocalServer(buildRegistry(catalog,[tool]),{textMode:readResultTextMode(process.argv[2])}).connect(new StdioServerTransport());
