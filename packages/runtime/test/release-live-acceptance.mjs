// Operator-only live collection receipt. Never run this script in CI or without
// explicit authorization for the scoped account(s) and a private plan.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isAbsolute } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [permission,planPath,launcher=fileURLToPath(new URL("../bin/local-decisions.mjs",import.meta.url))]=process.argv.slice(2);
if(permission!=="--accept-live-reads"||!planPath||!isAbsolute(planPath)||!isAbsolute(launcher)||process.argv.length>5){
 console.error("Use --accept-live-reads /absolute/private/plan.json [absolute/launcher]. Requires an authorized operator.");
 process.exitCode=1;
}else{
 let client;
 try{
   const preview=JSON.parse(execFileSync(process.execPath,[launcher,"--release-plan",planPath],
     {encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:15000,maxBuffer:1_000_000}));
   const catalog=JSON.parse(execFileSync(process.execPath,[launcher,"--release-catalog"],
     {encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:15000,maxBuffer:1_000_000}));
   const expected=catalog.queries.find(q=>q.candidate===preview.candidate);
   if(!expected||preview.providerAccess!=="not_checked"||preview.readOnly!==true)throw Error("invalid_preview");
   client=new Client({name:"release-live-collection",version:"1"});
   const transport=new StdioClientTransport({command:process.execPath,args:[launcher,"--investigate-release",planPath],stderr:"pipe"});
   // The existing launcher/transport retain credentials in the host and redact
   // errors. Discard stderr and never log upstream records or native identities.
   transport.stderr.on("data",()=>{});
   await client.connect(transport);
   const {tools}=await client.listTools();
   if(tools.length!==1||tools[0].name!==expected.name||tools[0].annotations?.readOnlyHint!==true)throw Error("invalid_discovery");
   const result=await client.callTool({name:expected.name,arguments:{}});
   const f=result.structuredContent?.findings;
   if(result.isError||!f||f.synthetic||f.candidate!==preview.candidate||f.releaseApproved!==false||
       f.remediationExecuted!==false||f.causality!=="not_established")throw Error("invalid_report");
   const required=preview.requiredEvidence;
   if(!Array.isArray(required)||!required.length||!required.every(k=>typeof k==="string"))throw Error("invalid_preview");
   const evidence=f.evidence.map(e=>({key:e.key,status:e.status}));
   const complete=f.reads>0&&required.every(key=>evidence.some(e=>e.key===key&&e.status==="complete"))&&
     evidence.every(e=>e.status==="complete")&&f.state!=="invalid";
   const report={candidate:f.candidate,liveCollectionCompatibility:complete?"OBSERVED":"INCOMPLETE",
     decision:f.state,reason:f.reason,reads:f.reads,evidence,
     qualification:"collection_only_not_decision_accuracy",releaseApproved:false,remediationExecuted:false};
   console.log(JSON.stringify(report));
   if(!complete)process.exitCode=2;
 }catch{
   console.error("Live release collection did not establish compatibility. Check the authorized plan and read-only provider access.");
   process.exitCode=2;
 }finally{if(client)await client.close();}
}
