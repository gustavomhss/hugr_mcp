import assert from "node:assert/strict";
import test from "node:test";
import { bindTask } from "./bind.mjs";
import { collectors } from "./sentry.mjs";
import { page } from "../sentry.mock.mjs";

async function review(name, field, options, io={}) {
  const id="sentry/"+name, entry=collectors[id], kind=entry.kindFor?.(options) ?? entry.kind;
  const answer=await entry.collect(entry.config.parse(options),{now:5000,...io});
  const tool=bindTask(id,entry,{answer,kind,query:{},sourceSha256:"a".repeat(64)});
  const result=await tool.invoke({},new AbortController().signal);
  assert.deepEqual(result.structuredContent.findings.answer,answer);
  const {[field]:value,...legacy}=answer;
  assert.notEqual(value,undefined);
  assert.deepEqual(entry.answer.parse(legacy),legacy);
  assert.equal(entry.answer.safeParse({...answer,[field]:{extra:true}}).success,false);
  return answer;
}

function rules(ids,pairs) {
  return review("incident_triage","identityReview",{report:"synthetic",
    incidents:ids.map((rule,i)=>({rule,incident:"i"+i,returnedIncident:rule==="wrong" ? "other" : "i"+i})),
    rules:pairs.map(([requested,returned])=>({requested,returned,outcome:returned ? "found" : "absent"}))});
}
test("a swap with a shared return and a chain ending in absence stay separate and unresolved",async()=>{
  const pairs=[["c","a"],["b","a"],["a","b"],["d","e"],["e","f"],["f",null],["wrong","b"]];
  const ids=["a","b","c","a","d","e","f","wrong","missing"];
  const answer=await rules(ids,pairs);
  assert.deepEqual(answer.identityReview,[
    {requests:["a","b","c"],sharedReturns:["a"],affected:4,end:null,terminal:"cycle"},
    {requests:["d","e"],sharedReturns:[],affected:2,end:"f",terminal:"absent"},
  ]);
  assert.equal(answer.confirmedAbsent,1);
  assert.equal(answer.recheck.length,6);
  assert.deepEqual((await rules(ids.reverse(),pairs.reverse())).identityReview,answer.identityReview);
  const repeated=await rules(["a","a","b"],[["a","b"],["b","b"]]);
  assert.deepEqual(repeated.identityReview,[{requests:["a"],affected:2,sharedReturns:[],end:"b",terminal:"matched"}]);
});

async function clocks(times,toleranceSeconds=5,more=false) {
  const events=times.map(([listed],i)=>({projectID:"1",groupID:"2",eventID:i.toString(16).padStart(32,"0"),
    dateCreated:new Date(listed*1000).toISOString()}));
  let reads=0;
  const answer=await review("issue_triage_and_forensics","clockReview",
    {projectId:"1",issueId:"2",organization:"demo",start:100,end:5000,toleranceSeconds},{
      async get(path,q) {
        reads++;
        if (path.endsWith("/2/")) return {body:{id:"2",project:{id:"1"}}};
        if (path.endsWith("/events/")) return page(events,path,more ? "more" : null);
        assert.equal(q.collapse,"adjacentEvents");
        const i=events.findIndex(e=>path.endsWith("/"+e.eventID+"/"));
        const [,detail,groupID="2"]=times[i];
        return {body:{...events[i],groupID,dateCreated:typeof detail==="number" ?
          new Date(detail*1000).toISOString() : detail}};
      },
    });
  assert.equal(reads,times.length+2);
  return answer;
}
test("tolerance bands skip irrelevant admissions and exclude unusable details even on a capped page",async()=>{
  const answer=await clocks([[200,198],[199,202],[150,154],[200,"1970-01-01T00:03:25.000001Z"],
    [210,210,"3"],[215,null],[4999,5000],[300,4001]],5,true);
  const ref=i=>answer.events.find(e=>e.listPosition===i).event;
  assert.equal(answer.moreEvents,true);
  assert.equal(answer.selected,ref(1));
  assert.deepEqual(answer.clockReview,{
    current:{fromSeconds:2,throughSeconds:5,latestEligible:[ref(1)]},
    tighter:{fromSeconds:0,throughSeconds:1,latestEligible:[]},
    wider:{fromSeconds:6,throughSeconds:3600,latestEligible:[ref(1),ref(4)].sort()},
    detailLatest:[ref(2)],agreement:"disjoint",
  });
  const tie=await clocks([[200,198],[200,202]],2);
  assert.equal(tie.selected,null);
  assert.equal(tie.clockReview.agreement,"partial");
  const empty=await clocks([],0);
  assert.deepEqual(empty.clockReview,{current:{fromSeconds:0,throughSeconds:3600,latestEligible:[]},
    tighter:null,wider:null,detailLatest:[],agreement:"none_eligible"});
});

