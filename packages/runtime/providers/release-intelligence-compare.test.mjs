// Independent deterministic reference on 16 predeclared frozen cases.
// One raw MCP read returns the same normalized records. No model or provider calls.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ListToolsRequestSchema, CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { createLocalServer } from "../src/server.ts";
import { releaseRegistry, releaseDemo } from "./release-mcp.mjs";
const ids=["C01","C02","C04","C12","R01","R02","R03","R06","E01","E02","E03","E07","G01","G02","G03","G05"];
const cases=JSON.parse(await readFile(new URL("../../../docs/smart-queries/03-releases/casos.json",import.meta.url),"utf8")).cases;
function reference(candidate,x){
 const r=(state,reason,details={})=>({state,reason,...details});
 const pct=(a,b)=>Math.round(a*10000/b)/100;
 const latest=(rows,check,cut)=>rows.filter(q=>q.checkId===check&&q.createdAtMs<cut).reduce((a,b)=>!a||a.createdAtMs<b.createdAtMs?b:a,null);
 const ok=(run,cut)=>run?.status==="completed"&&run.conclusion==="succeeded"&&run.completedAtMs<cut;
 if(candidate==="REL-01"){
  if(Object.values(x.sourceStatus).some(s=>s!=="complete"))return r("inconclusive","mandatory_source_unavailable",{satisfiedPercent:null});
  const a=x.references.last,conflicts=[];
  if(a.stable!==x.approved.deployment)conflicts.push("stage");
  if(a.alias!==x.approved.deployment)conflicts.push("alias");
  if(a.canary!==x.expectedCandidate.deployment)conflicts.push("candidate");
  if(conflicts.length)return r("contradiction","stable_reference_mismatch",{referenceConflicts:conflicts,aliasSameDeployment:a.alias===x.approved.deployment});
  const cut=x.cutoff*1000,passed=x.required.filter(q=>ok(latest(x.checkRuns.filter(run=>run.deployment===a.canary),q.checkId,cut),cut)).length;
  const detail={requiredCount:x.required.length,satisfied:passed,satisfiedPercent:pct(passed,x.required.length)};
  return passed===x.required.length?r("supported","references_and_checks_supported",detail):r("pending","required_result_pending",detail);
 }
 if(candidate==="REL-02"){
  if(x.sourceStatus.history!=="complete"||!x.retentionAttested)return r("inconclusive","mandatory_source_incomplete",{recoveryPercent:null});
  if(!x.policySemanticsAttested||x.policyAtF!==x.policyAtR)return r("inconclusive","policy_not_comparable",{recoveryPercent:null});
  const f=x.attempts.find(a=>a.deployment===x.failedDeployment&&a.outcome==="ERROR");
  const retry=x.attempts.filter(a=>a.repository===f.repository&&a.sha===f.sha&&a.target===f.target&&a.outcomeAtMs>f.outcomeAtMs&&a.outcomeAtMs<x.cutoff*1000).reduce((best,a)=>!best||a.outcomeAtMs>best.outcomeAtMs?a:best,null);
  const deficits=(a,cut)=>x.required.map(q=>q.checkId).filter(check=>!ok(latest(x.checkRuns[a.deployment]??[],check,cut),cut)).sort();
  const before=deficits(f,f.outcomeAtMs),after=deficits(retry,x.cutoff*1000);
  const detail={retry:retry.deployment,priorDeficitCount:before.length,recoveredPriorCount:before.filter(q=>!after.includes(q)).length,retryDeficits:after,retrySatisfied:x.required.length-after.length};
  return after.length?r("uncovered","retry_check_deficit",detail):r("covered","retry_checks_covered",detail);
 }
 if(candidate==="REL-06"){
  const buckets=x.buckets.map(b=>{
   if(b.a===null||b.b===null||b.total===null)return {at:b.at,status:"missing",lowerPercent:null,upperPercent:null};
   if(b.total>10000||b.total<=0||b.a+b.b>b.total)throw Error("outside bounded reference domain");
   const lo=Math.max(0,b.targetBps-x.toleranceBps),hi=Math.min(10000,b.targetBps+x.toleranceBps);
   // Brute force every possible integer assignment of unattributed requests.
   const options=Array.from({length:b.total-b.a-b.b+1},(_,i)=>b.b+i);
   const high=options.every(n=>n/b.total*10000>hi),low=options.every(n=>n/b.total*10000<lo),within=options.every(n=>n/b.total*10000>=lo&&n/b.total*10000<=hi);
   return {at:b.at,status:high?"outside_high":low?"outside_low":within?"within_bound":"attribution_ambiguous",lowerPercent:pct(options[0],b.total),upperPercent:pct(options.at(-1),b.total)};
  });
  const detail={buckets};
  if(buckets.some(b=>b.status==="missing"))return r("inconclusive","missing_denominator",detail);
  if(buckets.every(b=>b.status==="within_bound"))return r("within","all_bounds_within_plan",detail);
  if(buckets.some(b=>b.status==="outside_high"))return r("outside","bound_outside_high",detail);
  if(buckets.some(b=>b.status==="outside_low"))return r("outside","bound_outside_low",detail);
  return r("inconclusive","attribution_ambiguous",detail);
 }
 if(candidate==="REL-10"){
  const states={};
  for(const n of x.nodes){
   const o=x.observations[n.id],e=n.expected,selector=x.selectors[n.selectorRef];
   if(n.kind==="migration_record")states[n.id]=x.sourceStatus.migration!=="complete"||o.ref!==selector.ref||!o.listed||!o.appliedHash?"unknown":o.appliedHash.basis!==e.hash.basis?"unknown":o.appliedHash.sha256===e.hash.sha256?"match":"different";
   else if(n.kind==="flag_default")states[n.id]=!o.manifestComplete||!o.listed?"unknown":o.defaultValue===e.value?"match":"different";
   else if(n.kind==="worker_binding")states[n.id]=o.declaredTarget!==e.targetId?"different":o.lookupStatus==="found"&&o.lookupTarget===e.targetId?"match":"unknown";
   else throw Error("outside bounded reference domain");
  }
  const byId=new Map(x.nodes.map(n=>[n.id,n]));
  const blocked=n=>{const queue=[...n.requires],seen=new Set();while(queue.length){const id=queue.shift();if(seen.has(id))continue;seen.add(id);queue.push(...byId.get(id).requires);}return [...seen].some(id=>states[id]!=="match");};
  const frontier=x.nodes.filter(n=>states[n.id]==="different"&&!blocked(n)).map(n=>n.id).sort();
  const pendingFrontier=x.nodes.filter(n=>states[n.id]==="unknown"&&!blocked(n)).map(n=>n.id).sort();
  const detail={nodeStates:states,pendingFrontier,observedDifferences:Object.keys(states).filter(k=>states[k]==="different").sort()};
  if(Object.values(x.sourceStatus).includes("scope_mismatch"))return r("inconclusive","mandatory_source_scope_mismatch",detail);
  detail.frontier=frontier;
  if(detail.observedDifferences.length)return r("contradiction","obligation_difference",detail);
  if(Object.values(states).includes("unknown"))return r("inconclusive","required_obligation_unknown",detail);
  return r("supported","selected_obligations_supported",detail);
 }
 throw Error("unsupported candidate");
}
function subset(actual,expected,path=""){
 if(Array.isArray(expected)){
  if(!Array.isArray(actual)||actual.length!==expected.length)throw Error(path+" array mismatch");
  for(let i=0;i<expected.length;i++)subset(actual[i],expected[i],path+"."+i);
 }else if(expected!==null&&typeof expected==="object"){
  for(const [k,v] of Object.entries(expected))subset(actual?.[k],v,path+"."+k);
 }else if(actual!==expected)throw Error(path+" expected "+JSON.stringify(expected)+" actual "+JSON.stringify(actual));
}
const bytes=v=>Buffer.byteLength(JSON.stringify(v),"utf8");
function rawServer(c){
 const server=new Server({name:"normalized-source",version:"1"},{capabilities:{tools:{}}});
 server.setRequestHandler(ListToolsRequestSchema,async()=>({tools:[{name:"read_case",description:"Read the complete selected normalized evidence in one call.",inputSchema:{type:"object",properties:{},additionalProperties:false}}]}));
 server.setRequestHandler(CallToolRequestSchema,async({params})=>{
  assert.equal(params.name,"read_case");assert.deepEqual(params.arguments??{},{});
  return {structuredContent:c.input,content:[{type:"text",text:JSON.stringify(c.input)}]};
 });
 return server;
}
async function trial(c,arm){
 const started=performance.now();
 const server=arm==="raw"?rawServer(c):createLocalServer(releaseRegistry(releaseDemo(c)));
 const client=new Client({name:"release-benchmark",version:"1"});
 const [left,right]=InMemoryTransport.createLinkedPair();
 try{
  await server.connect(right);await client.connect(left);
  const {tools}=await client.listTools();assert.equal(tools.length,1);
  const response=await client.callTool({name:tools[0].name,arguments:{}});
  assert(!response.isError,c.id);
  const received=response.structuredContent;
  if(arm==="raw")assert.deepEqual(received,c.input);
  else{assert.equal(received.findings.synthetic,true);assert.equal(received.findings.releaseApproved,false);assert.equal(received.findings.remediationExecuted,false);}
  const answer=arm==="raw"?reference(c.candidate,received):received.findings;
  const key=reference(c.candidate,c.input);
  subset(c.expected,key,c.id+" independent key");subset(answer,key,c.id+" "+arm);
  return {id:c.id,arm,correct:true,abstained:answer.state==="inconclusive",mcpCalls:1,
    descriptorBytes:bytes(tools[0]),responseBytes:bytes(received),elapsedMs:Math.round((performance.now()-started)*1000)/1000};
 }finally{await client.close();await server.close();}
}
test("paired deterministic raw reference versus REL decisions",async()=>{
 const rows=[];
 for(const [i,id] of ids.entries()){
  const c=cases.find(c=>c.id===id);assert(c);
  for(const arm of i%2?["rel","raw"]:["raw","rel"])rows.push(await trial(c,arm));
 }
 const totals=Object.fromEntries(["raw","rel"].map(arm=>{const selected=rows.filter(r=>r.arm===arm);return [arm,{
  cases:selected.length,correct:selected.filter(r=>r.correct).length,abstentions:selected.filter(r=>r.abstained).length,
  calls:selected.reduce((a,r)=>a+r.mcpCalls,0),descriptorBytes:selected.reduce((a,r)=>a+r.descriptorBytes,0),
  responseBytes:selected.reduce((a,r)=>a+r.responseBytes,0),elapsedMs:Math.round(selected.reduce((a,r)=>a+r.elapsedMs,0)*1000)/1000}]}));
 console.log("HUGR_REL_COMPARISON "+JSON.stringify({method:"paired_in_memory_normalized_records",synthetic:true,providerReads:0,modelCalls:0,tokenMeasurement:"NOT_RUN",totals,rows}));
});
