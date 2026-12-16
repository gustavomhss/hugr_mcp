import test from "node:test";
import assert from "node:assert/strict";
import {collectors} from "./sentry.mjs";
import {examples} from "./sentry.examples.mjs";

const deploy = "sentry/deploy_regression_report", alerts = "sentry/alert_noise_audit";
const latency = "sentry/latency_spike_investigation", issues = "sentry/release_regression_analysis";
async function run(id, edit=()=>{}, overrides={}, queryScope=examples[id].query) {
  const e = examples[id], c = collectors[id];
  const config = c.config.parse({...e.options,...overrides});
  assert.deepEqual(c.scope(config,e.now),queryScope);
  const data = await c.collect(config,{now:e.now,async get(path,query) {
    assert.ok(path.startsWith("/api/0/organizations/acme/"));
    if (id!==issues) {
      assert.equal(path,"/api/0/organizations/acme/events/");
      assert.equal(query.project,"123");
      assert.equal(query.dataset,id===latency?"spans":"logs");
      assert.equal(query.environment,"prod");
      assert.ok(query.field.length<=20);
    }
    const response = await e.mock({path,query});
    edit(response,query,path);
    return response;
  }});
  assert.doesNotMatch(JSON.stringify(data),/private|GET \/cart|acme/);
  const d = await import("@hugr/sentry/decision/"+id.split("/")[1]);
  return d.answer.parse(d.analyze(d.input.parse(queryScope),d.source.parse(data)));
}

test("compares explicit request outcomes in the rollout interval",async()=>{
  assert.equal((await run(deploy)).windows[0].assignedRate,"higher");
  assert.equal((await run(deploy,undefined,{coverage:"partial"})).windows[0].assignedRate,"inconclusive");
  await assert.rejects(run(deploy,r=>r.body.data.push(r.body.data[0])));
  await assert.rejects(run(deploy,r=>r.body.data[0].project="elsewhere"));
  await assert.rejects(run(deploy,r=>delete r.body.data[0]["tag[had_error, string]"]));
});
test("links sender receipts, preserving retries and uncertainty",async()=>{
  const answer = await run(alerts,r=>r.body.data.push(r.body.data[0]));
  assert.deepEqual(answer.rules,[{rule:"high",linkedSends:2,candidateRepeats:1}]);
  assert.equal(answer.duplicateSends,1);
  assert.equal((await run(alerts,undefined,{coverage:"partial"})).state,"partial");
  await assert.rejects(run(alerts,r=>r.body.data[0].timestamp=new Date(examples[alerts].options.end*1000).toISOString()));
  await assert.rejects(run(alerts,r=>r.body.data[0]["tag[channel_id, string]"]="unknown"));
});
test("native span observations respect inclusive bounds and one sample per transaction",async()=>{
  const a = await run(latency);
  assert.equal(a.baselineP95Ms,100);
  assert.equal(a.reweightedP95Ms,500);
  assert.deepEqual(a.worsenedRoutes,["cart"]);
  assert.equal((await run(latency,r=>r.body.data=[])).state,"no_data");
  await assert.rejects(run(latency,r=>r.body.data[0]["span.duration"]=501));
  await assert.rejects(run(latency,r=>r.body.meta={units:{"span.duration":"second"}}));
  await assert.rejects(run(latency,r=>r.body.data.push(r.body.data[0])));
  await assert.rejects(run(latency,r=>r.body.data[0].environment="staging"));
});
test("issue scope and pre-release history remain independent",async()=>{
  assert.deepEqual((await run(issues)).recurring,["bug"]);
  assert.equal((await run(issues,undefined,{transitions:{coverage:"unavailable",rows:[]}})).state,"partial");
  await assert.rejects(run(issues,r=>{if (r.body.project) r.body.project.id="124"}));
  await assert.rejects(run(issues,r=>{if (Array.isArray(r.body)) r.body[0].groupID="78"}));
  await assert.rejects(run(issues,r=>{if (Array.isArray(r.body)) r.body[0].tags=[]}));
});
test("reuses only opaque cursor and rejects pagination gaps or cycles",async()=>{
  const more = r=>r.headers.set("link",'<https://elsewhere.invalid/>; rel="next"; results="true"; cursor="0:1:0"');
  const a = await run(alerts,(r,q)=>{
    if (!q.cursor) {more(r);r.body.data.pop();}
    else {assert.equal(q.cursor,"0:1:0");r.body.data.shift();}
  });
  assert.equal(a.rules[0].candidateRepeats,1);
  await assert.rejects(run(alerts,more));
  await assert.rejects(run(alerts,r=>r.headers.delete("link")));
  await assert.rejects(run(alerts,r=>r.headers.set("link",'<x>; rel="next"; results="true"')));
  await assert.rejects(run(alerts,r=>r.body.data=Array(49).fill(r.body.data[0])));
});
test("host selectors fail closed before provider calls",async()=>{
  for(const overrides of [{organization:"../escape"},{projectId:"-1"},{marker:"x OR y"},{end:1700000010}]) {
    let calls=0;
    await assert.rejects(run(deploy,()=>calls++,overrides));
    assert.equal(calls,0);
  }
});

