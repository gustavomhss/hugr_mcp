import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./sentry.mjs";
import { tasks } from "./sentry.examples.mjs";

const backlog="sentry/error_backlog_overview", triage="sentry/incident_triage";
const forensic="sentry/issue_triage_and_forensics", incident="sentry/postmortem_builder";
const baseline="sentry/pre_deploy_baseline_snapshot", prevent="sentry/prevent_security_context";
const replay="sentry/replay_evidence_harvest";

async function run(id,options={},edit=()=>{}) {
  const task=tasks[id], c=collectors[id];
  const cfg=c.config.parse({...task.options,...options});
  let calls=0;
  const answer=await c.collect(cfg,{now:task.now,async get(path,query) {
    assert.notEqual(c.kind,"local");
    assert.ok(++calls<=32);
    assert.ok(path.startsWith("/api/0/organizations/acme/issues/"));
    const response=await task.mock({path,query});
    edit(response,path,query);
    return response;
  }});
  assert.deepEqual(c.answer.parse(answer),answer);
  return answer;
}

for (const [id,c] of Object.entries(collectors)) test(id+" operator example",async()=>{
  z.toJSONSchema(c.config,{io:"input"});
  z.toJSONSchema(c.answer,{io:"output"});
  await assert.rejects(run(id,{extra:"private"}));
  const answer=await run(id);
  for (const [key,value] of Object.entries(tasks[id].expected))
    assert.deepEqual(key.split(".").reduce((a,k)=>a[k],answer),value);
});

test("backlog preserves incomplete history, assignment conflict and page limits",async()=>{
  const {issues,moreIssues}=await run(backlog,{},(r,path,q)=>{
    if (q.project) {
      assert.deepEqual(q,{project:"123",query:"is:unresolved issue.category:error",shortIdLookup:"0",limit:"12",sort:"date"});
      r.headers.set("link",'<x>; rel="next"; results="true"; cursor="more"');
      r.body[0].assignedTo={type:"team",id:"321",name:"private"};
    }
    if (path.endsWith("/78/activities/")) r.body.activity=[];
    if (path.endsWith("/77/events/")) {
      assert.equal(q.start,new Date((tasks[backlog].now-30*86400)*1000).toISOString());
      r.headers.set("link",'<x>; rel="next"; results="true"; cursor="more"');
    }
  });
  assert.ok(moreIssues && issues[0].moreEvents);
  assert.equal(issues[0].history,"conflict");
  assert.equal(issues[0].action,"confirm");
  assert.equal(issues[1].history,"partial");
  assert.doesNotMatch(JSON.stringify(issues),/private/);
  await assert.rejects(run(backlog,{},(r,p)=>{if (p.endsWith("/77/events/")) r.body[0].groupID="78";}));
  await assert.rejects(run(backlog,{},(r,p,q)=>{if(q.project) delete r.body[0].assignedTo;}));
  await assert.rejects(run(backlog,{},(r,p,q)=>{if (q.project) r.body[0].issueCategory="feedback";}));
  assert.deepEqual((await run(backlog,{},(r)=>{r.body=[];})).issues,[]);
});

test("event details compare microseconds, identity and only the scoped batch",async()=>{
  const result=await run(forensic,{},(r,p)=>{
    if (p.includes("a".repeat(32))) r.body.dateCreated=r.body.dateCreated.replace(".000Z",".000001Z");
    if (p.includes("b".repeat(32))) r.body.eventID="a".repeat(32);
  });
  assert.equal(result.selected,null);
  assert.equal(result.events[1].offsetUs,5000001);
  assert.equal(result.events[1].listPosition,1);
  assert.equal(result.events[0].reason,"event_mismatch");
  assert.equal(result.events[0].detailUs,null);
  const wrongIssue=await run(forensic,{},(r,p,q)=>{if (q.collapse) r.body.groupID="78";});
  assert.equal(wrongIssue.events[0].reason,"issue_mismatch");
  assert.equal(wrongIssue.selected,null);
  await assert.rejects(run(forensic,{},(r,p,q)=>{if (q.collapse) r.body.projectID="999";}));
  await assert.rejects(run(forensic,{end:tasks[forensic].now+1}));
  await assert.rejects(run(forensic,{},(r,p)=>{if (p.endsWith("/events/")) r.body.push(r.body[0]);}));
  assert.equal((await run(forensic,{},(r,p)=>{if (p.endsWith("/events/")) r.body=[];})).selected,null);
});

