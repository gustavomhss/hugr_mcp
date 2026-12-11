import { describe,it,expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
const statistics="aws_cloudwatch_metric_statistics_snapshot",deviation="aws_cloudwatch_metric_deviation_snapshot";
const cwd=fileURLToPath(new URL("..",import.meta.url)),fixture=fileURLToPath(new URL("./cloudwatch-snapshot-fixture-server.ts",import.meta.url)),production=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
const statsInput={metricAlias:"metric",unitAlias:"count",windowStart:100,windowEnd:400,periodSeconds:100,buckets:[
  {start:100,sampleCount:1,sum:10,minimum:10,maximum:10},{start:200,sampleCount:3,sum:90,minimum:20,maximum:40},
]};
const deviationInput={metricAlias:"metric",unitAlias:"count",comparisonKey:"same",statistic:"bucket_average",baselineStart:100,recentStart:600,windowEnd:800,periodSeconds:100,deviationThreshold:2,points:[8,9,10,11,12,20,10].map((value,i)=>({start:100+i*100,value}))};
async function child<T>(entry:string,args:string[],fn:(client:Client)=>Promise<T>){
  const client=new Client({name:"cloudwatch-snapshot-test",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe"});
  try{await client.connect(transport);return await fn(client);}finally{await client.close();}
}
const call=async(client:Client,name:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
const bytes=(v:unknown)=>Buffer.byteLength(JSON.stringify(v),"utf8");
describe("CloudWatch staged offline snapshots over stdio",()=>{
  it("preserves both validated reports in both text modes",async()=>{
    const run=(mode:string)=>child(fixture,[mode],async client=>{
      const list=await client.listTools();expect(list.tools.map(t=>t.name)).toEqual([deviation,statistics]);
      for(const t of list.tools)expect(t.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
      const s=await call(client,statistics,statsInput),d=await call(client,deviation,deviationInput);
      expect(s.isError).not.toBe(true);expect(d.isError).not.toBe(true);
      expect(s.structuredContent).toMatchObject({tool:statistics,decision:{score:66.67,verdict:"partial_metric_window"},findings:{weightedMean:25,observedMinimum:10,observedMaximum:40,missingStarts:[300]}});
      expect(d.structuredContent).toMatchObject({tool:deviation,decision:{score:50,confidence:1},findings:{baselineMean:10,recentMean:15,outsideBandStarts:[600]}});
      return [s,d];
    });
    const full=await run("json"),summary=await run("summary");
    for(const [i,name] of [statistics,deviation].entries()){
      const f=full[i]!,s=summary[i]!;
      expect(s.structuredContent).toEqual(f.structuredContent);expect(bytes(s)).toBeLessThan(bytes(f));
      console.info("HUGR_CW_STDIO_BENCHMARK "+JSON.stringify({tool:name,fullBytes:bytes(f),summaryBytes:bytes(s),structuredBytes:bytes(f.structuredContent),providerCalls:0}));
    }
  });
  it("rejects unsupported fields and does not score missing or constant baseline evidence",async()=>{
    await child(fixture,["summary"],async client=>{
      const bad=await call(client,statistics,{...statsInput,credential:"synthetic-private-detail"});
      expect(bad).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"invalid_arguments"}'}]});
      expect(JSON.stringify(bad)).not.toContain("synthetic-private-detail");
      expect(await call(client,statistics,{...statsInput,buckets:[]})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
      expect(await call(client,deviation,{...deviationInput,points:deviationInput.points.map(p=>({...p,value:10}))})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:expect.any(String)}],structuredContent:{protocol:"hugr/unscored/1",error:"insufficient_evidence"}});
    });
  });
  it("invokes both reviewed offline CloudWatch tools through the production CLI",async()=>{
    await child(production,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const name of [statistics,deviation])expect(names).toContain(name);
      const s=await call(client,statistics,statsInput),d=await call(client,deviation,deviationInput);
      expect(s.isError).not.toBe(true);expect(d.isError).not.toBe(true);
      expect(s.structuredContent).toMatchObject({tool:statistics,decision:{score:66.67,verdict:"partial_metric_window"},findings:{weightedMean:25,observedMinimum:10,observedMaximum:40,missingStarts:[300]}});
      expect(d.structuredContent).toMatchObject({tool:deviation,decision:{score:50,confidence:1},findings:{baselineMean:10,recentMean:15,outsideBandStarts:[600]}});
      for(const name of ["aws_cloudwatch_get_metric_statistics","aws_cloudwatch_metric_anomaly_check","aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(name);expect(await call(client,name,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("pd_service_recovery_snapshot");
      expect(names).toContain("sentry_predeploy_issue_snapshot");
    });
  });
});
