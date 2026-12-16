import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./aws-records.mjs";
import { tasks } from "./aws-records.examples.mjs";

const work = "aws-lambda/event_source_triage";
const allocation = "aws-lambda/function_health_snapshot";
const urls = "aws-lambda/function_url_exposure";
const volume = "aws-rds/db_event_log";
const cases = "aws-security-ext/detective_finding_groups";
const macie = "aws-security-ext/macie_finding_summary";
const guard = "aws-security/guardduty_finding_details";
const tickets = "aws-security/vulnerability_triage";

async function run(id,configure,respond) {
  const entry = collectors[id], fixture = tasks[id];
  const options = structuredClone(fixture.options);
  configure?.(options);
  let reads = 0;
  const io = {now:fixture.now};
  if (entry.kind !== "local") Object.assign(io,{
    region:"us-east-1",accountId:"123456789012",
    async aws(service,operation,input) {
      reads++;
      const data = await fixture.mock({service,operation,input});
      if (respond) respond(data,input);
      return data;
    },
  });
  const result = await entry.collect(entry.config.parse(options),io);
  assert.equal(reads === 0,entry.kind === "local");
  assert.deepEqual(entry.answer.parse(result),result);
  return result;
}
for (const [id,entry] of Object.entries(collectors)) {
  test(id+" synthetic operator task and typed schemas",async () => {
    z.toJSONSchema(entry.config,{io:"input"});
    z.toJSONSchema(entry.answer,{io:"output"});
    const answer = await run(id);
    for (const [path,value] of Object.entries(tasks[id].expected)) {
      assert.deepEqual(path.split(".").reduce((r,k) => r[k],answer),value,path);
    }
  });
  if (entry.kind !== "local") {
    test(id+" propagates provider failures",async () => {
      await assert.rejects(run(id,null,() => { throw Error("rate_limited"); }),/rate_limited/);
    });
  }
}

test("imported evidence cannot redirect AWS reads to a different host selection",async () => {
  for (const [id,change] of [
    [allocation,o => { o.deployment.version = "6"; }],
    [urls,o => { o.policies.functions[0].name = "other"; }],
    [volume,o => { o.records.name = "other"; }],
    [guard,o => { o.previous.detectorId = "other"; }],
  ]) {
    let read = false;
    await assert.rejects(run(id,change,() => { read = true; }),/Inconsistent/);
    assert.equal(read,false);
  }
});

test("balances require comparable units, partitions, boundaries and complete intervals",async () => {
  for (const [change,reason] of [[{unit:"events"},"unit"],[{partition:"second"},"partition"],
    [{start:1699996401},"gap"],[{start:1699996399},"overlap"],[{complete:false},"incomplete"]]) {
    const {rows:[r]} = await run(work,o => Object.assign(o.sources[0].after,change));
    assert.deepEqual(r.gaps,[reason]);
    assert.equal(r.boundaryDifference,null);
    if (reason === "incomplete") assert.equal(r.afterResidual,null);
  }
  const result = await run(work,o => { o.sources[0].after.completed++; });
  assert.equal(result.rows[0].afterResidual,-1);
});

test("allocation requested amount and time must match the version sample",async () => {
  const short = (r,input) => {
    assert.deepEqual(input,{FunctionName:"sample-worker",Qualifier:"5"});
    r.Status = "IN_PROGRESS";
    r.AllocatedProvisionedConcurrentExecutions = 15;
  };
  const r = await run(allocation,null,short);
  assert.equal(r.deficit,5);
  assert.equal(r.state,"persistent_deficit");
  assert.equal((await run(allocation,o => { o.graceSeconds = 361; },short)).state,"within_grace");
  assert.equal((await run(allocation,null,r => { r.Status = "FAILED"; })).state,"failed");
  await assert.rejects(run(allocation,o => { o.deployment.requested++; }));
  await assert.rejects(run(allocation,o => { o.deployment.sampledAt++; o.deployment.completedAt = 1700000000; }));
  await assert.rejects(run(allocation,o => { o.deployment.region = "us-west-2"; }));
  await assert.rejects(run(allocation,null,r => { delete r.AllocatedProvisionedConcurrentExecutions; }));
});

