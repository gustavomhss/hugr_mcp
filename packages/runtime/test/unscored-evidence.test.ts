import { describe,it,expect } from "vitest";
import { z } from "zod";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { defineLocalTool,errorResult,LocalToolFailure,UnscoredSnapshotFailure,type LocalTool } from "../src/registry.js";
import { createLocalServer } from "../src/server.js";
import { prepareUnscoredEvidence,UNSCORED_PROTOCOL } from "../src/unscored-evidence.js";

const name="fixture_unscored_evidence";
const findingsSchema=z.object({known:z.number().int().nonnegative(),unknown:z.number().int().nonnegative(),reason:z.string().nullable()}).strict();
const findings={known:0,unknown:3,reason:"observations_unavailable"};
const envelope=(value:unknown=findings)=>({protocol:UNSCORED_PROTOCOL,tool:name,error:"insufficient_evidence",findings:value});
const makeTool=(run:(input:Record<string,never>,signal:AbortSignal)=>Promise<unknown>,unscoredEvidence=true,openWorld=false)=>defineLocalTool({
  id:"fixture/unscored_evidence",name,description:"Synthetic test only.",
  input:z.object({}).strict(),findings:findingsSchema,openWorld,unscoredEvidence,run,
});
const signal=()=>new AbortController().signal;
async function throughClient<T>(tool:LocalTool,fn:(client:Client)=>Promise<T>,timeoutMs=1000){
  const server=createLocalServer(new Map([[name,tool]]),{timeoutMs});
  const client=new Client({name:"unscored-contract-test",version:"0.1.0"});
  const [ct,st]=InMemoryTransport.createLinkedPair();
  try{
    await server.connect(st);await client.connect(ct);
    // The pinned client caches output validators during discovery.
    const list=await client.listTools();
    expect(list.tools[0]?.outputSchema?.type).toBe("object");
    return await fn(client);
  }finally{await client.close();await server.close();}
}

describe("versioned unscored publication boundary",()=>{
  it("preserves valid findings without inventing a successful decision",()=>{
    const result=prepareUnscoredEvidence(name,envelope(),findingsSchema);
    expect(result.ok).toBe(true);
    if(!result.ok)throw Error(result.reason);
    expect(result.evidence).toEqual(envelope());
    expect(JSON.parse(result.json)).toEqual(envelope());
    expect(result.utf8Bytes).toBe(Buffer.byteLength(result.json,"utf8"));
    expect(Object.keys(result.evidence).sort()).toEqual(["error","findings","protocol","tool"]);
  });
  it("rejects a wrong identity, protocol, error or invented decision",()=>{
    expect(prepareUnscoredEvidence(name,{...envelope(),tool:"different"},findingsSchema)).toEqual({ok:false,reason:"wrong_tool"});
    for(const patch of [{protocol:"hugr/1"},{error:"success"},{decision:{score:0}},{generated_at:"2026-01-01T00:00:00Z"}]){
      expect(prepareUnscoredEvidence(name,{...envelope(),...patch},findingsSchema)).toEqual({ok:false,reason:"invalid_envelope"});
    }
  });
  it("rejects malformed findings without echoing their values",()=>{
    const result=prepareUnscoredEvidence(name,envelope({known:-1,unknown:3,reason:"synthetic-private-detail"}),findingsSchema);
    expect(result).toEqual({ok:false,reason:"invalid_envelope"});
    expect(JSON.stringify(result)).not.toContain("synthetic-private-detail");
  });
  it("rejects field stripping and coercion while accepting harmless key order",()=>{
    const stripping=z.object({known:z.number()});
    expect(prepareUnscoredEvidence(name,envelope({known:0,extra:"retained-evidence"}),stripping)).toEqual({ok:false,reason:"invalid_envelope"});
    expect(prepareUnscoredEvidence(name,envelope({known:"0"}),z.object({known:z.coerce.number()}))).toEqual({ok:false,reason:"invalid_envelope"});
    expect(prepareUnscoredEvidence(name,envelope({reason:null,unknown:3,known:0}),findingsSchema).ok).toBe(true);
  });
  it("rejects non-JSON findings rather than silently converting them",()=>{
    const cycle:Record<string,unknown>={};cycle.self=cycle;
    for(const invalid of [NaN,Infinity,undefined,1n,new Date("2026-01-01T00:00:00Z"),()=>0,Symbol("x"),cycle]){
      expect(prepareUnscoredEvidence(name,{...envelope(),findings:invalid},z.unknown())).toEqual({ok:false,reason:"non_json_result"});
    }
  });
  it("enforces a UTF-8 payload boundary with no truncation",()=>{
    const value=envelope({note:"é".repeat(200)}),schema=z.object({note:z.string()}).strict();
    const measured=prepareUnscoredEvidence(name,value,schema);
    expect(measured.ok).toBe(true);if(!measured.ok)throw Error(measured.reason);
    expect(measured.utf8Bytes).toBeGreaterThan(measured.json.length);
    expect(prepareUnscoredEvidence(name,value,schema,measured.utf8Bytes).ok).toBe(true);
    expect(prepareUnscoredEvidence(name,value,schema,measured.utf8Bytes-1)).toEqual({ok:false,reason:"payload_too_large"});
    expect(prepareUnscoredEvidence(name,envelope({note:"x".repeat(20_000)}),schema)).toEqual({ok:false,reason:"payload_too_large"});
  });
  it("rejects invalid boundary configuration",()=>{
    for(const maxBytes of [0,-1,1.5,65_537,NaN])expect(prepareUnscoredEvidence(name,envelope(),findingsSchema,maxBytes)).toEqual({ok:false,reason:"invalid_configuration"});
    expect(prepareUnscoredEvidence("invalid name",envelope(),findingsSchema)).toEqual({ok:false,reason:"invalid_configuration"});
  });
});

