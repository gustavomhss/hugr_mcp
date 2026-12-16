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

test("backlog ranks post-removal volume in triage and marks truncated counts as minima",async()=>{
  const now=tasks[backlog].now,iso=t=>new Date(t*1000).toISOString();
  const edit=(r,path,q)=>{
    if (q.project) {
      r.body=r.body.slice(0,2);
      for (const row of r.body) row.lastSeen=iso(now-11);
    } else if (path.endsWith("/events/")) {
      const groupID=path.split("/").at(-3);
      if (groupID==="78") r.headers.set("link",'<x>; rel="next"; results="true"; cursor="more"');
      r.body=Array.from({length:50},(_,i)=>({groupID,projectID:"123",eventID:i.toString(16).padStart(32,"0"),
        dateCreated:iso(now-11-i)}));
    } else r.body.activity[0].dateCreated=iso(now-(path.endsWith("/78/activities/") ? 50.5 : 12.5));
  };
  const answer=await run(backlog,{},edit);
  assert.deepEqual(answer.issues.map(i=>[i.recentEvents,i.eventsSinceRemoval,i.removalCountBasis]),
    [[50,40,"at_least"],[50,2,"exact"]]);
  const conflict=await run(backlog,{},(r,path,q)=>{
    edit(r,path,q);
    if (path.endsWith("/activities/")) r.body.activity.push({...r.body.activity[0],type:"assigned"});
  });
  assert.ok(conflict.issues.every(i=>i.eventsSinceRemoval===null && i.removalCountBasis==="unknown"));
  assert.equal((await run(backlog)).issues[0].removalCountBasis,"exact");
});

test("forensic selection exposes every tied latest eligible event independently of list order",async()=>{
  const c=collectors[forensic],{options,now}=tasks[forensic];
  const inspect=async(order,drift=0)=>{
    const event=ch=>({eventID:ch.repeat(32),projectID:"123",groupID:"77",
      dateCreated:new Date((now-(ch==="c" ? 11 : 10))*1000).toISOString().replace(".000Z",".000001Z")});
    const result=await c.collect(c.config.parse(options),{now,async get(path,q){
      if (q.collapse) {
        const ch=path.split("/").at(-2)[0],row=event(ch);
        if (ch==="a") row.dateCreated=new Date((now-10+drift)*1000).toISOString();
        return {body:row};
      }
      const response=await tasks[forensic].mock({path});
      if (path.endsWith("/events/")) response.body=order.map(event);
      return response;
    }});
    return c.answer.parse(result);
  };
  const order=["a","b","c"],a=await inspect(order),b=await inspect([...order].reverse());
  assert.deepEqual(a.latestEligible,a.events.slice(0,2).map(e=>e.event));
  assert.deepEqual(a.latestEligible,b.latestEligible);
  assert.equal(a.selected,null);
  assert.equal(b.selected,null);
  const failure=await inspect(order,6);
  assert.equal(failure.latestEligible.length,1);
  assert.equal(failure.selected,failure.latestEligible[0]);
});

test("phase ranges require one strict winner across all chronological combinations",async()=>{
  const review=(values,resolvedAt=45)=>run(incident,{transitions:[
    ["detected",0],["acknowledged",2],...values.map(t=>["mitigated",t]),["resolved",resolvedAt],
  ].map(([milestone,t],i)=>({incident:"I1",record:"r"+i,source:"review",milestone,at:t*60}))});
  const a=await review([40,42,40,1,46]);
  assert.equal(a.milestones[2].state,"conflict");
  assert.equal(a.validTimelines,2);
  assert.deepEqual(a.ranges[1],{phase:"ack_to_mitigation",minSeconds:2280,maxSeconds:2400});
  assert.equal(a.dominant,"ack_to_mitigation");
  assert.deepEqual(a.longest,["ack_to_mitigation"]);
  assert.equal((await review([20,42])).dominant,null);
  assert.equal((await review([24,42],46)).dominant,null);
  const impossible=await review([1,50]);
  assert.equal(impossible.validTimelines,0);
  assert.ok(impossible.ranges.every(r=>r.minSeconds===null && r.maxSeconds===null));
  assert.equal(impossible.dominant,null);
});

test("Prevent separates critical and unclassified pending findings by authorized batch",async()=>{
  const batch={batch:"A",repository:"A",findings:["critical","low","unknown","critical","unknown"].map((severity,i)=>({
    severity,finding:"F"+(i+1),state:i===3 ? "resolved" : i===4 ? "unknown" : "pending",
  }))};
  const foreign={...batch,repository:"B",batch:"B"};
  const {inScope}=await run(prevent,{batches:[batch,foreign,{...foreign,batch:"C",repository:null}]});
  assert.deepEqual(inScope.pending,["F1","F2","F3"]);
  assert.deepEqual(inScope.critical,[{batch:"A",findings:["F1"]}]);
  assert.deepEqual(inScope.needsSeverity,[{batch:"A",findings:["F3"]}]);
  assert.equal(inScope.pendingCritical,1);
  assert.equal((await run(prevent,{batches:[foreign]})).inScope,null);
  const full=await run(prevent,{batches:Array.from({length:8},(_,i)=>({
    batch:String(i).padStart(24,"a"),repository:"A",findings:Array.from({length:16},(_,j)=>({
      finding:String(i*16+j).padStart(24,"f"),state:"pending",severity:j%2 ? "critical" : "unknown",
    })),
  }))});
  assert.ok(Buffer.byteLength(JSON.stringify(full))<19000);
  assert.equal(full.inScope.pendingCritical,64);
});