test("provider fixtures retain required fields even when the answer redacts them",async () => {
  await run(urls,null,r => {
    assert.match(r.FunctionUrl,/^https:\/\/[a-z0-9]+\.lambda-url\.us-east-1\.on\.aws\/$/);
    assert.ok(Date.parse(r.CreationTime) <= Date.parse(r.LastModifiedTime));
  });
  await run(guard,null,(r,input) => {
    for (const f of r.Findings) {
      assert.equal(f.Arn,`arn:aws:guardduty:${f.Region}:${f.AccountId}:detector/${input.DetectorId}/finding/${f.Id}`);
      assert.ok(Date.parse(f.CreatedAt) <= Date.parse(f.UpdatedAt));
      assert.equal(f.SchemaVersion,"2.0");
      assert.equal(f.Resource.ResourceType,"AccessKey");
      assert.equal(f.Type,"Recon:IAMUser/UserPermissions");
    }
  });
});

test("declarations retain supporting aliases without URLs or raw statements",async () => {
  const answer = await run(urls,o => {
    o.policies.functions[0].statements.push({id:"second",effect:"Allow",action:"function",applicability:"broad"});
    o.policies.functions[1].complete = false;
  },r => { r.FunctionUrl = "private-text"; });
  assert.equal(answer.rows[0].state,"pair");
  assert.deepEqual(answer.rows[0].functionAllows,["second"]);
  assert.equal(answer.rows[1].state,"incomplete");
  assert.doesNotMatch(JSON.stringify(answer),/private-text|sample-a/);
  const deny = await run(urls,o => { o.policies.functions[0].statements[0].effect = "Deny"; });
  assert.deepEqual(deny.rows[0].denies,["onlyUrl"]);
  assert.equal(deny.rows[0].state,"deny_present");
  await assert.rejects(run(urls,null,r => { r.FunctionArn += ":another"; }));
});

test("RDS provider counts and keyed export coverage stay separate",async () => {
  const raw = await run(volume,o => { delete o.records; },(r,input) => {
    assert.equal(input.SourceIdentifier,"orders-db");
    r.Events[0].Message = "private-text";
    if (!r.Marker) r.Events.push({...r.Events[0],Date:input.EndTime});
  });
  assert.equal(raw.apiRows,24);
  assert.equal(raw.basis,"provider_rows");
  assert.equal(raw.duplicates,null);
  assert.doesNotMatch(JSON.stringify(raw),/private-text/);
  const incomplete = await run(volume,o => { o.records.complete = false; });
  assert.equal(incomplete.delta,null);
  assert.equal(incomplete.categories[0].delta,null);
  const mismatch = await run(volume,o => { o.records.events.shift(); });
  assert.equal(mismatch.basis,"export_disagrees");
  assert.equal(mismatch.delta,null);
  await assert.rejects(run(volume,o => { o.records.events[0].id = "e1"; }));
  await assert.rejects(run(volume,null,r => { r.Marker = "next"; }));
  await assert.rejects(run(volume,null,r => { r.Events[0].SourceArn += "-other"; }));
});

test("reference type matters and mapping drift blocks comparison",async () => {
  const changed = await run(cases,o => { o.before.cases[1].complete = true; });
  assert.equal(changed.shared[0].state,"new_overlap");
  const repeat = await run(cases,o => { o.before.cases[1].refs[0].type = "finding"; });
  assert.equal(repeat.shared[0].state,"repeated");
  const none = await run(cases,o => { o.after.cases[1].refs = []; });
  assert.deepEqual(none.shared,[]);
  await assert.rejects(run(cases,o => { o.before.map = "mapB"; }));
});

test("Macie missing rows, missing severity and incomplete inventory preserve bounds",async () => {
  const incomplete = await run(macie,o => { o.complete = false; o.buckets[0].threshold = 2; });
  assert.equal(incomplete.buckets[0].state,"reached");
  assert.equal(incomplete.buckets[1].needsList,true);
  assert.equal(incomplete.buckets[1].maximum,null);
  const missing = await run(macie,null,r => { r.findings.pop(); });
  assert.deepEqual(missing.notReturned,["C"]);
  assert.deepEqual(missing.buckets[0].review,[{id:"C",missing:["record"]}]);
  const severity = await run(macie,null,r => { delete r.findings[2].severity; });
  assert.deepEqual(severity.buckets[0].review[0].missing,["bucket","severity"]);
  const low = await run(macie,null,r => { r.findings[2].severity.description = "Low"; });
  assert.equal(low.buckets[0].state,"below");
  await assert.rejects(run(macie,null,r => { r.findings[0].region = "us-west-2"; }));
  await assert.rejects(run(macie,null,r => { r.findings.push(r.findings[0]); }));
});

