import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./index.mjs";
import { cases, mockIO, costOptions } from "./fixtures.mjs";
import { collectTask, bindTask } from "../../tasks/bind.mjs";
import { createLocalServer } from "../../../src/server.ts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

test("16 explicitly isolated collectors with unique names",()=>{
 assert.equal(Object.keys(collectors).length,16);
 assert.equal(new Set(Object.values(collectors).map(e=>e.name)).size,16);
});
for(const c of cases)test("binder "+c.provider+" "+c.name,async()=>{
 const id="02-delivery/"+c.provider,entry=collectors[id];
 assert.equal(entry.config.safeParse(c.options).success,true);
 assert.equal(entry.config.safeParse({...c.options,token:"synthetic-never-accepted"}).success,false);
 const task={id,entry,kind:entry.kind,options:c.options,connection:{}};
 if(c.error){await assert.rejects(()=>collectTask(task,mockIO(c)),{message:c.error});return}
 const data=await collectTask(task,mockIO(c));
 assert.equal(entry.answer.safeParse(data.answer).success,true);
 const tool=bindTask(id,entry,data);
 assert.equal(tool.descriptor.annotations.readOnlyHint,true);
 const response=await tool.invoke({},new AbortController().signal);
 assert.equal(response.structuredContent.protocol,"hugr/observation/1");
 assert.equal(response.structuredContent.findings.answer.decision,c.expected);
 assert.ok(Buffer.byteLength(JSON.stringify(response.structuredContent))<=20000);
 assert.equal((await tool.invoke({scope:"other"},new AbortController().signal)).isError,true);
 assert.throws(()=>bindTask(id,entry,{...data,answer:{...data.answer,unapproved:"field"}}));
});
for(const provider of ["aws","azure"])test("bind FOCUS "+provider,async()=>{
 const id="02-delivery/"+provider+"_focus",entry=collectors[id],options=costOptions(provider,0,"12.34");
 const data=await collectTask({id,entry,kind:entry.kind,options,connection:{}},{now:100});
 const tool=bindTask(id,entry,data);
 assert.equal((await tool.invoke({},new AbortController().signal)).structuredContent.findings.answer.observation.value,12340000);
});
test("MCP existing server explicit isolated registry",async()=>{
 const c=cases[0],id="02-delivery/github",entry=collectors[id];
 const data=await collectTask({id,entry,kind:entry.kind,options:c.options,connection:{}},mockIO(c));
 const tool=bindTask(id,entry,data);
 const server=createLocalServer(new Map([[entry.name,tool]]));
 const client=new Client({name:"delivery-synthetic",version:"1.0.0"});
 const [clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
 try{
  await server.connect(serverTransport);await client.connect(clientTransport);
  const listed=await client.listTools();assert.deepEqual(listed.tools.map(t=>t.name),[entry.name]);
  const answer=await client.callTool({name:entry.name,arguments:{}});
  assert.equal(answer.structuredContent.findings.answer.decision,"same_revision_recovered");
  assert.equal((await client.callTool({name:entry.name,arguments:{deployment:99}})).isError,true);
  assert.equal((await client.callTool({name:"delivery_gitlab",arguments:{}})).isError,true);
 }finally{await client.close();await server.close()}
});
