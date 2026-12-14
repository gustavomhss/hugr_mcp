// Exercise the same CLI in a source checkout and an installed candidate archive.
// No provider credentials, outbound reads, fixtures from live accounts, or writes to incidents.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const source=fileURLToPath(new URL("../bin/local-decisions.mjs",import.meta.url));
const launcher=process.argv[2]??source;
assert(isAbsolute(launcher));
const catalog=JSON.parse(await readFile(new URL("../../../catalog/ops-intelligence.json",import.meta.url),"utf8"));
const frozen=JSON.parse(await readFile(new URL("../../../docs/smart-queries/04-incidents/casos.json",import.meta.url),"utf8"));
const shipped=JSON.parse(await readFile(new URL("../examples/ops-intelligence.json",import.meta.url),"utf8"));
const cwd=await mkdtemp(join(tmpdir(),"hugr ops acceptance "));
const env={PATH:"",HOME:cwd};
const run=(path,args)=>execFileSync(process.execPath,[path,...args],{cwd,env,encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:15000,maxBuffer:2_000_000});
function fail(path,args,secret){
 assert.throws(()=>run(path,args),e=>e.status===1&&e.stdout===""&&(!secret||!e.stderr.includes(secret)));
}
async function invoke(path,args,mode="json"){
 const client=new Client({name:"ops-acceptance",version:"1"});
 const transport=new StdioClientTransport({command:process.execPath,args:[path,...args],cwd,
  env:{...env,HUGR_MCP_TEXT_MODE:mode},stderr:"pipe"});
 let stderr="";transport.stderr.on("data",v=>{stderr+=v;});
 try{
   await client.connect(transport);
   const {tools}=await client.listTools();
   assert.equal(tools.length,1);
   const tool=tools[0];assert.equal(tool.annotations.readOnlyHint,true);assert.equal(tool.annotations.destructiveHint,false);
   assert.equal(tool.annotations.openWorldHint,false);
   assert.equal(tool.inputSchema.additionalProperties,false);assert.deepEqual(Object.keys(tool.inputSchema.properties??{}),[]);
   const r=await client.callTool({name:tool.name,arguments:{}});
   assert(!r.isError,JSON.stringify(r));
   const f=r.structuredContent.findings;
   assert.equal(r.structuredContent.protocol,"hugr/observation/1");
   assert.equal(f.operationalActionExecuted,false);assert.equal(f.causality,"not_established");
   assert(Buffer.byteLength(JSON.stringify(r.structuredContent))<=20000);
   assert.deepEqual(JSON.parse(r.content[0].text),r.structuredContent);
   const denied=await client.callTool({name:tool.name,arguments:{scope:"never_echo_scope_secret"}});
   assert(denied.isError);assert.equal(JSON.parse(denied.content[0].text).error,"invalid_arguments");
   assert(!JSON.stringify(denied).includes("never_echo_scope_secret"));
   assert((await client.callTool({name:"unselected_ops_tool",arguments:{}})).isError);
   assert.equal(stderr,"");
   return {descriptor:tool,report:r.structuredContent};
 }finally{await client.close();}
}