test("GuardDuty unknown prior severity differs from a new entry or missing current detail",async () => {
  const partial = await run(guard,o => { o.previous.findings[0].severity = null; },r => { r.Findings.pop(); });
  assert.deepEqual(partial.rows.map(r => r.state),["unknown_history","missing_current"]);
  const added = await run(guard,o => { o.previous.findings.shift(); },r => { r.Findings.reverse(); });
  assert.equal(added.rows[0].state,"new_above");
  const uncertain = await run(guard,o => { o.previous.findings.shift(); o.previous.complete = false; });
  assert.equal(uncertain.rows[0].state,"unknown_history");
  await assert.rejects(run(guard,null,r => { r.Findings[0].Id = "extra"; }));
  await assert.rejects(run(guard,null,r => { delete r.Findings[0].Arn; }));
  await assert.rejects(run(guard,null,r => { r.Findings[0].Arn = r.Findings[1].Arn; }));
  await assert.rejects(run(guard,null,r => { r.Findings[0].Arn = r.Findings[0].Arn.replace("detector/","detector/other"); }));
  await assert.rejects(run(guard,null,r => { r.Findings[0].AccountId = "123456789013"; }));
});

test("ticket selection resolves known exclusions and distinguishes an incomplete roster",async () => {
  const result = await run(tickets,o => {
    o.alerts.rows[0].severity = null;
    o.alerts.rows.push({...o.alerts.rows[0],id:"C",status:"CLOSED"});
    o.roster.complete = false;
  });
  assert.deepEqual(result.rows.map(r => r.state),["missing_data","roster_unknown","excluded"]);
  assert.deepEqual(result.rows[0].missing,["severity"]);
  assert.deepEqual(result.rows[2].mismatch,["status"]);
  const due = await run(tickets,o => { o.roster.rows[0].dueAt = 1700000000; });
  assert.equal(due.rows[0].state,"scheduled");
  await assert.rejects(run(tickets,o => { o.roster.rows.push(o.roster.rows[0]); }));
  await assert.rejects(run(tickets,o => { o.roster.scope = "other"; }));
});

test("terminal identity is independent of internally balanced counts and boundary agreement",async()=>{
  const review = async (job,changes={}) => (await run(work,o=>{
    o.sources = [{id:"queue",unit:"jobs",partition:"first",
      before:{opening:2,closing:1,start:10,end:20,complete:true,events:[{job:"A",kind:"completed",at:15}]},
      after:{opening:1,closing:0,start:20,end:30,complete:true,events:[{job,kind:"completed",at:25}],...changes},
    }];
  })).rows[0];
  const duplicate = await review("A");
  assert.equal(duplicate.beforeResidual,0);
  assert.equal(duplicate.afterResidual,0);
  assert.equal(duplicate.boundaryDifference,0);
  assert.equal(duplicate.identityCheck,"checked");
  assert.equal(duplicate.duplicateTerminalCount,1);
  assert.deepEqual(duplicate.duplicateTerminalExamples,["A"]);
  assert.equal((await review("B")).duplicateTerminalCount,0);
  const partial = await review("A",{complete:false,events:[{job:"A",kind:"otherTerminal",at:20}]});
  assert.equal(partial.identityCheck,"partial");
  assert.equal(partial.duplicateTerminalCount,1);
  for (const start of [19,21]) {
    const skipped = await review("A",{start});
    assert.equal(skipped.identityCheck,"non_contiguous");
    assert.equal(skipped.duplicateTerminalCount,null);
  }
  const [totals] = (await run(work)).rows;
  assert.equal(totals.identityCheck,"totals_only");
  assert.equal(totals.duplicateTerminalCount,null);
});

