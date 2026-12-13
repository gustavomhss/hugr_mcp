import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { examples } from "../sentry.examples.mjs";
import { collectBatch, collectDecisions, preflight, replayBatch } from "../session.mjs";
import { collectors } from "./sentry.mjs";
import { tasks } from "./sentry.examples.mjs";
import { cases } from "../../test/utility/eight/replay.ts";

const triage="sentry/incident_triage",baseline="sentry/pre_deploy_baseline_snapshot";
const incident="sentry/postmortem_builder",prevent="sentry/prevent_security_context",replay="sentry/replay_evidence_harvest";
const now=1700000000;
async function local(id,options) {
  const entry=collectors[id];
  return entry.answer.parse(await entry.collect(entry.config.parse(options),{now}));
}
function selection(id,options) {
  return {version:1,sources:[{id,options,connection:{region:"de"}}]};
}
async function providerAnswer(id,options,get) {
  const [tool]=(await collectDecisions(selection(id,options),{
    env:{SENTRY_AUTH_TOKEN:"synthetic"},clock:()=>now*1000,
    async fetchImpl(url,init) {
      assert.equal(url.origin,"https://de.sentry.io");
      assert.equal(init.method,"GET");
      return get(url.pathname,Object.fromEntries(url.searchParams));
    },
  })).values();
  const {findings}=(await tool.invoke({},new AbortController().signal)).structuredContent;
  assert.equal(findings.kind,id===baseline ? "direct" : "hybrid");
  return findings.answer;
}

const workflowOptions={
  report:"run1",workflowScope:{organizationId:"111",allowedIds:["101","102","103","104"]},
  workflowIncidents:["101","101","102","103","104","105"].map((workflowId,i)=>({
    organizationId:"111",incident:"I"+i,returnedIncident:i===4 ? "other" : "I"+i,workflowId,
  })),
};
test("workflow lookups are host selected, deduplicated and never turn HTTP 404 into absence",async()=>{
  const reads=[];
  const answer=await providerAnswer(triage,workflowOptions,(path,query)=>{
    assert.deepEqual(query,{});
    reads.push(path);
    const id=path.split("/").at(-2);
    if (id==="102") return new Response(null,{status:404});
    return Response.json({organizationId:"111",id:id==="101" ? "999" : id,type:"alert",name:"private"});
  });
  assert.deepEqual(reads,["101","102","103"].map(id=>"/api/0/organizations/111/workflows/"+id+"/"));
  assert.deepEqual(answer.incidents.map(i=>i.reason),
    ["rule_mismatch","rule_mismatch","rule_unknown","matched","incident_mismatch","outside_scope"]);
  assert.equal(answer.confirmedAbsent,0);
  assert.deepEqual(answer.recheck[0].incidents,["I0","I1"]);
  assert.match(answer.recheck[0].rule,/^w[a-f0-9]{22}$/);
  assert.doesNotMatch(JSON.stringify(answer),/private/);
});
test("workflow namespace, organization, credentials and access boundaries are enforced",async()=>{
  const entry=collectors[triage];
  assert(!entry.evidenceFields.includes("workflowScope"));
  assert.equal(entry.kindFor(tasks[triage].options),"local");
  assert.throws(()=>entry.config.parse({...tasks[triage].options,workflowScope:workflowOptions.workflowScope}));
  const foreign={...workflowOptions.workflowIncidents[0],organizationId:"112"};
  assert.throws(()=>entry.config.parse({...workflowOptions,workflowIncidents:[foreign]}));
  await assert.rejects(preflight(selection(triage,workflowOptions),{env:{}}),{code:"not_configured"});
  await assert.rejects(providerAnswer(triage,workflowOptions,()=>new Response(null,{status:403})),{code:"access_denied"});
  await assert.rejects(providerAnswer(triage,workflowOptions,()=>Response.json({type:"alert",organizationId:"112",id:"101"})),
    {code:"invalid_observation"});
});

const version="api@1.0+sha";
const release={organization:"acme",release:"v2",environment:"prod",limit:10,
  releaseProjects:{version,slugs:["api","web","other"]}};
