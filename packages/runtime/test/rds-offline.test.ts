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
      expect(await call(client,name,{...input,instances:{state:"unavailable",records:[]}})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'}]});
    });
  });
  it("keeps the staged offline and live RDS names out of production",async()=>{
    await child(production,[],async client=>{
      const names=(await client.listTools()).tools.map(t=>t.name);
      for(const tool of [name,"aws_rds_db_cost_optimizer"]){
        expect(names).not.toContain(tool);expect(await call(client,tool,{})).toMatchObject({isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]});
      }
      expect(names).toContain("aws_cloudwatch_metric_statistics_snapshot");
    });
  });
});
