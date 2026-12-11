// Test-only MCP subprocess for the isolated Lambda Function URL candidate.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { assessFunctionUrlPosture,FunctionUrlPostureInput,FunctionUrlPostureFindings,TOOL } from "@hugr/aws-lambda/function-url-posture-snapshot";
import { defineLocalTool,UnscoredSnapshotFailure,buildRegistry,type Catalog } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { readResultTextMode } from "../src/result-text.js";
const candidate=defineLocalTool({
  id:"aws-lambda/function_url_exposure",
  name:TOOL,
  description:"Offline candidate: assess supplied normalized Lambda Function URL authentication and resource-policy posture. No provider calls or AWS authorization proof.",
  input:FunctionUrlPostureInput,
  findings:FunctionUrlPostureFindings,
  openWorld:false,
  unscoredEvidence:true,
  async run(input){
    const result=assessFunctionUrlPosture(input,()=>new Date("2026-01-01T00:00:00Z"));
    if(result.kind==="not_scored")throw new UnscoredSnapshotFailure(result.findings);
    return result.envelope;
  },
});
const catalog:Catalog={schemaVersion:1,tools:[{id:candidate.id,status:"qualified",mcpName:TOOL,contractVersion:"hugr/1",qualificationScope:"offline_snapshot",evidence:"evidence/synthetic-test-only.md"}],designs:[],unresolvedRefactorNames:[]};
await createLocalServer(buildRegistry(catalog,[candidate]),{textMode:readResultTextMode(process.argv[2])}).connect(new StdioServerTransport());
