import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { collectBatch, collectDecisions, evidenceTemplates, preflight, replayBatch } from "../session.mjs";
import { page } from "../sentry.mock.mjs";
import { checkRequest } from "../../test/reviewed-operations.mjs";
import { collectors } from "./sentry.mjs";
import { tasks } from "./sentry.examples.mjs";

const incident="sentry/postmortem_builder",prevent="sentry/prevent_security_context",replay="sentry/replay_evidence_harvest";
const now=1700000000,start=now-300;
const iso=seconds=>new Date(seconds*1000).toISOString();
const interval={organization:"acme",projectId:"937223",start,end:now};
const base="/api/0/organizations/acme/",issue=base+"issues/8862222/",repos="/api/0/organizations/723443/repos/";
const clock=()=>now*1000;
const env={SENTRY_AUTH_TOKEN:"synthetic-only"};
const selection=(id,options)=>({version:1,sources:[{id,options,connection:{region:"de"}}]});
const invalid={code:"invalid_observation"};
function paged(body,path,next) {
  const {headers}=page(body,path,next);
  return Response.json(body,{headers});
}
async function answer(id,options,get,kind="hybrid") {
  const [tool]=(await collectDecisions(selection(id,options),{clock,env,async fetchImpl(url,init) {
    checkRequest(id,url,init);
    assert.equal(init.method,"GET");
    assert.equal(init.redirect,"error");
    assert.equal(url.origin,"https://de.sentry.io");
    return get(url.pathname,url.searchParams);
  }})).values();
  const signal=new AbortController().signal;
  assert.equal((await tool.invoke({projectId:"other"},signal)).isError,true);
  const {structuredContent:result}=await tool.invoke({},signal);
  assert.equal(result.findings.kind,kind);
  assert.deepEqual(result.findings.query,{});
  const text=JSON.stringify(result);
  assert(Buffer.byteLength(text)<=20000);
  assert.doesNotMatch(text,/private|synthetic-only|acme\/shop|937223|8862222|723443|8192743/);
  return result.findings.answer;
}
const direct={incident:"I1",incidentLogs:{...interval,environment:"prod",projectSlug:"shop"}};
const steps=["detected","acknowledged","mitigated","resolved"];
const tag=key=>"tag[incident."+key+", string]";
function milestone(i,seconds=start+i*10) {
  return {project:"shop",environment:"prod",timestamp:iso(seconds),
    [tag("alias")]:"I1",[tag("record")]:"privateID"+i,[tag("source")]:"private",
    [tag("milestone")]:steps[i%4],[tag("seconds")]:String(seconds)};
}
const logs=(data,next,meta={dataScanned:"full"})=>paged({data,meta},base+"events/",next);
const logged=get=>answer(incident,direct,get,"direct");
test("direct incident milestones use explicit event seconds and preserve scoped Explore filters on each page",async()=>{
  let count=0;
  const result=await logged((path,q)=>{
    assert.equal(path,base+"events/");
    assert.deepEqual(q.getAll("field"),["project","environment","timestamp",
      ...["alias","record","source","milestone","seconds"].map(tag)]);
    assert.equal(q.get("query"),'incident.alias:"I1"');
    assert.equal(q.get("dataset"),"logs");
    assert.equal(q.get("project"),interval.projectId);
    assert.equal(q.get("environment"),"prod");
    assert.equal(q.get("start"),iso(start));
    assert.equal(q.get("end"),iso(now));
    assert.equal(q.get("cursor"),count ? "0:2:0" : null);
    if (count++===0) return logs([milestone(0),milestone(1)],"0:2:0");
    return logs([{...milestone(2,start+90),timestamp:iso(now-1)},milestone(3,start+100)]);
  });
  assert.equal(count,2);
  assert.equal(result.totalSeconds,100);
  assert.equal(result.dominant,"ack_to_mitigation");
  assert.equal(result.durations[1].seconds,80);
  assert.match(result.milestones[0].records[0].record,/^t[0-9a-f]{22}$/);
  assert.match(result.milestones[0].records[0].source,/^s[0-9a-f]{22}$/);
  const empty=await logged(()=>logs([]));
  assert.equal(empty.validTimelines,0);
  assert(empty.milestones.every(m=>m.state==="missing"));
  const full=await logged(()=>logs(Array.from({length:32},(_,i)=>milestone(i,start+Math.floor(i/4)+(i%4)*20))));
  assert.equal(full.validTimelines,4096);
});
test("incident logs reject ambiguous, incomplete, excessive, foreign and malformed records",async()=>{
  for (const diff of [{project:"other"},{environment:"test"},{timestamp:iso(now)},{[tag("alias")]:"I2"},
    {[tag("seconds")]:String(start-1)},{[tag("seconds")]:String(start+1)},{[tag("seconds")]:"1.5"},
    {[tag("milestone")]:"assigned"},{[tag("source")]:null}]) {
    await assert.rejects(logged(()=>logs([{...milestone(0),...diff}])),invalid);
  }
  for (const get of [()=>logs([milestone(0),milestone(0)]),()=>logs([milestone(0)],"0:1:0"),
    ()=>logs(Array.from({length:33},(_,i)=>milestone(i,start+i))),()=>Response.json({data:[],meta:{}}),
    ()=>logs([],null,{dataScanned:"partial"}),()=>logs([],null,{ingestion:{status:"healthy",completeThrough:now*1000-1}})]) {
    await assert.rejects(logged(get),invalid);
  }
});
const notes={incident:"I1",issueNotes:{...interval,issueId:"8862222",markers:[{activityId:"8192743",milestone:"detected"}]},
  transitions:[{record:"review",source:"host",incident:"I1",milestone:"detected",at:start+10}]};