test("Explore table reads reject missing metadata and explicitly incomplete scans or ingestion",async()=>{
  for (const id of [deploy,alerts,latency]) {
    await assert.rejects(run(id,r=>delete r.body.meta));
    await assert.rejects(run(id,r=>r.body.meta.dataScanned="partial"));
    await assert.rejects(run(id,r=>r.body.meta.ingestion={status:"stalled"}));
    await assert.rejects(run(id,r=>r.body.meta.ingestion={status:"healthy",completeThrough:1}));
    await run(id,(r,q)=>r.body.meta.ingestion={status:"healthy",completeThrough:Date.parse(q.end)});
  }
});

test("Sentry URL-only cursors preserve the local query and reject conflicting indications",async()=>{
  const link='<https://elsewhere.invalid/other/?project=-1&cursor=0%3A1%3A0>; rel="next"; results="true"';
  const result=await run(alerts,(r,q)=>{
    if (!q.cursor) {
      r.headers.set("link",link);
      r.body.data.pop();
    } else {
      assert.equal(q.cursor,"0:1:0");
      assert.equal(q.project,"123");
      r.body.data.shift();
    }
  });
  assert.equal(result.rules[0].candidateRepeats,1);
  for (const invalid of [link+'; cursor="0:2:0"',link.replace("project=-1","cursor=0:1:0")])
    await assert.rejects(run(alerts,r=>r.headers.set("link",invalid)));
});

test("notification cadence compares consecutive distinct sends within the exact rule channel and stage",async()=>{
  const cadence={rule:"high",channel:"mail",stage:1,minimumSeconds:300};
  const start=examples[alerts].options.start-100;
  const read=cadences=>run(alerts,r=>{
    const row=r.body.data[0];
    r.body.data=[310,0,10,10].map(i=>({...row,"tag[send_id, string]":"send"+i,
      "tag[open_time, string]":String(start),timestamp:new Date((start+i)*1000).toISOString()}));
  },{start,cadences},{...examples[alerts].query,start});
  const {rules,repetitions:[group],duplicateSends}=await read([cadence]);
  assert.equal(duplicateSends,1);
  assert.equal(rules[0].candidateRepeats,2);
  assert.deepEqual(group.intervalSeconds,[10,300]);
  assert.deepEqual(group.cadence,{minimumSeconds:300,earlyCount:1,earlySends:[{send:group.laterSends[0],at:start+10}]});
  for (const policy of [undefined,[{...cadence,stage:2}]]) {
    const answer=await read(policy);
    assert.equal(answer.repetitions[0].cadence,undefined);
    assert.deepEqual(answer.repetitions[0].intervalSeconds,[10,300]);
  }
  for (const rows of [[cadence,cadence],[{...cadence,channel:"other"}],[{...cadence,minimumSeconds:0}]])
    await assert.rejects(read(rows));
});

test("release volume threshold preserves observed direction for tiny and sufficient pairs",async()=>{
  const d=await import("@hugr/sentry/decision/deploy_regression_report");
  const deployment={...examples[deploy].query,previous:"v1",start:1,end:2};
  const counters=["canary","main"].flatMap(route=>["v2","v1"].map(version=>({
    route,version,start:1,end:2,requests:version==="v2" && route==="canary" ? 1 : 100,
    withError:version==="v1" ? 0 : route==="canary" ? 1 : 10,
  })));
  const evaluate=(rows,coverage="complete")=>d.answer.parse(d.analyze(examples[deploy].query,
    d.source.parse({deployment,minimumRequests:50,traffic:{environment:"prod",coverage,counters:rows}})));
  assert.deepEqual(evaluate(counters).windows.map(w=>[w.assignedRate,w.deltaPercentagePoints,w.sufficientVolume]),
    [["higher",100,false],["higher",10,true]]);
  assert.equal(evaluate(counters.slice(0,1)).windows[0].sufficientVolume,null);
  assert.equal(evaluate(counters,"partial").windows[1].sufficientVolume,null);
  assert.equal((await run(deploy,undefined,{minimumRequests:1})).windows[0].sufficientVolume,true);
  assert.equal((await run(deploy)).windows[0].sufficientVolume,undefined);
  await assert.rejects(run(deploy,undefined,{minimumRequests:0}));
});