test("URL review distinguishes historical declarations from current configuration",async()=>{
  const now = tasks[urls].now;
  const review = async (age,modified,limit=300) => (await run(urls,o=>{
    o.maxPolicyAgeSeconds = limit;
    o.policies.at = now-age;
    o.policies.functions[0].statements.push({id:"fn",action:"function",effect:"Allow",applicability:"broad"});
  },r=>{r.LastModifiedTime=modified;})).rows[0];
  const old = new Date((now-7200)*1000).toISOString();
  const stale = await review(3600,old);
  assert.equal(stale.state,"inconclusive");
  assert.equal(stale.policyState,"pair");
  assert.deepEqual(stale.freshnessGaps,["stale_policy"]);
  assert.deepEqual(stale.functionAllows,["fn"]);
  assert.equal((await review(60,old)).state,"pair");
  assert.equal((await review(300,old)).state,"pair");
  assert.equal((await review(60,old,59)).state,"inconclusive");
  const changed = await review(60,new Date((now-60)*1000+1).toISOString());
  assert.equal(changed.state,"inconclusive");
  assert.deepEqual(changed.freshnessGaps,["configuration_changed"]);
  assert.equal((await review(60)).configurationModifiedAtMs,null);
  await assert.rejects(review(60,"malformed"));
  await assert.rejects(review(60,old,-1));
});

test("GuardDuty retains both severities when a changed value predates the review",async()=>{
  const at = tasks[guard].options.previous.at;
  const review = async (offset,severity) => (await run(guard,null,r=>{
    r.Findings[0].Severity = severity;
    r.Findings[0].UpdatedAt = new Date((at+offset)*1000).toISOString();
  })).rows[0];
  const conflict = await review(-60,8);
  assert.equal(conflict.state,"temporal_conflict");
  assert.equal(conflict.before,6);
  assert.equal(conflict.after,8);
  assert.equal(conflict.updatedAtMs,(at-60)*1000);
  assert.equal(conflict.updatedSinceReview,false);
  assert.equal((await review(60,8)).state,"crossed_up");
  assert.equal((await review(-60,6)).state,"still_below");
  assert.equal((await review(-60,5)).state,"temporal_conflict");
});

test("RDS locates mismatched occurrence multiplicity in both directions",async()=>{
  const extra=(r,input)=>{ if (!input.Marker) r.Events.push(r.Events[0]); };
  const result=await run(volume,null,extra);
  const {atMs,category}=tasks[volume].options.records.events[0];
  assert.deepEqual(result.differences,[{atMs,category,apiCount:2,exportCount:1}]);
  assert.equal(result.delta,null);
  assert.equal(result.basis,"export_disagrees");
  assert.ok(result.categories.every(c=>c.delta===null));
  const partial=await run(volume,o=>{o.records.complete=false;},(r,input)=>{ if (!input.Marker) r.Events.shift(); });
  assert.deepEqual(partial.differences,[{atMs,category,apiCount:0,exportCount:1}]);
  assert.equal(partial.delta,null);
  assert.equal((await run(volume)).differenceCount,0);
});

test("Detective separates confirmed losses from partial reference omissions",async()=>{
  const compare=complete=>run(cases,o=>{
    o.before.cases[1].refs[0].type="finding";
    Object.assign(o.after.cases[1],{complete,refs:[]});
  });
  assert.deepEqual((await compare(true)).lost,
    [{left:"A",right:"B",references:[{id:"X",type:"finding"}],state:"confirmed_loss"}]);
  assert.equal((await compare(false)).lost[0].state,"uncertain_absence");
  assert.deepEqual((await run(cases,o=>{o.after.cases.pop();})).lost,[]);
  const full=await run(cases,o=>{
    for (const [i,review] of [o.before,o.after].entries()) {
      review.cases=Array.from({length:5},(_,j)=>({id:"A".repeat(23)+j,complete:false,
        refs:Array.from({length:6},(_,k)=>({id:"X".repeat(22)+i+k,type:"finding"}))}));
    }
  });
  assert.equal(full.shared.length,60);
  assert.equal(full.lost.flatMap(pair=>pair.references).length,60);
  assert.ok(Buffer.byteLength(JSON.stringify(full))<19000);
});

test("Macie allocates one unattributed alert only once across bucket thresholds",async()=>{
  const review=(complete,restrict=false)=>run(macie,o=>{
    o.complete=complete;
    for (const b of o.buckets) b.threshold=2;
  },r=>{
    r.findings[1].resourcesAffected.s3Bucket.name="sample-b";
    if (restrict) {
      r.findings[2].resourcesAffected={s3Bucket:{name:"sample-b"}};
      delete r.findings[2].severity;
    }
  });
  const result=await review(true);
  assert.deepEqual(result.buckets.map(b=>b.state),["indeterminate","indeterminate"]);
  assert.equal(result.simultaneousMaximum,1);
  assert.deepEqual(result.candidates,[{id:"C",bucket:null}]);
  assert.equal((await review(false)).simultaneousMaximum,null);
  const restricted=await review(true,true);
  assert.deepEqual(restricted.candidates,[{id:"C",bucket:"B"}]);
  assert.equal(restricted.simultaneousMaximum,1);
});

