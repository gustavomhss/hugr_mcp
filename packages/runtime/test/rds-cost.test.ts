import { describe,it,expect,vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildRdsCostReport } from "@hugr/aws-rds/cost-review/report";
import { createRdsCostCandidate } from "../src/candidates/rds-cost.js";
import { createLocalServer } from "../src/server.js";
import type { ResultTextMode } from "../src/result-text.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { buildRegistry,type Catalog } from "../src/registry.js";
import { qualifiedTools } from "../src/qualified.js";
const id="aws-rds/db_cost_optimizer",name="aws_rds_db_cost_optimizer";
const scope={region:"us-east-1",instanceIds:["db-a","db-b"],includeReservations:false};
function session(empty=false){
  const reader={
    region:async()=>"us-east-1",
    instance:vi.fn(async(id:string,_signal:AbortSignal)=>({DBInstances:empty?[]:[{
      DBInstanceIdentifier:id,DBInstanceClass:"db.m5.large",StorageType:id==="db-a"?"gp2":"gp3",AllocatedStorage:50,
    }]})),
    reservations:vi.fn(async(_marker:string|undefined,_signal:AbortSignal)=>({ReservedDBInstances:[]})),
  };
  return {reader,readReport:vi.fn((signal:AbortSignal)=>buildRdsCostReport(scope,reader,signal,()=>new Date("2026-01-01T00:00:00Z"))),close:vi.fn()};
}
async function withCandidate<T>(tool:ReturnType<typeof createRdsCostCandidate>,fn:(client:Client)=>Promise<T>,textMode:ResultTextMode="json"){
  // Synthetic test catalog only; production inventory is not changed.
  const catalog:Catalog={schemaVersion:1,tools:[{id,status:"qualified",mcpName:name,contractVersion:"hugr/1",evidence:"evidence/test-fixture.md"}],designs:[],unresolvedRefactorNames:[]};
  const server=createLocalServer(buildRegistry(catalog,[tool]),{textMode});
  const client=new Client({name:"rds-pilot-test",version:"0.1.0"});
  const [ct,st]=InMemoryTransport.createLinkedPair();
  try{await server.connect(st);await client.connect(ct);return await fn(client);}
  finally{await client.close();await server.close();}
}
describe("isolated RDS cost candidate MCP integration",()=>{
  it("does not register the unqualified live candidate in production",()=>{
    expect(qualifiedTools.some(t=>t.descriptor.name===name)).toBe(false);
    expect(qualifiedTools.filter(t=>t.id===id).map(t=>t.descriptor.name)).toEqual(["aws_rds_cost_review_snapshot"]);
  });
  it("publishes a validated result through the SDK client",async()=>{
    const s=session();
    await withCandidate(createRdsCostCandidate(s),async client=>{
      const list=await client.listTools();
      expect(list.tools.map(t=>t.name)).toEqual([name]);
      expect(list.tools[0]?.annotations).toMatchObject({readOnlyHint:true,destructiveHint:false,openWorldHint:true});
      const result=await client.callTool({name,arguments:{}});
      expect(result).toMatchObject({structuredContent:{protocol:"hugr/1",tool:name,decision:{score:50,confidence:1},findings:{selectedInstances:["db-a","db-b"],calls:{instance:2,reservation:0}}}});
      expect(result.isError).not.toBe(true);
    });
    expect(s.reader.instance).toHaveBeenCalledTimes(2);
    expect(s.reader.reservations).not.toHaveBeenCalled();
  });
  it("rejects model-supplied scope or credentials before reading any resources",async()=>{
    const s=session();
    await withCandidate(createRdsCostCandidate(s),async client=>{
      const result=await client.callTool({name,arguments:{instanceIds:["db-other"],region:"eu-west-1",secretAccessKey:"fixture"}});
      expect(result).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
    });
    expect(s.readReport).not.toHaveBeenCalled();
  });
  it("returns a fixed error when no local session is configured",async()=>{
    await withCandidate(createRdsCostCandidate(null),async client=>{
      expect(await client.callTool({name,arguments:{}})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"not_configured"}'}]});
    });
  });
  it("does not publish a numerical score when observations are unavailable",async()=>{
    const s=session(true);
    await withCandidate(createRdsCostCandidate(s),async client=>{
      const result=await client.callTool({name,arguments:{}});
      expect(result).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'}]});
      expect(result).not.toHaveProperty("structuredContent");
    });
  });
});

describe("RDS candidate transport benchmark",()=>{
  for(const scenario of ["complete","reservation_unavailable"] as const){
    it("measures both text policies on identical canonical RDS evidence: "+scenario,async()=>{
      const fixtures=[
        {DBInstanceIdentifier:"db-a",DBInstanceClass:"db.r4.large",StorageType:"gp2",AllocatedStorage:50},
        {DBInstanceIdentifier:"db-b",DBInstanceClass:"db.m5.large",StorageType:"gp3",AllocatedStorage:50},
      ];
      const benchmarkScope={...scope,includeReservations:true};
      const makeSession=()=>({
        readReport:(signal:AbortSignal)=>buildRdsCostReport(benchmarkScope,{
          region:async()=>"us-east-1",
          instance:async(id:string)=>({DBInstances:fixtures.filter(row=>row.DBInstanceIdentifier===id)}),
          reservations:async()=>{
            if(scenario==="reservation_unavailable")throw Error("403");
            return {ReservedDBInstances:[{ReservedDBInstanceId:"fixture-reservation",DBInstanceClass:"db.m5.large",State:"active",DBInstanceCount:1}]};
          },
        },signal,()=>new Date("2026-01-01T00:00:00Z")),
        close:()=>{},
      });
      const tool=()=>createRdsCostCandidate(makeSession());
      const invoke=(client:Client)=>client.callTool({name,arguments:{}});
      const full=CallToolResultSchema.parse(await withCandidate(tool(),invoke,"json"));
      const summary=CallToolResultSchema.parse(await withCandidate(tool(),invoke,"summary"));
      expect(full.isError).not.toBe(true);
      expect(summary.isError).not.toBe(true);
      expect(summary.structuredContent).toEqual(full.structuredContent);
      expect(full.structuredContent).toMatchObject({decision:{score:50,confidence:1},impact:{estimated_cost_usd:null},findings:{reservationContext:{state:scenario==="complete"?"complete":"unavailable"}}});
      const fullBytes=Buffer.byteLength(JSON.stringify(full),"utf8");
      const summaryBytes=Buffer.byteLength(JSON.stringify(summary),"utf8");
      expect(summaryBytes).toBeLessThan(fullBytes);
      console.info("HUGR_RDS_MCP_BENCHMARK "+JSON.stringify({scenario,fullBytes,summaryBytes,summaryReductionPercent:Math.round((1-summaryBytes/fullBytes)*10000)/100}));
    });
  }
});
