import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
const fields="pd_required_field_presence_snapshot",recovery="pd_service_recovery_snapshot";
const cwd=fileURLToPath(new URL("..",import.meta.url)),fixture=fileURLToPath(new URL("./pagerduty-snapshot-fixture-server.ts",import.meta.url)),production=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
const fieldInput={scopeAlias:"sample",capturedAt:500,requiredFields:["owner","purpose"],services:[
  {alias:"a",teamAlias:"team",fieldStates:["present","missing"]},
  {alias:"b",teamAlias:null,fieldStates:["unknown","present"]},
]};
const recoveryInput={cohortAlias:"sample",beforeAt:100,afterAt:200,services:[
  {alias:"a",kind:"business",before:"impacted",after:"operational"},
  {alias:"b",kind:"technical",before:"impacted",after:"impacted"},
  {alias:"c",kind:"business",before:"operational",after:"operational"},
]};
async function child<T>(entry:string,args:string[],fn:(client:Client)=>Promise<T>){
  const client=new Client({name:"pagerduty-snapshot-test",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe"});
  try{await client.connect(transport);return await fn(client);}finally{await client.close();}
}
const call=async(client:Client,name:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
const bytes=(v:unknown)=>Buffer.byteLength(JSON.stringify(v),"utf8");
describe("PagerDuty staged offline snapshots over stdio",()=>{
  it("preserves both snapshot results in both text policies",async()=>{
    const run=(mode:string)=>child(fixture,[mode],async client=>{
      const list=await client.listTools();expect(list.tools.map(t=>t.name)).toEqual([fields,recovery]);
      for(const t of list.tools)expect(t.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
      const f=await call(client,fields,fieldInput),r=await call(client,recovery,recoveryInput);
      expect(f.isError).not.toBe(true);expect(r.isError).not.toBe(true);
      expect(f.structuredContent).toMatchObject({tool:fields,decision:{score:33.33,confidence:0.75},findings:{counts:{known:3,missing:1,unknown:1}}});
      expect(r.structuredContent).toMatchObject({tool:recovery,decision:{score:50,confidence:1},findings:{counts:{recovered:1,comparablePriorImpacted:2}}});
      return [f,r];
    });
    const full=await run("json"),summary=await run("summary");
    for(const [i,name] of [fields,recovery].entries()){
      const f=full[i]!,s=summary[i]!;
      expect(s.structuredContent).toEqual(f.structuredContent);expect(bytes(s)).toBeLessThan(bytes(f));
      console.info("HUGR_PD_STDIO_BENCHMARK "+JSON.stringify({tool:name,fullBytes:bytes(f),summaryBytes:bytes(s),structuredBytes:bytes(f.structuredContent),providerCalls:0}));
    }
  });
  it("rejects raw field values and refuses to score unknown-only observations",async()=>{
    await child(fixture,["summary"],async client=>{
      const bad=await call(client,fields,{...fieldInput,services:[{...fieldInput.services[0],values:["synthetic-private-detail"]}]});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await call(client,fields,{...fieldInput,services:[{alias:"a",teamAlias:null,fieldStates:["unknown","unknown"]}]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await call(client,recovery,{...recoveryInput,services:[recoveryInput.services[2]]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes both reviewed offline PagerDuty tools through the production CLI",async()=>{
    await child(production,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const name of [fields,recovery])expect(names).toContain(name);
      const f=await call(client,fields,fieldInput),r=await call(client,recovery,recoveryInput);
      expect(f.isError).not.toBe(true);expect(r.isError).not.toBe(true);
      expect(f.structuredContent).toMatchObject({tool:fields,decision:{score:33.33,confidence:0.75},findings:{counts:{known:3,missing:1,unknown:1}}});
      expect(r.structuredContent).toMatchObject({tool:recovery,decision:{score:50,confidence:1},findings:{counts:{recovered:1,comparablePriorImpacted:2}}});
      for(const name of ["pd_required_field_audit","pd_incident_health_snapshot","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);expect(await call(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("sentry_predeploy_issue_snapshot");
      expect(names).toContain("vercel_build_duration_snapshot");
    });
  });
});
