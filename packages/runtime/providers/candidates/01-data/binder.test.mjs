// Run only in the full checkout with the existing runtime dependencies.
import test from "node:test";
import assert from "node:assert/strict";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {InMemoryTransport} from "@modelcontextprotocol/sdk/inMemory.js";
import {collectors} from "./index.mjs";
import {fixture} from "./fixtures.mjs";
import {declaration} from "./adapters.mjs";
import {projectCatalog} from "./composer.mjs";
import {bindTask,collectTask} from "../../tasks/bind.mjs";
import {createLocalServer} from "../../../src/server.ts";
test("all candidates bind via existing observation runtime and isolated MCP tools/list/call",async()=>{
  const registry=new Map(),decls=[];
  for(const [id,entry] of Object.entries(collectors)){
    const p=id.split("/")[1].replace(/_cohort$/,"");
    const f=fixture(p);
    const options=entry.config.parse(f.o);
    assert.equal(entry.config.safeParse({...options,sql:"SELECT 1"}).success,false);
    const data=await collectTask({id,entry,kind:entry.kind,options,connection:{}},f.io);
    assert.ok(entry.answer.safeParse(data.answer).success);
    assert.equal(entry.answer.safeParse({...data.answer,unapproved:1}).success,false);
    const tool=bindTask(id,entry,data);registry.set(tool.descriptor.name,tool);
    decls.push(declaration(p,options,f.io));
  }
  assert.equal(registry.size,12);
  const server=createLocalServer(registry);
  const [clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
  const client=new Client({name:"candidate-fixture",version:"1"});
  try{
    await server.connect(serverTransport);await client.connect(clientTransport);
    const {tools}=await client.listTools();
    assert.equal(tools.length,12);assert.equal(projectCatalog(tools,decls).length,12);
    for(const d of tools){
      const result=await client.callTool({name:d.name,arguments:{}});
      assert.equal(result.isError,undefined);assert.equal(result.structuredContent.protocol,"hugr/observation/1");
      assert.deepEqual(JSON.parse(result.content[0].text),result.structuredContent);
      assert.equal(result.structuredContent.findings.answer.comparison.countDelta,-34);
      assert.ok(Buffer.byteLength(JSON.stringify(result.structuredContent))<=20000);
      const refused=await client.callTool({name:d.name,arguments:{scope:"other"}});
      assert.equal(refused.isError,true);
    }
    assert.equal((await client.callTool({name:"unregistered_tool",arguments:{}})).isError,true);
  }finally{await client.close();await server.close();}
});
