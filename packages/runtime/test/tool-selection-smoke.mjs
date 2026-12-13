// Shared official-client checks for the checkout and extracted archive.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { scoredCases as routeCases } from "./context-session-route-cases.mjs";
import { unscoredCases } from "./unscored-cases.mjs";

// Move the existing payment/dependency install fixtures here for shared reuse.
export const toolSelectionScoredCases = [
  ["stripe_payment_attempt_outcome_snapshot", {
    scopeAlias:"sample",windowStart:100,windowEnd:200,basis:"disjoint_distinct_payment_attempts",selectionState:"complete",
    rows:[{alias:"b",attempts:90,succeeded:90,failed:0,pending:0,unknown:0},{alias:"a",attempts:10,succeeded:0,failed:10,pending:0,unknown:0}],
  }, 10],
  ["pd_dependency_reachability_snapshot", {
    scopeAlias:"sample",capturedAt:500,selectionState:"complete",basis:"supplied_selected_service_dependencies",focusAliases:["f"],
    services:[{alias:"z",state:"complete",dependsOn:[]},{alias:"d",state:"complete",dependsOn:["c"]},{alias:"b",state:"complete",dependsOn:["f"]},{alias:"f",state:"complete",dependsOn:[]},{alias:"c",state:"complete",dependsOn:["b","a"]},{alias:"a",state:"complete",dependsOn:["f"]}],
  }, 80],
  ...routeCases.filter(c=>c.name==="vercel_route_configuration_comparison_snapshot").map(c=>[c.name,c.args,c.expected.decision.score]),
];
export const toolSelectionNames = toolSelectionScoredCases.map(([name])=>name).sort();
const exec=promisify(execFile);
const bytes=value=>Buffer.byteLength(JSON.stringify(value),"utf8");
const sha256=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const unknown={isError:true,content:[{type:"text",text:'{"error":"unknown_tool"}'}]};
const legacyName="stripe_payment_failure_triage";

function canonical(value) {
  const result=structuredClone(value);
  // Only the scored response's generation clock may differ between calls.
  if(result.protocol==="hugr/1") {assert.match(result.generated_at,/^\d{4}-\d{2}-\d{2}T/);delete result.generated_at;}
  return result;
}
function comparable(result) {
  const copy=structuredClone(result);
  if(copy.structuredContent?.protocol==="hugr/1") {
    copy.structuredContent=canonical(copy.structuredContent);
    copy.content=copy.content.map(item=>{
      if(item.type!=="text")return item;
      const parsed=JSON.parse(item.text);
      return parsed.protocol==="hugr/1"?{...item,text:JSON.stringify(canonical(parsed))}:item;
    });
  }
  return copy;
}
function validateResult(result,name,mode,score) {
  assert.ok(result.structuredContent,name+" complete structured result");
  assert.equal(result.structuredContent.tool,name);
  assert.ok(bytes(result.structuredContent)<=20_000,name+" canonical object limit");
  if(score===undefined) {
    assert.equal(result.isError,true);assert.equal(result.structuredContent.protocol,"hugr/unscored/1");
    assert.equal(result.content.length,2);
    assert.deepEqual(result.content[0],{type:"text",text:'{"error":"insufficient_evidence"}'});
    assert.equal(result.content[1].type,"text");
    assert.deepEqual(JSON.parse(result.content[1].text),result.structuredContent);
  } else {
    assert.notEqual(result.isError,true);assert.equal(result.structuredContent.protocol,"hugr/1");
    assert.equal(result.structuredContent.decision.score,score);assert.ok(result.structuredContent.findings);
    assert.equal(result.content.length,1);assert.equal(result.content[0].type,"text");
    if(mode==="json")assert.deepEqual(JSON.parse(result.content[0].text),result.structuredContent);
    else assert.equal(JSON.parse(result.content[0].text).score,score);
  }
}