test("latency exposes exact movement within one bucket and retains histogram uncertainty",async()=>{
  const edit=r=>{
    const sample=r.body.data[0],early=sample["span.duration"]===100;
    r.body.data=Array.from({length:100},(_,i)=>({...sample,"span.duration":early ? 120 : 480,
      "transaction.span_id":String((early ? 1 : 101)+i).padStart(16,"0")}));
  };
  const result=await run(latency,edit);
  assert.deepEqual([result.baselineP95Ms,result.recentP95Ms,result.reweightedP95Ms],[500,500,500]);
  assert.deepEqual(result.exact,{baselineP95Ms:120,recentP95Ms:480,reweightedP95Ms:480,deltaMs:360,worsenedRoutes:["cart"]});
  assert.deepEqual(result.routes[0].exact,{baselineP95Ms:120,recentP95Ms:480});
  assert.deepEqual(result.worsenedRoutes,[]);
  const d=await import("@hugr/sentry/decision/latency_spike_investigation");
  const {query}=examples[latency],{service,start,split,end}=query;
  const first={route:"cart",start,end:split,counts:[0,1]};
  const second={...first,start:split,end};
  const evaluate=histograms=>d.answer.parse(d.analyze(query,d.source.parse({service,histograms,upperMs:[100,500],coverage:"complete"})));
  const coarse=evaluate([first,second]);
  assert.equal(coarse.exact,undefined);
  assert.deepEqual(coarse.histogramRanges.reweighted,{aboveMs:100,throughMs:500});
  assert.deepEqual(coarse.routes[0].baselineRange,coarse.histogramRanges.baseline);
  assert.throws(()=>evaluate([{...first,durationsMs:[120]},second]));
  for (const ms of [99,501,-1]) assert.throws(()=>evaluate([{...first,durationsMs:[ms]},{...second,durationsMs:[480]}]));
  const a={...first,durationsMs:[120.25]},b={...second,durationsMs:[480.5]};
  assert.equal(evaluate([a,b]).exact.deltaMs,360.25);
  assert.equal(evaluate([a,b,{...a,durationsMs:[125]}]).state,"conflict");
});

