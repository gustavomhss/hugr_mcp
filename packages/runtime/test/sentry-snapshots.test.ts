import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
const baseline="sentry_predeploy_issue_snapshot",backlog="sentry_backlog_review_snapshot";
const cwd=fileURLToPath(new URL("..",import.meta.url)),fixture=fileURLToPath(new URL("./sentry-snapshot-fixture-server.ts",import.meta.url)),production=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
const baselineInput={releaseAlias:"release",environmentAlias:"prod",capturedAt:1_000_000,basis:"distinct_unresolved_issues",reviewAbove:10,projects:[{alias:"a",state:"complete",observedUnresolved:15},{alias:"b",state:"unavailable",observedUnresolved:null}]};
const backlogInput={scopeAlias:"sample",asOf:1_000_000,staleAfterDays:7,sampleState:"complete",issues:[
  {id:"a",projectAlias:"project",priority:"high",lastSeen:100_000,ownerState:"unassigned"},
  {id:"b",projectAlias:"project",priority:"medium",lastSeen:1_000_000,ownerState:"assigned"},
]};
async function child<T>(entry:string,args:string[],fn:(client:Client)=>Promise<T>){
  const client=new Client({name:"sentry-snapshot-test",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe"});
  try{await client.connect(transport);return await fn(client);}finally{await client.close();}
}
const call=async(client:Client,name:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
const bytes=(value:unknown)=>Buffer.byteLength(JSON.stringify(value),"utf8");
describe("Sentry staged offline snapshots over stdio",()=>{
  it("preserves validated evidence in both text modes",async()=>{
    const run=(mode:string)=>child(fixture,[mode],async client=>{
      const list=await client.listTools();expect(list.tools.map(t=>t.name)).toEqual([backlog,baseline]);
      for(const t of list.tools)expect(t.annotations).toMatchObject({readOnlyHint:true,destructiveHint:false,openWorldHint:false});
      const b=await call(client,baseline,baselineInput),l=await call(client,backlog,backlogInput);
      expect(b.isError).not.toBe(true);expect(l.isError).not.toBe(true);
      expect(b.structuredContent).toMatchObject({tool:baseline,decision:{score:100,confidence:0.5,verdict:"partial_baseline"},findings:{observedLowerBound:15,completeScopeTotal:null}});
      expect(l.structuredContent).toMatchObject({tool:backlog,decision:{score:50},findings:{counts:{flaggedAssessable:1}}});
      return [b,l];
    });
    const full=await run("json"),summary=await run("summary");
    for(const [i,name] of [baseline,backlog].entries()){
      const f=full[i]!,s=summary[i]!;
      expect(s.structuredContent).toEqual(f.structuredContent);
      expect(bytes(s)).toBeLessThan(bytes(f));
      console.info("HUGR_SENTRY_STDIO_BENCHMARK "+JSON.stringify({tool:name,fullBytes:bytes(f),summaryBytes:bytes(s),structuredBytes:bytes(f.structuredContent),providerCalls:0}));
    }
  });
  it("rejects unsupported issue contents and unscorable evidence",async()=>{
    await child(fixture,["json"],async client=>{
      const bad=await call(client,backlog,{...backlogInput,issues:[{...backlogInput.issues[0],title:"synthetic-private-detail"}]});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await call(client,baseline,{...baselineInput,projects:[baselineInput.projects[1]]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await call(client,backlog,{...backlogInput,issues:[]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes both reviewed offline Sentry tools through the production CLI",async()=>{
    await child(production,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const name of [baseline,backlog])expect(names).toContain(name);
      const b=await call(client,baseline,baselineInput),l=await call(client,backlog,backlogInput);
      expect(b.isError).not.toBe(true);expect(l.isError).not.toBe(true);
      expect(b.structuredContent).toMatchObject({tool:baseline,decision:{score:100,confidence:0.5,verdict:"partial_baseline"},findings:{observedLowerBound:15,completeScopeTotal:null}});
      expect(l.structuredContent).toMatchObject({tool:backlog,decision:{score:50},findings:{counts:{flaggedAssessable:1}}});
      for(const name of ["sentry_pre_deploy_baseline_snapshot","sentry_error_backlog_overview","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);
        expect(await call(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("stripe_price_migration_snapshot");
      expect(names).toContain("vercel_build_duration_snapshot");
    });
  });
});