const metadata={id:"8862222",project:{id:interval.projectId},title:"private",
  issueCategory:"error",status:"resolved",firstSeen:iso(start),lastSeen:iso(now-1)};
const note={type:"note",id:"8192743",dateCreated:iso(start+.5),data:{text:"private"}};
test("only selected issue notes mark milestones, independent contradictory records survive",async()=>{
  const calls=[];
  const result=await answer(incident,notes,(path,q)=>{
    calls.push(path);
    if (path===issue) {
      assert.deepEqual(q.getAll("collapse"),["tags","stats","release"]);
      return Response.json(metadata);
    }
    return Response.json({activity:[note,{type:"set_resolved",id:"123",dateCreated:iso(now-1)}]});
  });
  assert.deepEqual(calls,[issue,issue+"activities/"]);
  assert.equal(result.milestones[0].state,"conflict");
  assert.deepEqual(result.milestones[0].records.map(r=>r.at),[start,start+10]);
  assert.equal(result.milestones[3].state,"missing");
  for (const activity of [[],[note,note],[{...note,type:"assigned"}],[{...note,dateCreated:iso(now)}],
    [{...note,dateCreated:"yesterday"}],Array(101).fill(note)]) {
    await assert.rejects(answer(incident,notes,path=>Response.json(path===issue ? metadata : {activity})),invalid);
  }
});
const repo={name:"acme/shop",id:"8192743",dateCreated:iso(start-1)};
const batch={batch:"jan",organizationId:"723443",repositoryId:repo.id,capturedAt:start,
  findings:[{finding:"F",state:"pending",severity:"critical"}]};
const report={repositoryScope:{organizationId:batch.organizationId,name:repo.name},
  sourceBatches:[batch,{...batch,batch:"feb",repositoryId:"1234"},{...batch,batch:"mar",repositoryId:null}]};
test("active repository name resolves to one exact ID across pages and joins the original source batch IDs",async()=>{
  let count=0;
  const result=await answer(prevent,report,(path,q)=>{
    assert.equal(path,repos);
    assert.deepEqual(Object.fromEntries(q),{query:repo.name,status:"active",per_page:"100",...(count && {cursor:"0:1:0"})});
    if (count++===0) return paged([{...repo,name:repo.name+"-docs",id:"1234"}],path,"0:1:0");
    return paged([repo],path);
  });
  assert.equal(count,2);
  assert.match(result.repository,/^r[0-9a-f]{22}$/);
  assert.deepEqual(result.batches.map(b=>b.scope),["matched","external","unknown"]);
  assert.deepEqual(result.inScope.pending,["F"]);
  assert.deepEqual(result.scopeBounds.conflictsWithMatched,["mar"]);
});
test("repository name ambiguity, stale scope, unexpected data and incomplete pages abort",async()=>{
  for (const rows of [[],[repo,repo],[repo,{...repo,id:"42"}],[{...repo,name:repo.name+"-docs"}],
    [{...repo,dateCreated:iso(start+1)}],[{...repo,id:42}],[{...repo,organizationId:"999"}],[{...repo,status:"deleted"}]]) {
    await assert.rejects(answer(prevent,report,()=>paged(rows,repos)),invalid);
  }
  await assert.rejects(answer(prevent,report,()=>Response.json([repo])),invalid);
  let reads=0;
  await assert.rejects(answer(prevent,report,()=>paged([{...repo,id:String(++reads)}],repos,"0:"+reads+":0")),invalid);
  assert.equal(reads,4);
  const repeated={...report,sourceBatches:[batch,{...batch,batch:"other"}]};
  await assert.rejects(answer(prevent,repeated,()=>paged([repo],repos)),invalid);
});
const toy={synthetic:true,example:"toy",scopeAlias:"demo",
  toyReferences:{scopeAlias:"demo",replayAlias:"toy",capturedAt:now,
    references:{state:"complete",errorAliases:["submit","retry","cart","tax"]},
    associations:{state:"complete",records:["A","A","B","C","D"].map((issueAlias,i)=>({
      issueAlias,errorAlias:["submit","retry","cart","tax","unused"][i],outcome:"linked",
    }))}},
  syntheticIndex:{...interval,example:"toy",issues:[{issueAlias:"A",issueId:metadata.id},
    {issueAlias:"B",issueId:"333"},{issueAlias:"D",issueId:"444"}]}};