test("manifest equality is within only for exact counts, all pages retain project and environment",async()=>{
  const exact=await run(baseline,{manifest:tasks[baseline].options.manifest.slice(0,2)},(r,p,q)=>{
    assert.equal(q.environment,"prod");
    assert.equal(q.query,"is:unresolved");
    if (q.cursor) {
      assert.equal(q.project,"456");
      assert.equal(q.cursor,"0:10:0");
      r.headers.set("link",'<x>; rel="next"; results="false"');
    }
  });
  assert.equal(exact.exactTotal,21);
  assert.equal(exact.projects[0].comparison,"within");
  assert.equal((await run(baseline,{limit:11})).projects[1].comparison,"unknown");
  await assert.rejects(run(baseline,{},r=>r.headers.delete("link")));
  await assert.rejects(run(baseline,{},r=>{r.body[0].project.id="789";}));
  await assert.rejects(run(baseline,{},(r,p,q)=>{if (q.cursor) r.body[0].id="11";}));
  await assert.rejects(run(baseline,{},(r,p,q)=>{if (q.cursor) r.headers.set("link",'<x>; rel="next"; results="true"; cursor="0:10:0"');}));
});

test("rule retries exclude wrong incident identities and explicit negative or matched lookups",async()=>{
  const incidents=["R1","R2","R3","R4","R1"].map((rule,i)=>({incident:"I"+i,returnedIncident:"I"+i,rule}));
  incidents[4].returnedIncident="other";
  const rules=[{requested:"R1",outcome:"found",returned:"R1"},{requested:"R2",outcome:"absent",returned:null},
    {requested:"R3",outcome:"unknown",returned:null}];
  const result=await run(triage,{incidents,rules});
  assert.equal(result.confirmedAbsent,1);
  assert.deepEqual(result.incidents.map(i=>i.reason),["matched","absent","rule_unknown","no_lookup","incident_mismatch"]);
  assert.deepEqual(result.recheck.map(r=>r.rule),["R3","R4"]);
  await assert.rejects(run(triage,{rules:[rules[0],rules[0]]}));
});

test("only ordered comparable phases rank, foreign and future records cannot substitute",async()=>{
  const rows=tasks[incident].options.transitions.filter(t=>t.record!=="t4");
  const result=await run(incident,{transitions:[...rows,{...rows[0],record:"t6",incident:"other"}]});
  assert.deepEqual(result.longest,["mitigation_to_resolution"]);
  assert.deepEqual(result.excludedRecords,["t6"]);
  const future=await run(incident,{transitions:rows.map(t=>t.record==="t5" ? {...t,at:t.at+1} : t)});
  assert.equal(future.totalSeconds,null);
  assert.deepEqual(future.longest,[]);
  const reversed=await run(incident,{transitions:rows.map(t=>t.record==="t2" ? {...t,at:t.at+2000} : t)});
  assert.ok(reversed.outOfOrder);
  assert.deepEqual(reversed.longest,[]);
  assert.equal((await run(incident,{transitions:[]})).totalSeconds,null);
});

test("foreign and unattributed batches do not create an in-scope zero",async()=>{
  const [a,b]=tasks[prevent].options.batches;
  const result=await run(prevent,{batches:[b,{...a,repository:null}]});
  assert.equal(result.inScope,null);
  assert.deepEqual(result.review,["two","one"]);
  assert.deepEqual((await run(prevent,{repository:"B"})).inScope.pending,["F3"]);
  await assert.rejects(run(prevent,{batches:[a,{...a,batch:"other"}]}));
});

test("all synthetic origins must match, even with an identical issue key",async()=>{
  const index={example:"A",rows:["I7"]};
  assert.deepEqual((await run(replay,{index})).confirmed,["E1"]);
  for (const key of ["errors","links","index"]) {
    const result=await run(replay,{index,[key]:{...tasks[replay].options[key],example:null}});
    assert.deepEqual(result.sourceGaps,[key]);
    assert.deepEqual(result.confirmed,[]);
  }
  assert.equal((await run(replay,{index:{example:"A",rows:[]}})).checks[0].result,"missing_issue");
  await assert.rejects(run(replay,{synthetic:false}));
});