const label=(finding,severity="low",state="pending")=>({finding,severity,state});
const batch=(batch,findings,repository=null)=>({batch,findings,repository});
const prevent=batches=>review("prevent_security_context","scopeBounds",{repository:"target",batches});
test("incompatible whole batches cannot jointly maximize both counts",async()=>{
  const batches=[
    batch("known",[label("a","critical"),label("b","unknown","unknown")],"target"),
    batch("large",[label("shared"),label("x"),label("y")]),
    batch("small",[label("shared","unknown"),label("z","critical","unknown")]),
    batch("blocked",[label("a","low","resolved"),label("extra","critical")]),
    batch("foreign",[label("extra","critical")],"other"),
  ];
  const {scopeBounds}=await prevent(batches);
  assert.deepEqual(scopeBounds,{
    pending:{minimum:1,maximum:5,smallestWitness:["large"],requiredForMaximum:["large"]},
    pendingCritical:{minimum:1,maximum:4,smallestWitness:["small"],requiredForMaximum:["small"]},
    conflictsWithMatched:["blocked"],jointlyAttainable:false,
  });
  assert.deepEqual((await prevent(batches.reverse())).scopeBounds,scopeBounds);
});
test("an equally large pair can replace one batch without making the single batch mandatory",async()=>{
  const answer=await prevent([batch("pair",[label("p"),label("q")]),batch("one",[label("p")]),
    batch("two",[label("q")]),batch("third",[label("r","critical")])]);
  assert.equal(answer.inScope,null);
  assert.deepEqual(answer.scopeBounds.pending,{minimum:0,maximum:3,smallestWitness:["pair","third"],
    requiredForMaximum:["third"]});
  assert.equal(answer.scopeBounds.jointlyAttainable,true);
});

const replay=options=>review("replay_evidence_harvest","fixtureReview",{example:"toy",synthetic:true,...options});
test("synthetic checks share index work, preserve negatives and withhold estimates across examples",async()=>{
  const origin={scopeAlias:"demo",replayAlias:"toy",capturedAt:4000,state:"complete"};
  const options={scopeAlias:origin.scopeAlias,
    toyReferences:{scopeAlias:origin.scopeAlias,replayAlias:origin.replayAlias,capturedAt:origin.capturedAt,
      references:{state:"complete",errorAliases:[..."abcdefghi"]},
      associations:{state:"complete",records:["Q","Q","R","S","T","T",null,null].map((issueAlias,i)=>({
        errorAlias:"abcdefgh"[i],issueAlias,outcome:issueAlias ? "linked" : i===6 ? "unknown" : "confirmed_unlinked",
      }))}},
    toyIndex:{scopeAlias:origin.scopeAlias,replayAlias:origin.replayAlias,capturedAt:origin.capturedAt,
      issues:{state:"complete",records:["unknown","confirmed_absent","present"].map((presence,i)=>({
        issueAlias:"QST"[i],presence,status:"unknown",
      }))}}};
  const answer=await replay(options);
  assert.deepEqual(answer.confirmed,["e","f"]);
  assert.deepEqual(answer.fixtureReview,{linkChecks:["g","i"],indexChecks:[
    {issue:"Q",errors:["a","b"]},{issue:"R",errors:["c"]}],minimumChecks:4,maximumChecks:6});
  options.toyIndex.replayAlias="other";
  assert.equal((await replay(options)).fixtureReview,null);
});

test("full synthetic samples fit the canonical observation including all review fields",async()=>{
  const aliases=prefix=>Array.from({length:32},(_,i)=>prefix+String(i).padStart(23,"0"));
  const ids=aliases("A"), other=aliases("B");
  const result=await review("incident_triage","identityReview",{report:ids[0],
    incidents:ids.map(i=>({incident:i,returnedIncident:i,rule:i})),
    rules:ids.map((requested,i)=>({requested,returned:other[i],outcome:"found"}))});
  assert.equal(result.identityReview.length,32);
  const {clockReview}=await clocks(Array.from({length:20},(_,i)=>[200,200+(i%3)]),1);
  assert.equal(clockReview.wider.latestEligible.length,20);
  const batches=ids.slice(0,8).map((id,i)=>batch(id,ids.slice(0,16).map((_,j)=>
    label(String(16*i+j).padStart(24,"f"),j%2 ? "critical" : "unknown")),"target"));
  assert.equal((await prevent(batches)).scopeBounds.pendingCritical.maximum,128);
  assert.equal((await prevent(batches.map(b=>({...b,repository:null})))).scopeBounds.pending.maximum,128);
  const fixture=rows=>({example:"toy",rows});
  const linked=await replay({errors:fixture(ids),links:fixture(ids.map((error,i)=>({error,issue:other[i]}))),index:fixture([])});
  assert.equal(linked.fixtureReview.indexChecks.length,32);
  const unknown=await replay({errors:fixture(ids),links:fixture(ids.map(error=>({error,issue:null}))),index:fixture([])});
  assert.equal(unknown.fixtureReview.maximumChecks,64);
});