test("recurrence groups use independent event versions only after a known resolution",async()=>{
  const e=examples[issues],c=collectors[issues];
  const d=await import("@hugr/sentry/decision/release_regression_analysis");
  const cohort=["A","B","C"].map((alias,i)=>({id:String(77+i),alias,state:"resolved"}));
  const rows=[{eventId:"a".repeat(32),version:"v1"},{eventId:"b".repeat(32),version:"v2"}];
  const evaluate=async (bindings,patch={})=>{
    const options=c.config.parse({...e.options,issues:cohort,eventVersions:{previous:"v1",rows:bindings},...patch});
    const data=await c.collect(options,{now:e.now,async get(path,query){
      const response=await e.mock({path:path.replace(/issues\/\d+\//,"issues/77/"),query});
      const id=path.split("/")[6];
      if (Array.isArray(response.body)) Object.assign(response.body[0],{groupID:id,eventID:"abc"[Number(id)-77].repeat(32)});
      else response.body.id=id;
      return response;
    }});
    assert.doesNotMatch(JSON.stringify(data),/aaaaaaaa|bbbbbbbb|cccccccc/);
    return d.answer.parse(d.analyze(e.query,d.source.parse(data)));
  };
  const result=await evaluate(rows);
  assert.deepEqual(result.recurring,["A","B","C"]);
  assert.deepEqual(result.recurringByVersion,{previousVersion:"v1",previous:["A"],release:["B"],unknown:["C"]});
  assert.deepEqual((await evaluate(rows,{transitions:{coverage:"partial",rows:[]}})).recurringByVersion.release,[]);
  for (const invalid of [[...rows,rows[0]],[{...rows[0],version:"v3"}],[{...rows[0],eventId:"f".repeat(32)}]])
    await assert.rejects(evaluate(invalid));
  const data={...e.query,start:1,end:5,baseline:{coverage:"complete",rows:[{issue:"D",state:"open"}]},
    occurrences:{coverage:"complete",rows:[{issue:"D",id:"a",at:1},{issue:"D",id:"b",at:3},{issue:"D",id:"c",at:4}]},
    transitions:{coverage:"complete",rows:[{issue:"D",id:"r",action:"resolved",at:2}]},
    eventVersions:{previous:"v1",rows:[{event:"a",version:"v2"},{event:"b",version:"v1"}]}};
  assert.deepEqual(d.analyze(e.query,d.source.parse(data)).recurringByVersion,
    {previousVersion:"v1",previous:["D"],release:[],unknown:["D"]});
});

test("notification cadence preserves fractions before ordering and subtracting sends",async()=>{
  const start=examples[alerts].options.start;
  const read=rows=>run(alerts,r=>{
    const row=r.body.data[0];
    r.body.data=rows.map(([send,seconds,digits])=>({...row,"tag[send_id, string]":send,
      timestamp:new Date((start+seconds)*1000).toISOString().replace(".000Z","."+digits+"Z")}));
  },{cadences:[{rule:"high",channel:"mail",stage:1,minimumSeconds:60}]});
  const first=["first",0,"900"],second=["second",60,"100"];
  const {repetitions:[group]}=await read([second,first,["third",120,"100000"]]);
  assert.deepEqual(group.intervalSeconds,[59,60]);
  assert.deepEqual(group.cadence,{minimumSeconds:60,earlyCount:1,
    earlySends:[{send:group.laterSends[0],at:start+60}]});
  const same=await read([second,["later",0,"900000001"],first,["first",0,"9"]]);
  assert.equal(same.duplicateSends,1);
  assert.equal(same.repetitions[0].firstSend,group.firstSend);
  assert.deepEqual(same.repetitions[0].intervalSeconds,[0,59]);
  assert.equal((await read([first,["first",0,"900001"]])).state,"conflict");
  await assert.rejects(read([first,["later",0,"9000000001"]]));
});

test("explicit unknown builds stay separate from a real alias named null and can reverse the observed regression", async () => {
  const add = response => {
    const table = response.body.data;
    for (const [i, label] of ["unknown", "unknown", "unknown", "unknown", "3.0"].entries()) {
      table.push({ ...table[0], "tag[request_ref, string]": "unassigned" + i,
        "tag[build_name, string]": label, "tag[had_error, string]": String(i < 2) });
    }
  };
  const options = { unassignedVersion: "unknown",
    versions: [...examples[deploy].options.versions, { value: "3.0", alias: "null" }] };
  const [w] = (await run(deploy, add, options)).windows;
  assert.equal(w.otherVersionRequests, 1);
  assert.equal(w.unknownVersionRequests, 4);
  assert.equal(w.unknownVersionWithError, 2);
  assert.equal(w.assignedRate, "higher");
  assert.deepEqual(w.unassignedBounds, { minDeltaPoints: -100 / 3, maxDeltaPoints: 100, direction: "ambiguous" });
  const partial = await run(deploy, add, { ...options, coverage: "partial" });
  assert.equal(partial.windows[0].unassignedBounds, undefined);
  await assert.rejects(run(deploy, r => delete r.body.data[0]["tag[build_name, string]"], options));
  await assert.rejects(run(deploy, add, { ...options, unassignedVersion: "typo" }));
  for (const patch of [{ unassignedVersion: "1.0" }, { unassignedVersion: "v1", versions: "aliases" },
    { unassignedVersion: "  " }]) {
    assert.equal(collectors[deploy].config.safeParse({ ...examples[deploy].options, ...patch }).success, false);
  }
});

test("span collection detects a joint regression hidden in a single histogram bucket", async () => {
  const review = await run(latency, (response, q) => {
    const recent = Date.parse(q.start) === examples[latency].options.split * 1000;
    response.body.data = Array.from({ length: 40 }, (_, i) => ({
      ...response.body.data[0], transaction: i < 20 ? "GET /cart" : "GET /pay",
      "transaction.span_id": String((recent ? 41 : 1) + i).padStart(16, "0"),
      "span.duration": recent && i % 20 < 3 ? 93 : 79,
    }));
  }, { routes: [{ value: "GET /cart", alias: "cart" }, { value: "GET /pay", alias: "pay" }] });
  assert.equal(review.reweightedP95Ms, review.baselineP95Ms);
  assert.equal(review.exact.deltaMs, 14);
  assert.deepEqual(review.jointRecovery, { targetMs: 79, basis: "samples", minimumRoutes: 2, minimalSetCount: 1,
    exampleRoutes: ["cart", "pay"], commonRoutes: ["cart", "pay"], modeledP95Ms: 79 });
});