export async function runToolSelectionSmoke({
  launcher=fileURLToPath(new URL("../bin/hugr-mcp.mjs",import.meta.url)),baseline,compiled=false,
}={}) {
  const launch=compiled?[launcher,"--compiled"]:[launcher];
  assert.ok(isAbsolute(launcher));assert.equal(toolSelectionNames.length,3);
  const selectedUnscored=toolSelectionNames.map(name=>{
    const found=unscoredCases.find(c=>c.name===name);assert.ok(found,name+" unscored fixture");return found;
  });
  const cwd=await mkdtemp(join(tmpdir(),"hugr tool selection "));
  const env={...process.env,HUGR_MCP_TEXT_MODE:"json"};
  delete env.NODE_OPTIONS;delete env.NODE_PATH;
  let rejectedCalls=0;
  const withClient=(names,mode,fn)=>withFlags(names.flatMap(name=>["--tool",name]),mode,fn);
  async function withFlags(flags,mode,fn) {
    const client=new Client({name:"tool-selection-smoke",version:"0.1.0"});
    const transport=new StdioClientTransport({command:process.execPath,args:[...launch,...flags],cwd,stderr:"pipe",env:{...env,HUGR_MCP_TEXT_MODE:mode}});
    let stderr="";transport.stderr?.on("data",chunk=>{stderr+=chunk.toString();});
    try {await client.connect(transport);return await fn(client);}
    finally {await client.close();assert.equal(stderr,"");}
  }
  async function capture(client,mode) {
    const results={};
    for(const [name,args,score] of toolSelectionScoredCases) {
      const scored=CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
      const fixture=selectedUnscored.find(c=>c.name===name);
      const unscored=CallToolResultSchema.parse(await client.callTool({name,arguments:fixture.args}));
      validateResult(scored,name,mode,score);validateResult(unscored,name,mode);
      results[name]={scored,unscored};
    }
    return results;
  }
  async function rejectCall(client,name,args) {
    assert.deepEqual(CallToolResultSchema.parse(await client.callTool({name,arguments:args})),unknown,name+" must not be callable");
    rejectedCalls++;
  }
  try {
    const catalogResult=baseline?null:await exec(process.execPath,[...launch,"--catalog"],{cwd,env,timeout:15_000});
    if(catalogResult)assert.equal(catalogResult.stderr,"");
    const observed=baseline??{catalog:JSON.parse(catalogResult.stdout),list:null,responses:{}};
    const inventory=JSON.parse(await readFile(new URL("../../../catalog/inventory.json",import.meta.url),"utf8"));
    assert.deepEqual(observed.catalog,{
      schemaVersion:inventory.schemaVersion,
      importedCandidates:inventory.tools.filter(t=>t.status!=="qualified").length,
      qualified:inventory.tools.filter(t=>t.status==="qualified").map(t=>({id:t.id,name:t.mcpName,...(t.qualificationScope?{scope:t.qualificationScope}:{})})),
      pendingDesigns:inventory.designs.filter(d=>d.status==="designed").length,
      unresolvedRefactors:inventory.unresolvedRefactorNames.length,
    },"--catalog retains its complete global inventory contract");
    if(!baseline)for(const mode of ["json","summary"]) {
      await withClient([],mode,async client=>{
        const list=await client.listTools();
        if(observed.list)assert.deepEqual(list,observed.list);else observed.list=list;
        observed.responses[mode]=await capture(client,mode);
      });
    }
    const defaultList=observed.list;
    assert.deepEqual(defaultList.tools.map(t=>t.name).sort(),observed.catalog.qualified.map(t=>t.name).sort());
    for(const name of toolSelectionNames) {
      assert.ok(defaultList.tools.some(t=>t.name===name));
      const json=observed.responses.json[name],summary=observed.responses.summary[name];
      assert.deepEqual(canonical(json.scored.structuredContent),canonical(summary.scored.structuredContent),name+" full canonical mode parity");
      assert.deepEqual(json.unscored,summary.unscored,name+" complete unscored mode parity");
    }
    const excluded=unscoredCases.find(c=>!toolSelectionNames.includes(c.name));
    assert.ok(excluded&&defaultList.tools.some(t=>t.name===excluded.name));
    let selectedList;
    for(const mode of ["json","summary"]) {
      // Deliberately reverse the configuration order; discovery stays canonical.
      await withClient([...toolSelectionNames].reverse(),mode,async client=>{
        const list=await client.listTools();
        assert.deepEqual(list,{...defaultList,tools:defaultList.tools.filter(t=>toolSelectionNames.includes(t.name))});
        if(selectedList)assert.deepEqual(list,selectedList);else selectedList=list;
        const actual=await capture(client,mode);
        for(const name of toolSelectionNames) {
          assert.deepEqual(comparable(actual[name].scored),comparable(observed.responses[mode][name].scored),name+" scored full response parity");
          assert.deepEqual(actual[name].unscored,observed.responses[mode][name].unscored,name+" unscored full response parity");
        }
        await rejectCall(client,excluded.name,excluded.args);await rejectCall(client,legacyName,{});
      });
    }
    const single=[];
    for(const name of toolSelectionNames)await withClient([name],"json",async client=>{
      const list=await client.listTools();
      assert.deepEqual(list,{...defaultList,tools:defaultList.tools.filter(t=>t.name===name)});
      const [,args,score]=toolSelectionScoredCases.find(c=>c[0]===name);
      const scored=CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
      const unscored=CallToolResultSchema.parse(await client.callTool({name,arguments:selectedUnscored.find(c=>c.name===name).args}));
      validateResult(scored,name,"json",score);validateResult(unscored,name,"json");
      assert.deepEqual(comparable(scored),comparable(observed.responses.json[name].scored));
      assert.deepEqual(unscored,observed.responses.json[name].unscored);
      for(const fixture of selectedUnscored.filter(c=>c.name!==name))await rejectCall(client,fixture.name,fixture.args);
      single.push({name,tools:list.tools.length,bytes:bytes(list),sha256:sha256(list)});
    });
    // Exercise the preview syntax against the same launcher that serves stdio.
    // Use the global inventory as the oracle, never the preview's own names.
    const requested=[...toolSelectionNames].reverse();
    const filters=[
      {flags:["--provider","stripe"],selection:{provider:"stripe"},
        qualified:observed.catalog.qualified.filter(t=>t.id.startsWith("stripe/"))},
      {flags:["--tools",requested.join(",")],selection:{tools:requested},
        qualified:observed.catalog.qualified.filter(t=>requested.includes(t.name))},
    ];
    const previews=[];
    for(const {flags,selection,qualified} of filters) {
      const preview=await exec(process.execPath,[...launch,"--catalog",...flags],{cwd,env,timeout:15_000});
      assert.equal(preview.stderr,"");
      assert.deepEqual(JSON.parse(preview.stdout),{...selection,qualified});
      const names=qualified.map(t=>t.name);
      const allowed=toolSelectionScoredCases.find(([name])=>names.includes(name));
      const denied=unscoredCases.find(c=>!names.includes(c.name));
      assert.ok(allowed&&denied);
      const [name,args,score]=allowed;
      const missing=selectedUnscored.find(c=>c.name===name);
      await withFlags(flags,"json",async client=>{
        assert.deepEqual(await client.listTools(),{...defaultList,tools:defaultList.tools.filter(t=>names.includes(t.name))});
        const scored=CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
        const unscored=CallToolResultSchema.parse(await client.callTool({name,arguments:missing.args}));
        validateResult(scored,name,"json",score);
        validateResult(unscored,name,"json");
        assert.deepEqual(comparable(scored),comparable(observed.responses.json[name].scored));
        assert.deepEqual(unscored,observed.responses.json[name].unscored);
        await rejectCall(client,denied.name,denied.args);
      });
      previews.push({filter:flags[0],tools:names.length,invoked:name,excluded:denied.name});
    }
    const noEcho="HUGR_SELECTION_DO_NOT_ECHO";
    await assert.rejects(exec(process.execPath,launch,{cwd,env:{...env,HUGR_MCP_TEXT_MODE:noEcho},timeout:15_000}),error=>{
      assert.equal(error.code,1);
      assert.equal(error.stdout,"");
      assert.equal(error.stderr,"HuGR MCP startup failed. Set HUGR_MCP_TEXT_MODE to json or summary, or unset it.\n");
      return true;
    });
    const invalid=[
      ["--catalog","--provider",noEcho],["--tools",toolSelectionNames[0]+","+noEcho],
      ["--tool",toolSelectionNames[0],"--provider","stripe"],
      ["--tools",toolSelectionNames[0],"--tool",toolSelectionNames[1]],
      ["--tool"],["--tool",""],["--tool",toolSelectionNames[0],"--tool"],
      ["--tool",toolSelectionNames[0],"--tool",toolSelectionNames[0]],
      ["--tool",noEcho],["--tool",legacyName],["--tool","*"],
      ["--tool",toolSelectionNames[0],"--catalog"],["--catalog","--tool",toolSelectionNames[0]],
      ["--tool="+toolSelectionNames[0]],["--tool",toolSelectionNames[0],"--unsupported",noEcho],
    ];
    for(const args of invalid)await assert.rejects(exec(process.execPath,[...launch,...args],{cwd,env,timeout:15_000}),error=>{
      assert.equal(error.code,1);assert.equal(error.stdout,"");
      assert.equal(error.stderr,"HuGR MCP startup failed. Check the installation and qualified names with --catalog. Use repeated --tool <name> for stdio, or one --provider <id> or --tools <name,...> filter.\n");
      for(const value of args.filter(value=>value&&!value.startsWith("--")))assert.ok(!error.stderr.includes(value),"startup must not echo argument values");
      assert.ok(!error.stderr.includes(noEcho));return true;
    });
    return {
      toolSelection:"PASS",qualified:defaultList.tools.length,selected:toolSelectionNames,textModes:2,
      descriptorsUnchanged:true,scoredCanonicalParity:true,unscoredCompleteParity:true,canonicalByteLimit:20_000,
      selectedScoredCalls:9+previews.length,selectedUnscoredCalls:9+previews.length,rejectedCalls,previews,
      startupRejections:invalid.length+1,catalogUnchanged:true,cwdIndependent:true,
      discovery:{measurement:"UTF-8 JSON bytes of the complete logical SDK tools/list result; excludes requests and transport framing",default:{tools:defaultList.tools.length,bytes:bytes(defaultList),sha256:sha256(defaultList)},single,three:{tools:selectedList.tools.length,bytes:bytes(selectedList),sha256:sha256(selectedList)}},
    };
  } finally {await rm(cwd,{recursive:true,force:true});}
}