test("Inspector requires roster coverage since alert opening for absent assignments",async()=>{
  const review=(offset,complete=true)=>run(tickets,o=>{
    o.alerts.rows[1].openedAt=o.alerts.at;
    o.roster.at=o.alerts.at+offset;
    o.roster.complete=complete;
  });
  assert.equal((await review(-86400)).rows[1].state,"roster_unknown");
  assert.equal((await review(1)).rows[1].state,"unassigned");
  assert.equal((await review(0,false)).rows[1].state,"roster_unknown");
  assert.equal((await run(tickets,o=>{o.roster.at--;})).rows[1].state,"roster_unknown");
  await assert.rejects(run(tickets,o=>{o.alerts.rows[1].openedAt=o.alerts.at+1;}));
});

test("Lambda validates admissions across contiguous job windows even when balances close",async()=>{
  const review = async (first,last,complete=true,start=20) => (await run(work,o=>{
    const before = {opening:0,closing:1,start:10,end:20,complete,
      events:[{job:"A",kind:first,at:19}]};
    const after = {opening:1,closing:2,start,end:30,complete:true,
      events:[{job:"A",kind:last,at:start}]};
    o.sources = [{id:"Q",partition:"first",unit:"jobs",before,after}];
  })).rows[0];
  for (const first of ["admitted","completed","otherTerminal"]) {
    for (const complete of [true,false]) {
      await assert.rejects(review(first,"admitted",complete),/Inconsistent/);
    }
  }
  assert.equal((await review("admitted","completed")).duplicateTerminalCount,0);
  assert.deepEqual((await review("completed","otherTerminal")).duplicateTerminalExamples,["A"]);
  for (const start of [19,21]) {
    assert.equal((await review("admitted","admitted",true,start)).identityCheck,"non_contiguous");
  }
});

test("GuardDuty marks tied updates separately from earlier and later changes",async()=>{
  const at = tasks[guard].options.previous.at*1000;
  const review = (delta,severity) => run(guard,null,r=>{
    r.Findings[0].UpdatedAt = new Date(at+delta).toISOString();
    r.Findings[0].Severity = severity;
    r.Findings[1].UpdatedAt = new Date(at-1000).toISOString();
    r.Findings[1].Severity = 6;
  });
  const [tied,prior] = (await review(0,7)).rows;
  assert.deepEqual([tied.before,tied.after,tied.updatedAtMs,tied.updatedSinceReview,tied.state],
    [6,7,at,null,"temporal_tie"]);
  assert.deepEqual([prior.updatedSinceReview,prior.state],[false,"temporal_conflict"]);
  assert.equal((await review(0,5)).rows[0].state,"temporal_tie");
  assert.equal((await review(0,6)).rows[0].state,"still_below");
  assert.equal((await review(-1,7)).rows[0].state,"temporal_conflict");
  const later = (await review(1,7)).rows[0];
  assert.deepEqual([later.updatedSinceReview,later.state],[true,"crossed_up"]);
});

test("Inspector checks assignment and deadline against opening independently",async()=>{
  const openedAt = tasks[tickets].options.alerts.at-60;
  const review = async (at,dueAt) => (await run(tickets,o=>{
    o.alerts.rows[0].openedAt = openedAt;
    const {rows,...roster} = o.roster;
    const entry = {...rows[0],dueAt};
    if (at === undefined) o.roster.rows = [entry];
    else o.roster = {...roster,changes:[{...entry,at},{...entry,at:at-1,owner:"former"}]};
  })).rows[0];
  const stale = await review(openedAt-400,openedAt-380);
  assert.deepEqual([stale.assignmentAt,stale.assignmentBeforeOpening,stale.dueBeforeOpening],
    [openedAt-400,true,openedAt-380]);
  assert.deepEqual([stale.state,stale.owner,stale.dueAt],["roster_unknown",null,null]);
  assert.equal((await review(openedAt-1,openedAt+10)).state,"roster_unknown");
  for (const at of [undefined,openedAt+1]) {
    const invalid = await review(at,openedAt-1);
    assert.deepEqual([invalid.state,invalid.owner,invalid.dueAt,invalid.dueBeforeOpening],
      ["roster_unknown","teamA",null,openedAt-1]);
  }
  const valid = await review(openedAt,openedAt);
  assert.deepEqual([valid.state,valid.owner,valid.assignmentAt,valid.dueAt],
    ["overdue","teamA",openedAt,openedAt]);
});