test("backlog requires lastSeen to match the newest event on a complete list",async()=>{
  const iso=offset=>new Date((tasks[backlog].now-offset)*1000).toISOString();
  const read=async(lastSeen,more=false)=>{
    const {issues:[issue]}=await run(backlog,{},(r,path,q)=>{
      if (q.project) r.body=[{...r.body[0],lastSeen}];
      else if (path.endsWith("/events/")) {
        r.body=[{...r.body[0],dateCreated:iso(180)}];
        if (more) r.headers.set("link",'<x>; rel="next"; results="true"; cursor="more"');
      } else r.body.activity[0].dateCreated=iso(120);
    });
    return [issue.action,issue.eventsSinceRemoval,issue.removalCountBasis,issue.recentEvents];
  };
  for (const value of [iso(60),iso(180).replace(".000Z",".000001Z"),iso(181)])
    assert.deepEqual(await read(value),["confirm",null,"unknown",1]);
  assert.deepEqual(await read(iso(180)),["triage",0,"exact",1]);
  assert.deepEqual(await read(iso(60),true),["triage",0,"at_least",1]);
  assert.deepEqual(await read(iso(181),true),["confirm",null,"unknown",1]);
});

test("latest activity can establish review age and one more event than a truncated page",async()=>{
  const iso=offset=>new Date((tasks[backlog].now-offset)*1000).toISOString();
  const review=async(lastSeen,removal,listed=iso(70))=>{
    const {issues:[issue]}=await run(backlog,{reviewAfterSeconds:60},(r,path,q)=>{
      if (q.project) r.body=[{...r.body[0],lastSeen}];
      else if (path.endsWith("/events/")) {
        r.body=[{...r.body[0],dateCreated:listed}];
        r.headers.set("link",'<x>; rel="next"; results="true"; cursor="more"');
      } else r.body.activity[0].dateCreated=removal;
    });
    return issue.postRemoval;
  };
  assert.deepEqual(await review(iso(60),iso(120)),{activity:"later",latestOffsetUs:60000000,
    minimumEvents:2,reviewAfterSeconds:60,reachedReviewAge:true});
  const boundary=await review(iso(60),iso(120).replace(".000Z",".000001Z"),iso(60));
  assert.equal(boundary.minimumEvents,1);
  assert.equal(boundary.reachedReviewAge,false);
  assert.equal((await review(iso(60),iso(60))).activity,"tied");
  assert.equal((await review(iso(60),iso(40))).activity,"earlier");
  assert.equal((await review(iso(80),iso(120))).reachedReviewAge,null);
  assert.equal((await run(backlog)).issues[0].postRemoval.reachedReviewAge,null);
  await assert.rejects(run(backlog,{reviewAfterSeconds:0}));
});

test("per-project excess cannot be paid with unused headroom on a different project",async()=>{
  const manifest=[{project:"large",projectId:"456"},{project:"small",projectId:"123"}];
  const exact=(budget,limit=9)=>run(baseline,{manifest,limit,resolutionBudget:budget},(r,p,q)=>{
    if (q.cursor) r.headers.set("link",'<x>; rel="next"; results="false"');
  });
  assert.deepEqual((await exact(2)).budgetReview,{budget:2,guaranteed:["small"],optimistic:["small"],allProjects:"insufficient"});
  assert.equal((await exact(3)).budgetReview.allProjects,"within_budget");
  const partial=await run(baseline,{resolutionBudget:1});
  assert.equal(partial.minimumExcess,1);
  assert.equal(partial.exactExcess,null);
  assert.deepEqual(partial.budgetReview,{budget:1,guaranteed:["A"],optimistic:["A","C","B"],allProjects:"unknown"});
  assert.equal((await run(baseline,{resolutionBudget:0})).budgetReview.allProjects,"insufficient");
  await assert.rejects(run(baseline,{resolutionBudget:1e9+1}));
});

test("minimum milestone checks identify the complete longest set including ties",async()=>{
  const review=groups=>run(incident,{transitions:groups.flatMap((values,i)=>values.map((at,j)=>({
    record:"r"+i+j,incident:"I1",source:"review",at,milestone:["detected","acknowledged","mitigated","resolved"][i],
  })))});
  const result=await review([[0],[1,4],[6,9],[10]]);
  assert.deepEqual(result.verifyMilestones,[["acknowledged","mitigated"]]);
  assert.deepEqual(result.possibleLongest,[["ack_to_mitigation"],["detection_to_ack","mitigation_to_resolution"]]);
  assert.deepEqual((await review([[0],[2],[6,9],[10]])).verifyMilestones,[["mitigated"]]);
  assert.deepEqual((await review([[0],[2],[6],[10]])).verifyMilestones,[]);
  assert.equal((await review([[0],[],[6],[10]])).verifyMilestones,null);
  const full=await review(Array.from({length:4},(_,i)=>Array.from({length:8},(_,j)=>i*8+j)));
  assert.equal(full.validTimelines,4096);
  assert.deepEqual(full.verifyMilestones,[["detected","acknowledged","mitigated","resolved"]]);
});