test("release maps only allowed project slugs and keeps missing IDs and pagination uncertainty",async()=>{
  const paths=[];
  assert.equal(collectors[baseline].kindFor(tasks[baseline].options),"hybrid");
  const answer=await providerAnswer(baseline,release,async(path,query)=>{
    paths.push(path);
    if (paths.length===1) return Response.json({version,projects:[
      {slug:"api",id:123},{slug:"web",id:456},{slug:"foreign",id:888},
    ]});
    assert.equal(query.environment,"prod");
    assert.equal(query.query,"is:unresolved");
    const {body,headers}=await tasks[baseline].mock({query});
    return Response.json(body,{headers});
  });
  assert.equal(paths[0],"/api/0/organizations/acme/releases/api%401.0%2Bsha/");
  assert.deepEqual(paths.slice(1),Array(3).fill("/api/0/organizations/acme/issues/"));
  assert.equal(answer.minimumTotal,21);
  assert.deepEqual(answer.aboveLimit,["web"]);
  assert.deepEqual(answer.missing,["other"]);
  assert.equal(answer.exactTotal,null);
});
test("release ambiguity or invalid scope aborts before issue reads",async()=>{
  const api={slug:"api",id:123};
  for (const body of [{version:"other",projects:[api]},{version,projects:[api,api]},
    {version,projects:[api,{slug:"web",id:"123"}]},{version,projects:[{slug:"api",id:2**54}]}]) {
    let calls=0;
    await assert.rejects(providerAnswer(baseline,release,()=>{calls++;return Response.json(body);}),{code:"invalid_observation"});
    assert.equal(calls,1);
  }
  for (const patch of [{version:"../bad"},{slugs:Array.from({length:16},(_,i)=>"p"+i)}]) {
    assert.throws(()=>collectors[baseline].config.parse({...release,releaseProjects:{...release.releaseProjects,...patch}}));
  }
});

test("incident exports expand into exact seconds, retaining independent conflicting milestones",async()=>{
  const row={incident:"I1",record:"t",source:"timeline",detectedAt:"2023-11-14T18:13:20-03:00",
    acknowledgedAt:now-3300,mitigatedAt:now-2400,resolvedAt:"2023-11-14T22:13:20.000Z"};
  const review={incident:"I1",record:"r",source:"review",mitigatedAt:now-1200,resolvedAt:null};
  const result=await local(incident,{incident:"I1",summaries:[row,review]});
  assert.equal(result.totalSeconds,3600);
  assert.deepEqual(result.longest,[]);
  assert.deepEqual(result.milestones[2].records.map(r=>r.record),["t-m","r-m"]);
  for (const detectedAt of ["2023-11-14T21:13:20.000001Z","2023-11-14T21:13:20"]) {
    await assert.rejects(local(incident,{incident:"I1",summaries:[{...row,detectedAt}]}));
  }
  await assert.rejects(local(incident,{incident:"I1",summaries:Array.from({length:9},(_,i)=>({...row,record:"t"+i}))}));
});
test("flat Prevent labels reconstruct batches without merging owners or double counting",async()=>{
  const {repository,batches}=tasks[prevent].options;
  const labels=batches.flatMap(({repository,batch,findings})=>findings.map(f=>({...f,batch,repository})));
  assert.deepEqual(await local(prevent,{repository,labels}),await local(prevent,{repository,batches}));
  for (const row of [{...labels[2],batch:"one"},{...labels[0],batch:"three"}]) {
    await assert.rejects(local(prevent,{repository,labels:[...labels,row]}));
  }
});
test("existing synthetic CI exports preserve source gaps and use only present index rows",async()=>{
  const [toyReferences,toyIndex]=cases[0].reads.map(r=>r.result);
  const pair={synthetic:true,example:"toy",scopeAlias:"example",toyReferences,toyIndex};
  const same=await local(replay,pair);
  assert.deepEqual(same.confirmed,["submit","retry","cart"]);
  assert.equal(same.checks.find(c=>c.error==="tax").result,"confirmed_absent");
  const other=await local(replay,{...pair,toyIndex:{...toyIndex,replayAlias:"other"}});
  assert.deepEqual(other.confirmed,[]);
  assert.deepEqual(other.collisions,["gateway","quantity"]);
  for (const patch of [{scopeAlias:"other"},{capturedAt:42},{issues:{...toyIndex.issues,state:"partial"}}]) {
    await assert.rejects(local(replay,{...pair,toyIndex:{...toyIndex,...patch}}));
  }
  await assert.rejects(local(replay,{...pair,synthetic:false}));
});

test("workflow scope review separates unauthorized references from permitted uncertain rechecks",async()=>{
  const options={...workflowOptions,workflowScope:{organizationId:"111",allowedIds:["101"]},
    workflowIncidents:["105","105","105","101"].map((workflowId,i)=>({
      organizationId:"111",incident:"I"+i,returnedIncident:"I"+i,workflowId,
    }))};
  const reads=[];
  const answer=await providerAnswer(triage,options,path=>{
    reads.push(path);
    return new Response(null,{status:404});
  });
  assert.deepEqual(reads,["/api/0/organizations/111/workflows/101/"]);
  assert.deepEqual(answer.recheck.map(r=>[r.affected,r.incidents]),[[1,["I3"]]]);
  assert.deepEqual(answer.scopeReview.map(r=>[r.affected,r.incidents]),[[3,["I0","I1","I2"]]]);
  assert.equal(answer.confirmedAbsent,0);
  assert.deepEqual(answer.incidents.map(i=>i.reason),["outside_scope","outside_scope","outside_scope","rule_unknown"]);
  assert.equal(answer.scopeReview[0].rule,answer.incidents[0].rule);
  assert.notEqual(answer.scopeReview[0].rule,answer.recheck[0].rule);
});