test("Lambda finds the earliest common whole-second export and retains clock and coverage gaps",async()=>{
  const at = tasks[urls].options.policies.at;
  const compare = offset => run(urls,o=>{
    o.maxPolicyAgeSeconds = 60;
    o.policies.functions[1].complete = false;
    o.policies.functions.reverse();
  },(r,{FunctionName})=>{
    if (FunctionName === "sample-b") delete r.LastModifiedTime;
    else r.LastModifiedTime = new Date(at*1000+offset).toISOString();
  });
  assert.deepEqual((await compare(1)).captureWindow,{
    earliestKnownAt:at+1,limitingConfigurations:["A"],ageRemainingSeconds:0,refresh:["A"],
    incomplete:["B"],unknownTime:["B"],afterObservation:[],tiedAtCapture:[],
  });
  const tie = (await compare(0)).captureWindow;
  assert.deepEqual(tie.tiedAtCapture,["A"]);
  assert.deepEqual(tie.refresh,[]);
  const future = (await compare(60001)).captureWindow;
  assert.equal(future.earliestKnownAt,null);
  assert.deepEqual(future.afterObservation,["A"]);
});

test("repeated RDS deliveries can reverse the trend and complete frequency agreement still needs coverage",async()=>{
  const repeated = complete => run(volume,o=>{
    o.records.complete = complete;
    o.records.events.push(...Array(6).fill(o.records.events[0]));
  });
  assert.deepEqual((await repeated(true)).movement,{
    deliveries:{repeatsBefore:6,repeatsAfter:1,directionChanged:true,excessApiRows:0,excessExportKeys:0},
    attribution:{gains:6,losses:2,offset:2,minimumCategories:1,firstContributors:["maintenance"],
      requiredCount:1,firstRequired:["maintenance"]},
  });
  const partial = (await repeated(false)).movement;
  assert.equal(partial.attribution,null);
  assert.equal(partial.deliveries.directionChanged,null);
});

test("RDS finds the minimum contributors for a decrease and separates interchangeable ties",async()=>{
  const compare = n => run(volume,o=>{ delete o.records; },(r,input)=>{
    const categories = input.Marker ? Array(n).fill("up") : ["a","b","c","c","a","b","a","a"];
    r.Events = categories.map(category => ({...r.Events[0],EventCategories:[category]}));
  });
  const down = await compare(2);
  assert.equal(down.movement.deliveries,null);
  assert.deepEqual(down.movement.attribution,{gains:2,losses:8,offset:2,minimumCategories:2,
    firstContributors:["a","b"],requiredCount:1,firstRequired:["a"]});
  assert.deepEqual((await compare(8)).movement.attribution,{gains:8,losses:8,offset:8,
    minimumCategories:0,firstContributors:[],requiredCount:0,firstRequired:[]});
});

test("Detective covers each observed pair once, then allows unseen edges only for partial lists",async()=>{
  const compare = reverse => run(cases,o=>{
    const x = {id:"x",type:"finding"}, y = {id:"y",type:"group"};
    o.after.cases = [
      {id:"A",complete:true,refs:[x,y]},
      {id:"B",complete:true,refs:[x]},
      {id:"C",complete:true,refs:[y]},
      {id:"D",complete:false,refs:[]},
      {id:"E",complete:true,refs:[]},
    ];
    if (reverse) o.after.cases.reverse();
  });
  const result = (await compare(false)).pairReview;
  assert.deepEqual(result.observed,{pairs:2,minimumFiles:1,choices:1,example:["A"],required:["A"]});
  assert.deepEqual(result.includingPossible,{pairs:5,minimumFiles:2,choices:1,example:["A","D"],required:["A","D"]});
  assert.deepEqual((await compare(true)).pairReview,result);
  const uncertain = await run(cases,o=>{
    o.after.complete = false;
    o.after.cases.forEach(c=>Object.assign(c,{complete:false,refs:[]}));
  });
  assert.equal(uncertain.pairReview.observed.minimumFiles,0);
  assert.deepEqual(uncertain.pairReview.includingPossible,
    {pairs:1,minimumFiles:1,choices:2,example:["A"],required:[]});
});

