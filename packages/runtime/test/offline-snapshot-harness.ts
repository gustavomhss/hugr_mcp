// Test-only helper for local synthetic snapshot fixtures. The caller supplies
// a fixed checked-in fixture entrypoint; this is not a runtime tool loader.
import { expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema,type CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
const cwd=fileURLToPath(new URL("..",import.meta.url));
export const productionEntry=fileURLToPath(new URL("../src/cli.ts",import.meta.url));
export async function withSnapshotClient<T>(entry:string,args:string[],fn:(client:Client)=>Promise<T>,textMode?:"json"|"summary"):Promise<T>{
  const client=new Client({name:"offline-snapshot-test",version:"0.1.0"});
  const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",entry,...args],cwd,stderr:"pipe",...(textMode?{env:{HUGR_MCP_TEXT_MODE:textMode}}:{})});
  try{await client.connect(transport);return await fn(client);}
  finally{await client.close();}
}
export const callSnapshot=async(client:Client,name:string,args:Record<string,unknown>)=>CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
const bytes=(v:unknown)=>Buffer.byteLength(JSON.stringify(v),"utf8");
export type SnapshotCase={name:string;args:Record<string,unknown>;expected:Record<string,unknown>};
export async function verifySnapshotTextParity(entry:string,cases:readonly SnapshotCase[],benchmarkLabel:string){
  const run=(mode:string)=>withSnapshotClient(entry,[mode],async client=>{
    const list=await client.listTools();
    expect(list.tools.map(t=>t.name).sort()).toEqual(cases.map(t=>t.name).sort());
    for(const t of list.tools)expect(t.annotations).toMatchObject({openWorldHint:false,readOnlyHint:true,destructiveHint:false});
    const results:CallToolResult[]=[];
    for(const t of cases){
      const r=await callSnapshot(client,t.name,t.args);
      expect(r.isError).not.toBe(true);
      expect(r.structuredContent).toMatchObject({tool:t.name,...t.expected});
      results.push(r);
    }
    return results;
  });
  const full=await run("json"),summary=await run("summary");
  for(const [i,t] of cases.entries()){
    const f=full[i]!,s=summary[i]!;
    expect(s.structuredContent).toEqual(f.structuredContent);
    const item=f.content[0];if(item?.type!=="text")throw Error("missing JSON fallback");
    expect(JSON.parse(item.text)).toEqual(f.structuredContent);
    expect(bytes(s)).toBeLessThan(bytes(f));
    console.info(benchmarkLabel+" "+JSON.stringify({tool:t.name,fullBytes:bytes(f),summaryBytes:bytes(s),structuredBytes:bytes(f.structuredContent),providerCalls:0}));
  }
}
