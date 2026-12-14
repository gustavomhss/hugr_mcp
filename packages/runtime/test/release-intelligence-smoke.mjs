// Package acceptance: exercise the installed main CLI, not the legacy wrapper.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const source=fileURLToPath(new URL("../bin/local-decisions.mjs",import.meta.url));
const launcher=process.argv[2]??source;
assert(isAbsolute(launcher));
const catalog=JSON.parse(await readFile(new URL("../../../catalog/release-intelligence.json",import.meta.url),"utf8"));
const frozen=JSON.parse(await readFile(new URL("../../../docs/smart-queries/03-releases/casos.json",import.meta.url),"utf8"));
const shipped=JSON.parse(await readFile(new URL("../examples/release-intelligence.json",import.meta.url),"utf8"));
const cwd=await mkdtemp(join(tmpdir(),"hugr release acceptance "));
const env={PATH:"",HOME:cwd};
const run=(path,args)=>execFileSync(process.execPath,[path,...args],{cwd,env,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:15000,maxBuffer:2_000_000});
function subset(actual,expected,path=""){
 if(Array.isArray(expected)){
   assert(Array.isArray(actual),path);assert.equal(actual.length,expected.length,path);
   for(let i=0;i<expected.length;i++)subset(actual[i],expected[i],path+"."+i);
 }else if(expected!==null&&typeof expected==="object"){
   assert(actual!==null&&typeof actual==="object",path);
   for(const [k,v] of Object.entries(expected)){assert(Object.hasOwn(actual,k),path+"."+k);subset(actual[k],v,path+"."+k);}
 }else assert.deepEqual(actual,expected,path);
}
function fail(path,args,secret){
 assert.throws(()=>run(path,args),e=>e.status===1&&e.stdout===""&&(!secret||!e.stderr.includes(secret)));
}
async function invoke(path,args,mode="json",invalid=true){
 const client=new Client({name:"release-acceptance",version:"1"});
 const transport=new StdioClientTransport({command:process.execPath,args:[path,...args],cwd,
   env:{...env,HUGR_MCP_TEXT_MODE:mode},stderr:"pipe"});
 let stderr="";transport.stderr.on("data",chunk=>{stderr+=chunk;});
 try{
   await client.connect(transport);
   const {tools}=await client.listTools();
   assert.equal(tools.length,1);assert.equal(tools[0].annotations.readOnlyHint,true);
   assert.equal(tools[0].annotations.destructiveHint,false);
   assert.equal(tools[0].inputSchema.additionalProperties,false);
   assert.deepEqual(Object.keys(tools[0].inputSchema.properties??{}),[]);
   const response=await client.callTool({name:tools[0].name,arguments:{}});
   assert(!response.isError,JSON.stringify(response));
   const f=response.structuredContent.findings;
   assert.equal(response.structuredContent.protocol,"hugr/observation/1");
   assert.equal(f.releaseApproved,false);assert.equal(f.remediationExecuted,false);
   assert.equal(f.causality,"not_established");
   assert(Buffer.byteLength(JSON.stringify(response.structuredContent))<=20000);
   assert.deepEqual(JSON.parse(response.content[0].text),response.structuredContent);
   if(invalid){
     const denied=await client.callTool({name:tools[0].name,arguments:{scope:"widen-scope-secret"}});
     assert(denied.isError);assert.equal(JSON.parse(denied.content[0].text).error,"invalid_arguments");
     assert(!JSON.stringify(denied).includes("widen-scope-secret"));
     const unknown=await client.callTool({name:"read_unselected_tool",arguments:{}});
     assert(unknown.isError);
   }
   assert.equal(stderr,"");
   return {descriptor:tools[0],report:response.structuredContent};
 }finally{await client.close();}
}
try{
 assert.equal(catalog.queries.length,4);
 assert.equal(catalog.liveAccountAcceptance,"NOT_RUN");assert.equal(catalog.published,false);
 assert.equal(new Set(catalog.queries.map(q=>q.name)).size,4);
 assert.deepEqual(shipped.cases,catalog.queries.map(q=>{
   const c=frozen.cases.find(c=>c.id===q.demo);
   assert.equal(c.candidate,q.candidate);
   return {id:c.id,candidate:c.candidate,input:c.input};
 }));
 assert.deepEqual(JSON.parse(run(launcher,["--release-catalog"])),catalog);
 const schema=JSON.parse(run(launcher,["--release-schema"]));
 assert.deepEqual(schema,JSON.parse(run(source,["--release-schema"])));
 assert.equal(schema.oneOf?.length??schema.anyOf?.length,4);
 const help=run(launcher,["--help"]);
 for(const flag of ["--release-catalog","--release-schema","--release-plan","--investigate-release","--release-demo"])assert(help.includes(flag));
 for(const q of catalog.queries){
   const expected=frozen.cases.find(c=>c.id===q.demo);
   const baseline=await invoke(source,["--release-demo",q.demo]);
   assert.equal(baseline.descriptor.name,q.name);
   subset(baseline.report.findings,expected.expected,q.demo);
   assert.equal(baseline.report.findings.synthetic,true);
   for(const mode of ["json","summary"]){
     const result=await invoke(launcher,["--release-demo",q.demo],mode);
     assert.deepEqual(result,baseline,q.name+" package/source parity "+mode);
   }
 }
 const plan={version:1,candidate:"REL-01",scope:{service:"checkout",environment:"production",mappingRef:"map-1",planRef:"plan-1"},
   mappingVerified:true,policyEffective:true,vercel:{teamId:"team_example",projectId:"prj_example",repository:"org/checkout",singleRepositoryAttested:true},
   aliasId:"alias_prod",approved:{deployment:"dpl_B",sha:"a".repeat(40),environment:"production"},
   expectedCandidate:{deployment:"dpl_A",sha:"b".repeat(40),environment:"production",stage:2},
   required:[{nativeCheckId:"native_test",checkId:"test",budgetSeconds:60,hardBudget:false}]};
 const file=join(cwd,"plan.json"),bad=join(cwd,"invalid.json");
 await writeFile(file,JSON.stringify(plan),{mode:0o600,flag:"wx"});
 await writeFile(bad,JSON.stringify({...plan,endpoint:"https://not-allowed.invalid/widen-secret"}),{mode:0o600,flag:"wx"});
 const preview=JSON.parse(run(launcher,["--release-plan",file]));
 assert.deepEqual(preview,JSON.parse(run(source,["--release-plan",file])));
 assert.equal(preview.providerAccess,"not_checked");assert.equal(preview.readOnly,true);
 assert.deepEqual(preview.providers,["vercel"]);
 fail(launcher,["--release-plan",bad],"widen-secret");
 fail(launcher,["--release-plan","relative.json"]);
 fail(launcher,["--release-demo","unknown-demo-secret"],"unknown-demo-secret");
 const noCredentials=await invoke(launcher,["--investigate-release",file]);
 assert.equal(noCredentials.report.findings.state,"inconclusive");
 assert.equal(noCredentials.report.findings.coverage,"partial");
 assert.equal(noCredentials.report.findings.reads,0);
 assert(!Object.hasOwn(noCredentials.report.findings,"synthetic"));
 assert(noCredentials.report.findings.gaps.length>0);
 console.log(JSON.stringify({releaseIntelligence:4,packagedLauncher:launcher!==source,sourceParity:true,schemas:true,
   modes:2,syntheticDemos:4,invalidArgumentRejection:true,credentialFreePreview:true,missingCredentialAbstention:true,
   liveAccountAcceptance:"NOT_RUN"}));
}finally{await rm(cwd,{recursive:true,force:true});}
