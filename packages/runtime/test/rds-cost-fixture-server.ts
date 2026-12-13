// Test-only child process. Fixed synthetic credentials and observations.
// No production catalog or environment credentials are read. The SDK send
// method is replaced before the candidate exists; no network is required.
import { RDSClient, DescribeDBInstancesCommand } from "@aws-sdk/client-rds";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createRdsCostSession } from "@hugr/aws-rds/cost-review";
import { createRdsEvidenceCandidate } from "../src/candidates/rds-cost-evidence.js";
import { createRdsCostCandidate } from "../src/candidates/rds-cost.js";
import { buildRegistry, type Catalog } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { readResultTextMode } from "../src/result-text.js";

const scenario=process.argv[2];
if(!["complete","unavailable","not_configured","partial_unscored"].includes(scenario??""))throw Error("invalid synthetic scenario");
const textMode=readResultTextMode(process.argv[3]);
const configured={
  HUGR_RDS_REGION:"us-east-1",
  HUGR_RDS_INSTANCE_IDS:"fixture-a,fixture-b",
  HUGR_RDS_ACCESS_KEY_ID:"synthetic-access",
  HUGR_RDS_SECRET_ACCESS_KEY:"synthetic-secret",
  HUGR_RDS_INCLUDE_RESERVATIONS:"false",
};
const session=createRdsCostSession(scenario==="not_configured"?{}:configured,config=>{
  const client=new RDSClient(config);
  const send=async(command:unknown)=>{
    if(!(command instanceof DescribeDBInstancesCommand))throw Error("unexpected synthetic operation");
    const id=command.input.DBInstanceIdentifier;
    if(id!=="fixture-a"&&id!=="fixture-b")throw Error("unexpected synthetic selection");
    if(scenario==="unavailable")throw new Error("403 synthetic-private-detail");
    if(scenario==="partial_unscored") {
      if(id==="fixture-b")throw new Error("403 synthetic-private-detail");
      return {DBInstances:[{DBInstanceIdentifier:id,StorageType:"gp2"}]};
    }
    return {DBInstances:[{
      DBInstanceIdentifier:id,DBInstanceClass:"db.m5.large",
      StorageType:id==="fixture-a"?"gp2":"gp3",AllocatedStorage:50,
    }]};
  };
  client.send=send as unknown as typeof client.send;
  return client;
});
const candidate=process.argv[4]==="retain-evidence"
  ? createRdsEvidenceCandidate(session) : createRdsCostCandidate(session);
const catalog:Catalog={schemaVersion:1,tools:[{
  id:candidate.id,status:"qualified",contractVersion:"hugr/1",mcpName:candidate.descriptor.name,
  evidence:"evidence/synthetic-test-only.md",
}],designs:[],unresolvedRefactorNames:[]};
const server=createLocalServer(buildRegistry(catalog,[candidate]),{textMode});
server.onclose=()=>session?.close();
process.once("exit",()=>session?.close());
try{
  await server.connect(new StdioServerTransport());
}catch(error){
  session?.close();
  throw error;
}