test("synthetic CI links use only host-selected test issues, distinct missing, uncertain and disputed sources",async()=>{
  const calls=[];
  const result=await answer(replay,toy,path=>{
    calls.push(path);
    return path===issue ? Response.json(metadata) : new Response(null,{status:404});
  });
  assert.deepEqual(calls,[issue,base+"issues/333/"]);
  assert.deepEqual(result.confirmed,["submit","retry"]);
  assert.deepEqual(result.checks.map(c=>c.result),["confirmed","confirmed","unknown_presence","missing_issue"]);
  assert.equal(result.checks[0].status,"resolved");
  assert.deepEqual(result.unusedLinks,["unused"]);
  const other={...toy,syntheticIndex:{...toy.syntheticIndex,example:"other"}};
  const disputed=await answer(replay,other,path=>path===issue ? Response.json(metadata) : new Response(null,{status:404}));
  assert.deepEqual(disputed.collisions,["A"]);
  assert.deepEqual(disputed.confirmed,[]);
  assert.equal(disputed.fixtureReview,null);
});
test("synthetic index rejects stale or reused issues and malformed status, identity or attribution",async()=>{
  for (const diff of [{id:"999"},{project:{id:"123"}},{issueCategory:"feedback"},{firstSeen:iso(start-1)},
    {lastSeen:iso(now)},{lastSeen:null},{status:"private"},{firstSeen:iso(now)}]) {
    await assert.rejects(answer(replay,toy,()=>Response.json({...metadata,...diff})),invalid);
  }
  for (const patch of [{synthetic:false},{scopeAlias:"other"},{toyReferences:{...toy.toyReferences,capturedAt:now-1}},
    {syntheticIndex:{...toy.syntheticIndex,issues:[toy.syntheticIndex.issues[0],toy.syntheticIndex.issues[0]]}}]) {
    assert.equal(collectors[replay].config.safeParse({...toy,...patch}).success,false);
  }
});
const modes=[[incident,direct],[incident,notes],[prevent,report],[replay,toy]];
test("Sentry API scopes stay host-only, legacy fixtures run locally, provider errors stay distinct",async()=>{
  for (const [id,options] of modes) {
    const entry=collectors[id];
    assert.equal(entry.kindFor(entry.config.parse(tasks[id].options)),"local");
    const conflicting=id===incident ? {summaries:[]} : tasks[id].options;
    assert.equal(entry.config.safeParse({...conflicting,...options}).success,false);
    for (const field of ["incidentLogs","issueNotes","repositoryScope","syntheticIndex"]) {
      assert(!entry.evidenceFields.includes(field));
    }
    await assert.rejects(preflight(selection(id,options),{clock,env:{}}),{code:"not_configured"});
    for (const [status,code] of [[403,"access_denied"],[429,"rate_limited"],[500,"upstream_failed"]]) {
      await assert.rejects(answer(id,options,()=>new Response("private",{status})),{code});
    }
  }
  assert(!collectors[prevent].config.safeParse({...report,sourceBatches:[{...batch,organizationId:"44"}]}).success);
  assert(!collectors[incident].config.safeParse({...notes,issueNotes:{...notes.issueNotes,issueId:"../bad"}}).success);
});
test("stale independent records fail before the first provider request",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"sentry-evidence-"));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const config=selection(prevent,{repositoryScope:report.repositoryScope});
  const file=join(directory,"batches.json");
  config.sources[0].evidence={file,fields:["sourceBatches"],maxAgeSeconds:60};
  const [template]=evidenceTemplates(config);
  await writeFile(file,JSON.stringify({...template,observedAt:now-61,options:{sourceBatches:report.sourceBatches}}),{mode:0o600});
  let calls=0;
  await assert.rejects(collectDecisions(config,{clock,env,async fetchImpl(){calls++;}}),{code:"evidence_stale"});
  assert.equal(calls,0);
});
test("encrypted Sentry history replays all API modes offline and binds each host selection",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"sentry-history-"));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const offline={clock,env:{HUGR_MCP_HISTORY_KEY:randomBytes(32).toString("hex")}};
  for (const [id,options] of modes) {
    const config={...selection(id,options),history:{directory,snapshotTtlSeconds:60}};
    const batch=await collectBatch(config,{clock,env:{...env,...offline.env},async fetchImpl(url) {
      if (url.pathname===repos) return paged([repo],repos);
      if (url.pathname===base+"events/") return logs([milestone(0)]);
      if (url.pathname===issue+"activities/") return Response.json({activity:[note]});
      if (url.pathname===issue) return Response.json(metadata);
      return new Response(null,{status:404});
    }});
    const read=({registry})=>[...registry.values()][0].invoke({},new AbortController().signal);
    const result=await read(batch);
    assert.ok(result.structuredContent?.findings?.answer);
    assert.deepEqual(await read(await replayBatch(config,offline)),result);
    config.sources[0].connection.region="us";
    await assert.rejects(replayBatch(config,offline),{code:"snapshot_mismatch"});
  }
});