test("GuardDuty flat review size can require turnover, but one unresolved ID cannot replace itself",async()=>{
  const flat = await run(guard,null,r=>{
    r.Findings[1].Severity = 6;
    r.Findings[1].UpdatedAt = new Date(tasks[guard].options.previous.at*1000).toISOString();
  });
  const one = {minimum:1,maximum:1}, zero = {minimum:0,maximum:0};
  assert.deepEqual(flat.reviewWorkload,{entering:one,leaving:one,net:zero,replacementsIfFlat:one,
    uncertainMembership:[],unorderedMoves:["B"]});
  const uncertain = await run(guard,o=>{
    o.selected.pop();
    o.previous.findings = [];
    o.previous.complete = false;
  },r=>{r.Findings = [];});
  assert.deepEqual(uncertain.reviewWorkload,{entering:{minimum:0,maximum:1},leaving:{minimum:0,maximum:1},
    net:{minimum:-1,maximum:1},replacementsIfFlat:zero,uncertainMembership:["A"],unorderedMoves:[]});
  const inclusive = await run(guard,o=>{
    o.cutoff = 0;
    o.previous.findings[0].severity = null;
    o.previous.findings.pop();
  });
  assert.deepEqual(inclusive.reviewWorkload.net,one);
  assert.equal(inclusive.reviewWorkload.replacementsIfFlat,null);
});

test("Inspector orders changes since opening, distinguishes ownership gaps and compares only adjacent valid deadlines",async()=>{
  const at = tasks[tickets].options.roster.at-100;
  const compare = reverse => run(tickets,o=>{
    o.alerts.rows[0].openedAt = at;
    o.alerts.rows[1].status = "CLOSED";
    delete o.roster.rows;
    o.roster.complete = false;
    o.roster.changes = [
      [-2,"X",1],[0,"A",10],[10,"B",15],[16,"B",30],[20,null,null],
      [35,"A",40],[50,"A",200],
    ].map(([t,owner,due]) => ({at:at+t,id:"A",owner,dueAt:due === null ? null : at+due}));
    if (reverse) o.roster.changes.reverse();
  });
  const result = await compare(false);
  assert.equal(result.rows[0].state,"scheduled");
  assert.deepEqual(result.assignmentHistory,[{id:"A",snapshots:6,preOpening:1,ownerChanges:1,
    reassignmentsAfterGap:1,extensions:3,extensionsPastDue:2,
    lastPastDueExtension:{previousDueAt:at+40,changedAt:at+50,revisedDueAt:at+200}}]);
  assert.deepEqual((await compare(true)).assignmentHistory,result.assignmentHistory);
  assert.equal((await run(tickets)).assignmentHistory,null);
});

