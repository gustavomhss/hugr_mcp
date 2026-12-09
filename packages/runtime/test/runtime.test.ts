import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { describe, it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildRegistry } from "../src/registry.js";
import { createLocalServer, type RuntimeOptions } from "../src/server.js";
import { loadCatalog, summarizeCatalog } from "../src/catalog.js";
import { qualifiedTools } from "../src/qualified.js";
import { fixtureName, fixtureCatalog, fixtureEnvelope, makeFixtureTool, fixtureRegistry } from "./fixture.js";

async function withClient<T>(fn: (client: Client) => Promise<T>, tool = makeFixtureTool(), options: RuntimeOptions = {}): Promise<T> {
  const server = createLocalServer(fixtureRegistry(tool), options);
  const client = new Client({ name: "hugr-runtime-test", version: "0.1.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(st);
    await client.connect(ct);
    return await fn(client);
  } finally {
    await client.close();
    await server.close();
  }
}
const failure = (error: string) => ({ isError: true, content: [{ type: "text", text: JSON.stringify({ error }) }] });

describe("explicit registry", () => {
  it("matches the checked-in production catalog exactly", async () => {
    const catalog = await loadCatalog();
    const registry = buildRegistry(catalog, qualifiedTools);
    expect([...registry.keys()].sort()).toEqual(summarizeCatalog(catalog).qualified.map(t => t.name).sort());
    expect(registry.has(fixtureName)).toBe(false);
  });
  it("rejects a registry entry absent from the qualified catalog", () => {
    const catalog = fixtureCatalog();
    catalog.tools[0]!.status = "imported_unverified";
    expect(() => buildRegistry(catalog, [makeFixtureTool()])).toThrow("registry differs");
  });
  it("rejects a missing qualified implementation", () => {
    expect(() => buildRegistry(fixtureCatalog(), [])).toThrow("registry incomplete");
  });
  it("rejects duplicate registry entries", () => {
    expect(() => buildRegistry(fixtureCatalog(), [makeFixtureTool(), makeFixtureTool()])).toThrow("registry differs");
  });
  it("rejects duplicate catalog IDs and missing contract evidence", () => {
    const catalog = fixtureCatalog();catalog.tools.push({...catalog.tools[0]!});
    expect(() => buildRegistry(catalog, [makeFixtureTool()])).toThrow("duplicate catalog id");
    const other = fixtureCatalog();delete other.tools[0]!.evidence;
    expect(() => buildRegistry(other, [makeFixtureTool()])).toThrow("invalid qualified catalog entry");
  });
});
describe("local MCP transport", () => {
  it("negotiates MCP, lists only the reviewed fixture, and invokes it", async () => {
    await withClient(async client => {
      expect(client.getServerVersion()?.name).toBe("hugr-mcp");
      const list = await client.listTools();
      expect(list.tools.map(t => t.name)).toEqual([fixtureName]);
      expect(list.tools[0]?.inputSchema.type).toBe("object");
      expect(list.tools[0]?.outputSchema?.type).toBe("object");
      expect(list.tools[0]?.annotations?.readOnlyHint).toBe(true);
      const result = await client.callTool({name:fixtureName,arguments:{samples:[20,40]}});
      expect(result).toMatchObject({structuredContent:{protocol:"hugr/1",tool:fixtureName,findings:{samples:[20,40],mean:30}}});
      expect(result.isError).not.toBe(true);
    });
  });
  it("rejects unregistered names and invalid arguments", async () => {
    let calls=0;
    const tool=makeFixtureTool(async i=>{calls++;return fixtureEnvelope(i);});
    await withClient(async client => {
      expect(await client.callTool({name:"fixture_unqualified",arguments:{}})).toMatchObject(failure("unknown_tool"));
      expect(await client.callTool({name:fixtureName,arguments:{samples:[]}})).toMatchObject(failure("invalid_arguments"));
      expect(await client.callTool({name:fixtureName,arguments:{samples:[10],unexpected:true}})).toMatchObject(failure("invalid_arguments"));
    },tool);
    expect(calls).toBe(0);
  });
  it("rejects oversized input before calling the handler", async () => {
    let calls=0;
    await withClient(async client => {
      expect(await client.callTool({name:fixtureName,arguments:{samples:[10],extra:"a".repeat(17000)}})).toMatchObject(failure("arguments_too_large"));
    },makeFixtureTool(async i=>{calls++;return fixtureEnvelope(i);}));
    expect(calls).toBe(0);
  });
  it("rejects malformed output and does not leak thrown error text", async () => {
    await withClient(async client => {
      expect(await client.callTool({name:fixtureName,arguments:{samples:[10]}})).toMatchObject(failure("invalid_envelope"));
    },makeFixtureTool(async()=>({content:"legacy"})));
    await withClient(async client => {
      const result=await client.callTool({name:fixtureName,arguments:{samples:[10]}});
      expect(result).toMatchObject(failure("tool_failed"));
      expect(JSON.stringify(result)).not.toContain("private fixture value");
    },makeFixtureTool(async()=>{throw new Error("private fixture value");}));
  });
  it("bounds response time without releasing an unsettled call's slot", async () => {
    let finish!:()=>void, signalSeen:AbortSignal|undefined, calls=0;
    const gate=new Promise<void>(resolve=>{finish=resolve;});
    const tool=makeFixtureTool(async (input,signal)=>{
      calls++;
      if(calls===1){signalSeen=signal;await gate;}
      return fixtureEnvelope(input);
    });
    await withClient(async client => {
      const call=()=>client.callTool({name:fixtureName,arguments:{samples:[10]}});
      try{
        expect(await call()).toMatchObject(failure("timeout"));
        expect(signalSeen?.aborted).toBe(true);
        expect(await call()).toMatchObject(failure("busy"));
      }finally{finish();}
      await new Promise<void>(resolve=>setImmediate(resolve));
      expect(await call()).toMatchObject({structuredContent:{findings:{mean:10}}});
      expect(calls).toBe(2);
    },tool,{timeoutMs:50,maxActive:1});
  });
  it("rejects invalid concurrency and timeout configuration", () => {
    expect(()=>createLocalServer(fixtureRegistry(),{maxActive:0})).toThrow("invalid runtime limits");
    expect(()=>createLocalServer(fixtureRegistry(),{timeoutMs:30001})).toThrow("invalid runtime limits");
  });
});
describe("real child-process stdio", () => {
  const cwd=fileURLToPath(new URL("..",import.meta.url));
  const path=(name:string)=>fileURLToPath(new URL(name,import.meta.url));
  async function child(entry:string, fn:(client:Client)=>Promise<void>) {
    const client=new Client({name:"hugr-stdio-test",version:"0.1.0"});
    const transport=new StdioClientTransport({command:process.execPath,args:["--import","tsx",path(entry)],cwd,stderr:"pipe"});
    try{await client.connect(transport);await fn(client);}finally{await client.close();}
  }
  it("connects to the real production CLI and matches its qualified catalog", async () => {
    const expected=summarizeCatalog(await loadCatalog()).qualified.map(t=>t.name).sort();
    await child("../src/cli.ts",async client=>{
      expect(client.getServerVersion()?.name).toBe("hugr-mcp");
      expect((await client.listTools()).tools.map(t=>t.name).sort()).toEqual(expected);
      expect(await client.callTool({name:fixtureName,arguments:{samples:[1]}})).toMatchObject(failure("unknown_tool"));
    });
  });
  it("invokes the isolated synthetic fixture over actual stdio", async () => {
    await child("./fixture-server.ts",async client=>{
      expect((await client.listTools()).tools.map(t=>t.name)).toEqual([fixtureName]);
      expect(await client.callTool({name:fixtureName,arguments:{samples:[10,30]}})).toMatchObject({structuredContent:{findings:{mean:20}}});
    });
  });
  it("reports the offline catalog without starting a server", async () => {
    const {stdout,stderr}=await promisify(execFile)(process.execPath,["--import","tsx",path("../src/cli.ts"),"--catalog"],{cwd,timeout:10000});
    expect(JSON.parse(stdout)).toEqual(summarizeCatalog(await loadCatalog()));
    expect(stderr).toBe("");
  });
});

describe("explicit structured-output text policy",()=>{
  it("keeps the complete JSON text fallback by default",async()=>{
    await withClient(async client=>{
      const result=CallToolResultSchema.parse(await client.callTool({name:fixtureName,arguments:{samples:[20,40]}}));
      if(!("structuredContent" in result)||!result.structuredContent)throw Error("missing structured result");
      const item=result.content[0];
      if(item?.type!=="text")throw Error("missing text fallback");
      expect(JSON.parse(item.text)).toEqual(result.structuredContent);
    });
  });
  it("summarizes only the text fallback while preserving full validated structured evidence",async()=>{
    let baseline:unknown;
    let fullBytes=0;
    await withClient(async client=>{
      const result=CallToolResultSchema.parse(await client.callTool({name:fixtureName,arguments:{samples:[20,40]}}));
      baseline=result.structuredContent;fullBytes=Buffer.byteLength(JSON.stringify(result),"utf8");
    });
    await withClient(async client=>{
      const result=CallToolResultSchema.parse(await client.callTool({name:fixtureName,arguments:{samples:[20,40]}}));
      expect(result.structuredContent).toEqual(baseline);
      const item=result.content[0];
      if(item?.type!=="text")throw Error("missing summary");
      expect(JSON.parse(item.text)).toMatchObject({tool:fixtureName,score:30,confidence:1});
      expect(item.text).toContain("structuredContent");
      expect(Buffer.byteLength(JSON.stringify(result),"utf8")).toBeLessThan(fullBytes);
      console.info("HUGR_MCP_TEXT_POLICY "+JSON.stringify({fullBytes,summaryBytes:Buffer.byteLength(JSON.stringify(result),"utf8")}));
    },makeFixtureTool(),{textMode:"summary"});
  });
  it("preserves fixed errors in summary mode",async()=>{
    await withClient(async client=>{
      expect(await client.callTool({name:"unknown",arguments:{}})).toMatchObject(failure("unknown_tool"));
      expect(await client.callTool({name:fixtureName,arguments:{samples:[]}})).toMatchObject(failure("invalid_arguments"));
    },makeFixtureTool(),{textMode:"summary"});
  });
});
