import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
const name="aws_rds_cost_review_snapshot";
const cwd=fileURLToPath(new URL("..",import.meta.url)),fixture=fileURLToPath(new URL("./rds-offline-fixture-server.ts",import.meta.url)),production=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
const input={scopeAlias:"sample",capturedAt:500,selectedInstanceIds:["a","b","c"],
  instances:{state:"partial",records:[{id:"a",instanceClass:"db.r4.large",storageType:"gp2",allocatedGiB:50},{id:"b",instanceClass:"db.m5.large",storageType:"gp3",allocatedGiB:50}]},
  reservations:null,
};
async function child<T>(entry:string,args:string[],fn:(client:Client)=>Promise<T>){
  const client=new Client({name:"rds-offline-test",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe"});
  try{await client.connect(transport);return await fn(client);}finally{await client.close();}
}
const call=async(client:Client,tool:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name:tool,arguments:args}));
const bytes=(v:unknown)=>Buffer.byteLength(JSON.stringify(v),"utf8");
describe("RDS offline snapshot over isolated stdio",()=>{
  it("preserves canonical observations in both text modes",async()=>{
    const run=(mode:string)=>child(fixture,[mode],async client=>{
      const list=await client.listTools();
      expect(list.tools.map(t=>t.name)).toEqual([name]);
      expect(list.tools[0]?.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
      const r=await call(client,name,input);
      expect(r.isError).not.toBe(true);
      expect(r.structuredContent).toMatchObject({tool:name,decision:{score:50,verdict:"partial_configuration_observations"},findings:{missingInstanceIds:["c"],reservations:null,counts:{selected:3,observed:2,assessable:2,flaggedAssessable:1}}});
      return r;
    });
    const full=await run("json"),summary=await run("summary");
    expect(summary.structuredContent).toEqual(full.structuredContent);
    expect(bytes(summary)).toBeLessThan(bytes(full));
    console.info("HUGR_RDS_OFFLINE_STDIO "+JSON.stringify({fullBytes:bytes(full),summaryBytes:bytes(summary),structuredBytes:bytes(full.structuredContent),providerCalls:0}));
  });
  it("rejects out-of-scope observations, credentials and insufficient evidence",async()=>{
    await child(fixture,["summary"],async client=>{
      const bad=await call(client,name,{...input,accessKey:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await call(client,name,{...input,selectedInstanceIds:["a"]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(await call(client,name,{...input,instances:{state:"unavailable",records:[]}})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes the reviewed offline RDS tool without exposing the live pilot",async()=>{
    await child(production,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      expect(names).toContain(name);
      const r=await call(client,name,input);
      expect(r.isError).not.toBe(true);
      expect(r.structuredContent).toMatchObject({tool:name,decision:{score:50,verdict:"partial_configuration_observations"},findings:{missingInstanceIds:["c"],reservations:null,counts:{selected:3,observed:2,assessable:2,flaggedAssessable:1}}});
      for(const tool of ["aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(tool);expect(await call(client,tool,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("aws_cloudwatch_metric_statistics_snapshot");
    });
  });

  it("retains 24 distinct maximum-length classes and all reservation evidence in production",async()=>{
    await child(production,[],async client=>{
      const alias=(p:string,i:number)=>p+String(i).padStart(2,"0")+"x".repeat(45);
      const className=(i:number)=>"db.r4."+String(i).padStart(2,"0")+"x".repeat(52);
      const records=Array.from({length:24},(_,i)=>({id:alias("i",i),instanceClass:className(i),storageType:"gp2",allocatedGiB:1_000_000}));
      const reservations=Array.from({length:24},(_,i)=>({id:alias("r",i),instanceClass:className(i),active:true,count:1_000_000}));
      const q={scopeAlias:"s".repeat(48),capturedAt:4_102_444_800,selectedInstanceIds:records.map(r=>r.id),instances:{state:"complete",records},reservations:{state:"complete",records:reservations}};
      const result=await call(client,name,q);
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({tool:name,decision:{score:100,confidence:1},findings:{selectedInstanceIds:q.selectedInstanceIds,instances:q.instances,reservations:q.reservations,assessment:{
        findings:records.map((_r,i)=>({recordIndex:i,rules:["review_gp2_storage","review_older_class"]})),
        classCounts:records.map(r=>({instanceClass:r.instanceClass,observedInstances:1,observedActiveReservedUnits:1_000_000})),
      }}});
      expect(bytes(q)).toBeLessThanOrEqual(16_384);
      expect(bytes(result.structuredContent)).toBeLessThanOrEqual(20_000);
      console.info("HUGR_RDS_OFFLINE_PRODUCTION_BOUND "+JSON.stringify({instances:24,reservations:24,classes:24,inputBytes:bytes(q),structuredBytes:bytes(result.structuredContent)}));
    });
  });
});