test("large AWS record reports fit the observation envelope and legacy answers remain valid",async()=>{
  const alias = i => "A"+String(i).padStart(23,"0");
  const entries = (n,make) => Array.from({length:n},(_,i) => make(i));
  const check = (id,answer,field) => {
    const {name:tool,kind} = collectors[id];
    const envelope = {protocol:"hugr/observation/1",tool,
      findings:{kind,answer,query:{},sourceSha256:"a".repeat(64)}};
    const bytes = Buffer.byteLength(JSON.stringify(envelope));
    assert.ok(bytes <= 20000,tool+" "+bytes);
    assert.ok(Object.hasOwn(answer,field));
    const legacy = {...answer};
    delete legacy[field];
    assert.deepEqual(collectors[id].answer.parse(legacy),legacy);
  };
  check(urls,await run(urls,o=>{
    o.functions = entries(8,alias);
    o.policies.functions = o.functions.map(id=>({id,name:id,complete:false,
      statements:entries(16,i=>({id:alias(i),action:"both",effect:"Allow",applicability:"broad"}))}));
  }),"captureWindow");
  const db = await run(volume,o=>{
    o.records.events = entries(500,i=>({id:alias(i),atMs:o.records.start*1000+i,
      category:"x".repeat(46)+String(i%50).padStart(2,"0")}));
  });
  assert.equal(db.differences.length,80);
  assert.equal(db.differenceCount,524);
  assert.deepEqual(db.movement.deliveries,{repeatsBefore:0,repeatsAfter:0,directionChanged:null,
    excessApiRows:24,excessExportKeys:500});
  check(volume,db,"movement");
  check(cases,await run(cases,o=>{
    for (const [i,review] of [o.before,o.after].entries()) {
      review.cases = entries(5,j=>({id:alias(j),complete:false,
        refs:entries(6,k=>({id:alias(k+i*6),type:"finding"}))}));
    }
  }),"pairReview");
  const uncertain = await run(guard,o=>{
    o.selected = entries(24,i=>({id:alias(i),findingId:alias(i)}));
    o.previous.complete = false;
    o.previous.findings = [];
  },r=>{ r.Findings = []; });
  assert.deepEqual(uncertain.reviewWorkload.replacementsIfFlat,{minimum:0,maximum:12});
  check(guard,uncertain,"reviewWorkload");
  check(tickets,await run(tickets,o=>{
    const {at} = o.roster;
    o.alerts.rows = entries(24,i=>({...o.alerts.rows[0],id:alias(i),openedAt:at-1000}));
    delete o.roster.rows;
    o.roster.changes = entries(500,i=>({at:at-500+i,id:alias(i%48),owner:alias(i),dueAt:at-499+i}));
  }),"assignmentHistory");
});

test("disjoint work windows in reverse order never imply overlap or a handoff",async()=>{
  for (const [end,reason] of [[500,"reversed"],[900,"reversed"],[901,"overlap"]]) {
    const {rows:[row]} = await run(work,o=>{
      Object.assign(o.sources[0].before,{start:900,end:1000});
      Object.assign(o.sources[0].after,{start:400,end});
    });
    assert.deepEqual(row.gaps,[reason]);
    assert.equal(row.boundaryDifference,null);
    assert.equal(row.combinedResidual,null);
  }
});

test("URL capture uses sub-millisecond ordering at export and observation",async()=>{
  const {now,options:{policies:{at}}} = tasks[urls];
  const review = (second,fraction) => run(urls,o=>{
    o.functions.length=o.policies.functions.length=1;
  },r=>{
    r.LastModifiedTime=new Date(second*1000).toISOString().replace(".000Z","."+fraction+"+0000");
  });
  const {rows:[row],captureWindow} = await review(at,"000001");
  assert.equal(row.state,"inconclusive");
  assert.deepEqual(row.freshnessGaps,["configuration_changed"]);
  assert.equal(row.configurationModifiedAtMs,at*1000);
  assert.equal(row.subMillisecond,true);
  assert.deepEqual(captureWindow.refresh,["A"]);
  assert.deepEqual(captureWindow.tiedAtCapture,[]);
  assert.equal(captureWindow.earliestKnownAt,at+1);
  assert.deepEqual((await review(at,"000000")).captureWindow.tiedAtCapture,["A"]);
  assert.deepEqual((await review(at-1,"999999")).captureWindow.tiedAtCapture,[]);
  const future = await review(now,"000000001");
  assert.deepEqual(future.captureWindow.afterObservation,["A"]);
  assert.equal(future.captureWindow.earliestKnownAt,null);
});

test("GuardDuty distinguishes sub-millisecond updates on either side of the review",async()=>{
  const {now,options:{previous:{at}}} = tasks[guard];
  const review = (second,fraction) => run(guard,null,r=>{
    r.Findings[0].UpdatedAt=new Date(second*1000).toISOString().replace(".000Z","."+fraction+"Z");
  });
  const {rows:[row],reviewWorkload} = await review(at,"000001");
  assert.equal(row.state,"crossed_up");
  assert.equal(row.updatedSinceReview,true);
  assert.equal(row.updatedAtMs,at*1000);
  assert.equal(row.subMillisecond,true);
  assert.deepEqual(reviewWorkload.unorderedMoves,[]);
  assert.equal((await review(at,"000000")).rows[0].state,"temporal_tie");
  assert.equal((await review(at-1,"999999")).rows[0].state,"temporal_conflict");
  await assert.rejects(review(now,"000001"),/Inconsistent/);
});
