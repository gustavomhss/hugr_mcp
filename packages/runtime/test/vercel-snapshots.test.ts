import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
const build="vercel_build_duration_snapshot",artifact="vercel_artifact_storage_snapshot";
const cwd=fileURLToPath(new URL("..",import.meta.url)),fixture=fileURLToPath(new URL("./vercel-snapshot-fixture-server.ts",import.meta.url)),production=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
const buildInput={
  projectAlias:"example",comparisonKey:"same",thresholdPercent:130,cacheStatus:"unknown",
  current:{id:"current",completedAt:500,outcome:"success",durationMs:150},
  baseline:[90,100,110].map((durationMs,i)=>({id:"base-"+i,completedAt:100+i,outcome:"success",durationMs})),
};
const artifactInput={scopeAlias:"sample",cacheStatus:"disabled",largeThresholdBytes:100,samples:[
  {id:"a",state:"measured",sizeBytes:150,tag:"build"},{id:"b",state:"measured",sizeBytes:0,tag:null},{id:"c",state:"unavailable",sizeBytes:null,tag:null},
]};
async function child<T>(entry:string,args:string[],fn:(client:Client)=>Promise<T>):Promise<T>{
  const client=new Client({name:"vercel-offline-test",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe"});
  try{await client.connect(transport);return await fn(client);}finally{await client.close();}
}
const call=async(client:Client,name:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
const bytes=(r:unknown)=>Buffer.byteLength(JSON.stringify(r),"utf8");
describe("Vercel staged offline tools over stdio",()=>{
  it("preserves identical validated evidence under both text modes",async()=>{
    const run=(mode:string)=>child(fixture,[mode],async client=>{
      expect(client.getServerVersion()?.name).toBe("hugr-mcp");
      const list=await client.listTools();expect(list.tools.map(t=>t.name)).toEqual([artifact,build]);
      for(const t of list.tools)expect(t.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
      const b=await call(client,build,buildInput),a=await call(client,artifact,artifactInput);
      expect(b.isError).not.toBe(true);expect(a.isError).not.toBe(true);
      expect(b.structuredContent).toMatchObject({tool:build,decision:{score:100},findings:{medianMs:100,thresholdExceeded:true}});
      expect(a.structuredContent).toMatchObject({tool:artifact,decision:{score:50},findings:{observedTotalBytes:150,counts:{measured:2,large:1}}});
      return [b,a];
    });
    const f=await run("json"),s=await run("summary");
    for(const [i,name] of [build,artifact].entries()){
      const full=f[i]!,summary=s[i]!;
      expect(summary.structuredContent).toEqual(full.structuredContent);
      expect(bytes(summary)).toBeLessThan(bytes(full));
      console.info("HUGR_VERCEL_STDIO_BENCHMARK "+JSON.stringify({tool:name,fullBytes:bytes(full),summaryBytes:bytes(summary),structuredBytes:bytes(full.structuredContent),providerCalls:0}));
    }
  });
  it("rejects unsupported fields and unavailable observations without fabricating scores",async()=>{
    await child(fixture,["summary"],async client=>{
      const bad=await call(client,build,{...buildInput,token:"synthetic-secret"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-secret");
      expect(await call(client,build,{...buildInput,baseline:[]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await call(client,artifact,{...artifactInput,samples:[artifactInput.samples[2]]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes both reviewed offline Vercel tools through the production CLI",async()=>{
    await child(production,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const name of [build,artifact])expect(names).toContain(name);
      const b=await call(client,build,buildInput),a=await call(client,artifact,artifactInput);
      expect(b.isError).not.toBe(true);expect(a.isError).not.toBe(true);
      expect(b.structuredContent).toMatchObject({tool:build,decision:{score:100},findings:{medianMs:100,thresholdExceeded:true}});
      expect(a.structuredContent).toMatchObject({tool:artifact,decision:{score:50},findings:{observedTotalBytes:150,counts:{measured:2,large:1}}});
      for(const name of ["vercel_build_cache_health","vercel_artifact_storage_audit","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);expect(await call(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("stripe_price_migration_snapshot");
      expect(names).toContain("stripe_balance_reconciliation_snapshot");
    });
  });

  it("retains the maximum supported artifact sample and tag evidence in production",async()=>{
    await child(production,[],async client=>{
      const alias=(n:number)=>"a"+String(n).padStart(2,"0")+"x".repeat(45);
      const samples=Array.from({length:50},(_,i)=>({id:alias(i),state:"measured",sizeBytes:1_000_000_000_000,tag:alias(i)}));
      const input={scopeAlias:"s".repeat(48),cacheStatus:"disabled",largeThresholdBytes:999_999_999_999,samples};
      expect(bytes(input)).toBeLessThanOrEqual(16_384);
      const result=await call(client,artifact,input);
      expect(result.isError).not.toBe(true);
      const e=result.structuredContent;
      expect(e).toMatchObject({tool:artifact,decision:{score:100,confidence:1},findings:{
        observedTotalBytes:50_000_000_000_000,counts:{selected:50,measured:50,large:50},
        samples:samples.map(s=>({...s,overThreshold:true})),tagBreakdown:samples.map(s=>({tag:s.tag,measured:1,observedBytes:s.sizeBytes})),
      }});
      expect(bytes(e)).toBeLessThanOrEqual(20_000);
      console.info("HUGR_VERCEL_PRODUCTION_BOUND "+JSON.stringify({rows:50,inputBytes:bytes(input),structuredBytes:bytes(e)}));
    });
  });
});