describe("explicit offline evidence opt-in",()=>{
  it("preserves the legacy first block and validates the new union through the official client",async()=>{
    const tool=makeTool(async()=>{throw new UnscoredSnapshotFailure(findings);});
    expect(tool.descriptor.outputSchema).toHaveProperty("anyOf");
    await throughClient(tool,async client=>{
      const result=CallToolResultSchema.parse(await client.callTool({name,arguments:{}}));
      expect(result).toEqual({
        isError:true,content:[{type:"text",text:'{"error":"insufficient_evidence"}'},{type:"text",text:JSON.stringify(envelope())}],
        structuredContent:envelope(),
      });
    });
  });
  it("does not attach evidence to a generic failure or a non-opted-in tool",async()=>{
    for(const tool of [
      makeTool(async()=>{throw new LocalToolFailure("insufficient_evidence");}),
      makeTool(async()=>{throw new UnscoredSnapshotFailure(findings);},false),
    ])expect(await tool.invoke({},signal())).toEqual(errorResult("insufficient_evidence"));
    const generic=makeTool(async()=>{throw new LocalToolFailure("not_configured");},false,true);
    expect(generic.descriptor.outputSchema).not.toHaveProperty("anyOf");
    expect(await generic.invoke({},signal())).toEqual(errorResult("not_configured"));
  });
  it("requires explicitly local scope for evidence opt-in",()=>{
    expect(()=>makeTool(async()=>undefined,true,true)).toThrow("invalid local tool definition");
  });
  it("rejects unsupported input before analysis and never echoes exceptions",async()=>{
    let called=false;
    const tool=makeTool(async()=>{called=true;throw Error("synthetic-private-detail");});
    expect(await tool.invoke({secret:"synthetic-private-detail"},signal())).toEqual(errorResult("invalid_arguments"));
    expect(called).toBe(false);
    expect(await tool.invoke({},signal())).toEqual(errorResult("tool_failed"));
  });
  it("rejects malformed or excessive attached evidence without leaking it",async()=>{
    const invalid=makeTool(async()=>{throw new UnscoredSnapshotFailure({...findings,extra:"synthetic-private-detail"});});
    expect(await invalid.invoke({},signal())).toEqual(errorResult("invalid_envelope"));
    const oversized=makeTool(async()=>{throw new UnscoredSnapshotFailure({...findings,reason:"x".repeat(20_000)});});
    expect(await oversized.invoke({},signal())).toEqual(errorResult("payload_too_large"));
  });
  it("preserves cancellation instead of publishing late findings",async()=>{
    const controller=new AbortController();
    const tool=makeTool(async()=>{controller.abort();throw new UnscoredSnapshotFailure(findings);});
    expect(await tool.invoke({},controller.signal)).toEqual(errorResult("cancelled"));
  });
  it("preserves timeout when the calculation settles with evidence after abort",async()=>{
    const tool=makeTool(async(_input,abortSignal)=>{
      await new Promise<void>(resolve=>{
        if(abortSignal.aborted)resolve();else abortSignal.addEventListener("abort",()=>resolve(),{once:true});
      });
      throw new UnscoredSnapshotFailure(findings);
    });
    await throughClient(tool,async client=>{
      expect(await client.callTool({name,arguments:{}})).toEqual(errorResult("timeout"));
    },20);
  });
});