test("release coverage distinguishes an exact selection from an incomplete version without disclosing extras",async()=>{
  const options={...release,releaseProjects:{version,slugs:["api","web"]}};
  const inspect=async extra=>{
    const reads=[];
    const result=await providerAnswer(baseline,options,(path,q)=>{
      if (path.includes("/releases/")) return Response.json({version,projects:[{slug:"api",id:123},{slug:"web",id:456},...extra]});
      reads.push(q.project);
      return Response.json(Array.from({length:q.project==="123" ? 4 : 7},(_,i)=>({
        project:{id:q.project},id:String(i+1),status:"unresolved",
      })),{headers:{link:'<x>; rel="next"; results="false"'}});
    });
    assert.deepEqual(reads,["123","456"]);
    assert.equal(result.exactTotal,11);
    assert.equal(result.excludedProjects,extra.length);
    return result;
  };
  const partial=await inspect([{slug:"secret-team",id:899987}]);
  assert.equal(partial.releaseExactTotal,null);
  assert.doesNotMatch(JSON.stringify(partial),/secret-team|899987/);
  assert.equal((await inspect([])).releaseExactTotal,11);
});

test("synthetic integration check distinguishes explicit unlinked unknown link and unknown presence",async()=>{
  const origin={scopeAlias:"example",replayAlias:"toy",capturedAt:now};
  const pair={synthetic:true,example:"toy",scopeAlias:"example",
    toyReferences:{...origin,references:{state:"complete",errorAliases:["A","B","C"]},associations:{state:"complete",records:[
      {errorAlias:"A",outcome:"confirmed_unlinked",issueAlias:null},
      {errorAlias:"B",outcome:"unknown",issueAlias:null},
      {errorAlias:"C",outcome:"linked",issueAlias:"I"},
    ]}},toyIndex:{...origin,issues:{state:"complete",records:[{issueAlias:"I",presence:"unknown",status:"unknown"}]}}};
  const result=await local(replay,pair);
  assert.deepEqual(result.confirmed,[]);
  assert.deepEqual(result.checks.map(r=>[r.result,r.outcome,r.presence,r.status]),[
    ["confirmed_unlinked","confirmed_unlinked",null,null],["unknown_link","unknown",null,null],
    ["unknown_presence","linked","unknown","unknown"],
  ]);
  const row=pair.toyIndex.issues.records[0];
  row.presence="confirmed_absent";
  assert.equal((await local(replay,pair)).checks[2].result,"confirmed_absent");
  row.status="resolved";
  await assert.rejects(local(replay,pair));
  row.presence="present";
  assert.deepEqual((await local(replay,pair)).confirmed,["C"]);
  pair.toyIndex.replayAlias="other";
  const foreign=await local(replay,pair);
  assert.deepEqual(foreign.confirmed,[]);
  assert.equal(foreign.checks[2].result,"source_gap");
  assert.equal(foreign.checks[2].status,"resolved");
});

test("Sentry replays all eleven scoped answers and independent policies without provider access",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"sentry-replay-"));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const offline={clock:()=>now*1000,env:{HUGR_MCP_HISTORY_KEY:randomBytes(32).toString("hex")}};
  const policies={
    "sentry/alert_noise_audit":{cadences:[{rule:"high",channel:"mail",stage:1,minimumSeconds:300}]},
    "sentry/deploy_regression_report":{minimumRequests:50},
    "sentry/release_regression_analysis":{eventVersions:{previous:"v1",rows:[{eventId:"a".repeat(32),version:"v2"}]}},
  };
  const all={...examples,...tasks};
  assert.equal(Object.keys(all).length,11);
  for (const [id,sample] of Object.entries(all)) {
    const source={id,options:{...sample.options,...policies[id]}};
    if (sample.mock) source.connection={region:"de"};
    const config={version:1,bindScope:true,history:{directory,snapshotTtlSeconds:60},sources:[source]};
    const {registry}=await collectBatch(config,{...offline,env:{...offline.env,SENTRY_AUTH_TOKEN:"synthetic"},
      async fetchImpl(url) {
        const {body,headers}=await sample.mock({path:url.pathname,query:Object.fromEntries(url.searchParams)});
        return Response.json(body,{headers});
      }});
    const [tool]=registry.values();
    const answer=await tool.invoke({},new AbortController().signal);
    assert.ok(answer.structuredContent?.findings?.answer,id);
    assert.ok(Buffer.byteLength(JSON.stringify(answer.structuredContent))<=20000);
    const [saved]=(await replayBatch(config,offline)).registry.values();
    assert.deepEqual(await saved.invoke({},new AbortController().signal),answer,id);
    if (policies[id]) {
      const changed={...config,sources:[{...source,options:sample.options}]};
      await assert.rejects(replayBatch(changed,offline),{code:"snapshot_mismatch"});
    }
  }
});
