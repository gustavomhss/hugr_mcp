import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./index.mjs";
import { cases, mockIO, costOptions } from "./fixtures.mjs";
import { collectTask, bindTask } from "../../tasks/bind.mjs";
import { withStdio } from "./stdio-harness.mjs";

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
test("MCP existing server explicit isolated registry", {timeout:15000},async()=>{
 await withStdio(new URL("./stdio-fixture.mjs",import.meta.url),[],async client=>{
  const listed=await client.call("tools/list",{});assert.deepEqual(listed.tools.map(t=>t.name),["delivery_github"]);
  const answer=await client.call("tools/call",{name:"delivery_github",arguments:{}});
  assert.equal(answer.structuredContent.findings.answer.decision,"same_revision_recovered");
  assert.equal((await client.call("tools/call",{name:"delivery_github",arguments:{deployment:99}})).isError,true);
  assert.equal((await client.call("tools/call",{name:"delivery_gitlab",arguments:{}})).isError,true);
 });
});