try{
 assert.equal(catalog.queries.length,5);assert.equal(catalog.published,false);
 assert.equal(catalog.liveAccountAcceptance,"NOT_RUN");assert.equal(shipped.synthetic,true);
 assert.deepEqual(shipped.cases,catalog.queries.map(q=>{
   const c=frozen.cases.find(c=>c.candidate===q.candidate&&c.scenario===q.demo);
   assert(c);return {candidate:c.candidate,scenario:c.scenario,input:c.input};
 }));
 assert.deepEqual(JSON.parse(run(launcher,["--ops-catalog"])),catalog);
 const schema=JSON.parse(run(launcher,["--ops-schema"]));
 assert.deepEqual(schema,JSON.parse(run(source,["--ops-schema"])));
 assert.equal(schema.oneOf?.length??schema.anyOf?.length,5);
 const help=run(launcher,["--help"]);
 for(const flag of ["--ops-catalog","--ops-schema","--ops-plan","--investigate-ops","--ops-demo"])assert(help.includes(flag));
 for(const q of catalog.queries){
   const c=frozen.cases.find(c=>c.candidate===q.candidate&&c.scenario===q.demo);
   const original=await invoke(source,["--ops-demo",q.candidate]);
   assert.equal(original.descriptor.name,q.name);
   const f=original.report.findings;
   assert.equal(f.synthetic,true);assert.equal(f.candidate,q.candidate);
   assert.equal(f.syntheticFixtureSha256,createHash("sha256").update(JSON.stringify(c.input)).digest("hex"));
   for(const k of ["state","reason","action"])assert.deepEqual(f[k],c.expected[k],q.candidate+" "+k);
   for(const [k,v] of Object.entries(c.expected.metrics??{}))assert.deepEqual(f.metrics[k],v,q.candidate+" "+k);
   for(const mode of ["json","summary"]){
     const actual=await invoke(launcher,["--ops-demo",q.candidate],mode);
     assert.deepEqual(actual,original,q.candidate+" package/source "+mode);
   }
 }
 const T=1797163200,nodes=["A","B","C"];
 const plan={version:1,candidate:"OPS-11",config:{
   version:1,scope:{tenant:"demo",environment:"production",service:"checkout",policyId:"ops-policy",start:T-600,end:T,
    authorizedAccounts:["pd-a","aws-a"],authorizedTechnicalServices:nodes},
   window:{start:T-60,end:T},signature:{operation:"checkout",code:"timeout"},policy:{maxGraphAgeSeconds:60,minAfter:1},
   origins:["A","B"],checkServices:["A","B"],
   topology:{account:"pd-a",region:"us",services:nodes.map(service=>({service,id:"SYNTHETIC_PD_"+service}))},
   logBindings:nodes.map(service=>({service,account:"aws-a",logGroupAlias:"logs-"+service,
     logGroupName:"/synthetic/"+service,connection:{accountId:"123456789012",region:"us-east-1"},
     operations:["checkout"],codes:["timeout"],emissionAttested:true}))
 }};
 const file=join(cwd,"plan.json"),bad=join(cwd,"bad.json");
 await writeFile(file,JSON.stringify(plan),{mode:0o600,flag:"wx"});
 await writeFile(bad,JSON.stringify({...plan,endpoint:"never_echo_plan_secret"}),{mode:0o600,flag:"wx"});
 const preview=JSON.parse(run(launcher,["--ops-plan",file]));
 assert.deepEqual(preview,JSON.parse(run(source,["--ops-plan",file])));
 assert.equal(preview.providerAccess,"not_checked");assert.equal(preview.status,"configuration_valid");
 assert.equal(preview.execution,"read_only_host_bound");assert.equal(preview.collection.length,2);
 assert.doesNotMatch(JSON.stringify(preview),/SYNTHETIC_PD_|123456789012|\/synthetic\//);
 fail(launcher,["--ops-plan",bad],"never_echo_plan_secret");
 fail(launcher,["--ops-plan","relative.json"]);fail(launcher,["--ops-demo","unknown-demo-secret"],"unknown-demo-secret");
 const noCredentials=await invoke(launcher,["--investigate-ops",file]);
 const f=noCredentials.report.findings;
 assert.equal(f.state,"inconclusive");assert.equal(f.reason,"required_source_not_configured");assert.equal(f.synthetic,false);
 assert.equal(f.evidence.length,0);assert.equal(f.metrics.rank,undefined);
 console.log(JSON.stringify({opsIntelligence:5,packagedLauncher:launcher!==source,sourceParity:true,schemas:true,
  modes:2,syntheticDemos:5,invalidArgumentRejection:true,credentialFreePreview:true,missingCredentialAbstention:true,
  liveAccountAcceptance:"NOT_RUN"}));
}finally{await rm(cwd,{recursive:true,force:true});}
