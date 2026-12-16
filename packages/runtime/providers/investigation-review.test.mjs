import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { investigate } from "./investigations.mjs";
import { cases } from "../../../benchmarks/decisions/cases.mjs";

const fixture = id => structuredClone(cases.find(row=>row.id===id).config);
async function read(c) {
  const registry = await investigate(c,{env:{},fetchImpl:assert.fail,run:assert.fail});
  const tool = registry.get(c.questions[0]);
  return (await pairedFindings(tool)).review;
}

async function pairedFindings(tool) {
  const invoke = async detail => {
    const reply = await tool.invoke({detail},new AbortController().signal);
    assert(!reply.isError,reply.content[0].text);
    assert.doesNotMatch(reply.content[0].text,/"support"|SECRET/);
    assert(Buffer.byteLength(reply.content[0].text)<=20000);
    assert.equal(reply.structuredContent.findings.causality,"not_established");
    assert.deepEqual(JSON.parse(reply.content[0].text), reply.structuredContent);
    return reply;
  };
  const summary = (await invoke("summary")).structuredContent.findings;
  const full = await invoke("evidence");
  const evidence = full.structuredContent.findings;
  assert.equal(summary.evidenceSha256, createHash("sha256").update(full.content[0].text).digest("hex"));
  assert.equal(summary.outcome, evidence.outcome);
  assert.deepEqual(summary.gaps, evidence.gaps);
  assert(!("review" in summary || "sensitivity" in summary));
  return evidence;
}

test("net exposure pools eligible windows by route before ranking and excludes unmatched traffic",async()=>{
  const c = fixture("tie"), r = c.sources[0].data, counters = r.traffic.counters;
  const mid = r.deployment.start+60;
  for (const row of counters) row.end=mid;
  counters.push(...counters.slice(0,2).map(row=>({...row,start:mid,end:c.end})));
  counters.push({...counters[0],route:"orphan",withError:50});
  counters.push({...counters[0]}); // same final partition
  const answer = await read(c);
  assert.deepEqual(answer,{kind:"release_exposure",comparedWindows:4,excludedWindows:1,
    observedErrors:29,expectedErrors:17,netExcess:12,leadingRoutes:["save"],leadingExcess:10});
  counters.reverse();
  assert.deepEqual(await read(c),answer);
  r.traffic.coverage="partial";
  assert.equal(await read(c),undefined);
});

test("a tiny positive difference stays positive, improvements do not become regression leaders",async()=>{
  const c = fixture("exposure"), t = c.sources[0].data.traffic;
  t.counters=t.counters.slice(0,2);
  Object.assign(t.counters[0],{requests:999999,withError:1});
  Object.assign(t.counters[1],{requests:1000000,withError:1});
  assert.equal((await read(c)).leadingExcess,0.000001);
  t.counters[0].withError=0;
  const review=await read(c);
  assert.equal(review.leadingExcess,null);
  assert.deepEqual(review.leadingRoutes,[]);
});

test("history gaps and conflicts only count confirmed seconds, never the later observation",async()=>{
  const c=fixture("overlap"), h=c.sources[0].data;
  h.cutoff=c.end-1;
  h.current={observedAt:h.cutoff,rows:[{serviceId:"a",status:"impacted"}]};
  h.intervals.push({serviceId:"a",state:"operational",start:c.start+10,end:c.start+20});
  assert.deepEqual(await read(c),{kind:"impact_duration",confirmedSeconds:210,serviceSeconds:300,
    peakServices:3,simultaneousSeconds:60,lowerBound:true});
  assert.equal(await read(fixture("point")),undefined);
});

test("bill scenarios need every selected bill, retain negative credits and omit incomplete scopes",async()=>{
  const c=fixture("portfolio");
  assert.equal((await read(c)).scenarios.find(row=>row.provider==="aws").netIfHeldFlatMinor,-375);
  c.finance.statements[1].complete=false;
  assert.equal(await read(c),undefined);
  assert.equal(await read(fixture("currency")),undefined);
  assert.equal(await read(fixture("incomplete")),undefined);
  const review=await read(fixture("offset"));
  assert.deepEqual(review,{kind:"signed_lines",currency:"USD",positiveDeltaMinor:400,negativeDeltaMinor:-500});
});

test("failed-only units retain gaps and use the commercial order when several intents share a link",async()=>{
  const c=fixture("unseen"),p=c.sources[0].data;
  for (const o of p.orders) o.commercialOrder=o.order==="e" ? "SECRET" : o.order==="a" ? "SECRET" : "other"+o.order;
  const review=await read(c);
  assert.deepEqual(review,{kind:"failure_overlap",unit:"commercial_order",failedOnly:3,overlappingUnits:1,
    overlappingAttempts:3,alsoOutside:1,outsideOnly:1,unknownOverlap:1});
  c.sources[1].options.observations.interruptionsComplete=false;
  assert.deepEqual(await read(c),{...review,alsoOutside:0,outsideOnly:0,unknownOverlap:2});
  assert.equal(await read(fixture("missing")),undefined);
});

test("two thousand signed entries and 64 payment events stay inside the public envelope",async()=>{
  const c=fixture("credits");
  const [one,two]=c.finance.statements;
  for (const [row,current] of [[one,1000000000000],[two,-1000000000000]]) {
    row.lines=Array.from({length:1000},(_,i)=>({id:"l"+i,at:i<500 ? row.baselineStart : c.start,
      minor:i<500 ? -current : current}));
  }
  const costs=await read(c);
  assert.equal(costs.netDeltaMinor,0);
  assert.equal(costs.scenarios[0].netIfHeldFlatMinor,-1000000000000000);
  const p=fixture("retries"), payments=p.sources[0].data;
  payments.orders=Array.from({length:24},(_,i)=>({order:"order"+i,createdAt:p.start}));
  payments.events=Array.from({length:64},(_,i)=>({order:"order"+(i%24),attempt:"try"+i,
    state:"failed",event:"event"+i,at:p.start+90+i%40}));
  assert.deepEqual(await read(p),{kind:"failure_overlap",unit:"order",failedOnly:24,
    overlappingUnits:24,overlappingAttempts:64,alsoOutside:0,outsideOnly:0,unknownOverlap:0});
});

test("point readings and complete selected bills explicitly state what can be inferred",async()=>{
  for (const id of ["point","credits"]) {
    const c=fixture(id);
    const tool=(await investigate(c,{env:{},fetchImpl:assert.fail,run:assert.fail})).get(c.questions[0]);
    const r=await tool.invoke({detail:"evidence"},new AbortController().signal);
    assert(!r.isError);
    const f=r.structuredContent.findings;
    if (id==="point") {
      assert.equal(f.review,undefined);
      const snapshot = f.evidence.find(row=>row.reason==="current_impacts_only");
      assert.deepEqual(snapshot.metrics,{
        impacted:3,observedAt:1710000213,complete:false,confirmedSeconds:null,
        serviceSeconds:null,peakServices:null,simultaneousSeconds:null,
      });
      assert.match(f.explanation,/snapshot falls inside another observation window/);
      assert.match(tool.descriptor.description,/use only the impact_duration review/);
      assert.match(f.explanation,/Duration, service-seconds, peak concurrency and simultaneous duration are unknown/);
      assert.match(f.explanation,/log window measures impact duration/);
    } else {
      assert.match(f.explanation,/All 2 selected bills are comparable.*-300 minor units of USD/);
      assert.equal(f.coverage,"partial");
      assert(f.gaps.some(g=>g.reason==="not_selected"));
    }
  }
});

async function sensitivity(c,name=c.questions[0]) {
  const tool = (await investigate(c,{env:{},fetchImpl:assert.fail,run:assert.fail})).get(name);
  return (await pairedFindings(tool)).sensitivity;
}

test("revenue distinguishes a single influential entry from a distributed decline across both signs",async()=>{
  const c=fixture("signed");
  const lines=c.finance.statements[0].lines;
  lines.forEach((line,i)=>{line.minor=[100,90,80,-20,75,25,-120,-80][i]});
  // Old net 250, new net -100. Removing 120+100+90 still leaves -40.
  const expected={kind:"drop_concentration",basis:"signed_lines",currency:"USD",
    largestAdverseMinor:120,deltaWithoutLargestMinor:-230,minimumEntriesToEraseDrop:4};
  assert.deepEqual(await sensitivity(c),expected);
  lines.reverse();
  assert.deepEqual(await sensitivity(c),expected);
  lines[0].minor=150;
  assert.deepEqual(await sensitivity(c),{...expected,deltaWithoutLargestMinor:0,minimumEntriesToEraseDrop:1});
  assert.equal(await sensitivity(fixture("incomplete")),undefined);
});

test("release excess bounds agree with exhaustive reassignment across windows and ignore excluded traffic",async()=>{
  const c=fixture("exposure"), t=c.sources[0].data.traffic;
  const unknown=(i,n,e)=>({...t.counters[i],version:null,requests:n,withError:e});
  t.counters.push(unknown(0,5,2),unknown(2,4,1),unknown(6,500,500));
  // Independently enumerate failure and success counts routed to the release.
  function possibilities(n,e,p,f,errors,successes) {
    const choices=[];
    for (let a=0;a<=errors;a++) for(let b=0;b<=successes;b++) {
      choices.push(e+a-(n+a+b)*(f+errors-a)/(p+errors-a+successes-b));
    }
    return choices;
  }
  const all=possibilities(2000,50,400,4,2,3).flatMap(a=>possibilities(50,10,100,10,1,3).map(b=>a+b-3));
  const result=await sensitivity(c);
  assert.equal(result.unassignedRequests,9);
  assert.equal(result.direction,"always_positive");
  assert(Math.abs(result.minimumExcess-Math.min(...all))<1e-10);
  assert(Math.abs(result.maximumExcess-Math.max(...all))<1e-10);
  t.counters[8].withError=t.counters[8].requests=100;
  assert.equal((await sensitivity(c)).direction,"uncertain");
  t.coverage="partial";
  assert.equal(await sensitivity(c),undefined);
});

test("impact peak tracks simultaneous service turnover, a second peak and overlapping error support",async()=>{
  const c=fixture("overlap"), h=c.sources[0].data;
  // a+b+c from 90 to 120, a+b+d from 120 to 140, a+c+d from 190 to 210.
  const add=(serviceId,x,y)=>h.intervals.push({serviceId,state:"impacted",start:c.start+x,end:c.start+y});
  add("d",120,140); add("a",120,140); add("c",190,210); add("a",190,210);
  const expected={kind:"confirmed_peak",start:c.start+90,end:c.start+120,services:["a","b","c"],
    totalPeakSeconds:70,duringRisingErrorWindowSeconds:20};
  assert.deepEqual(await sensitivity(c),expected);
  h.intervals.reverse();
  c.sources[1].data.events=[];
  assert.deepEqual(await sensitivity(c),{...expected,duringRisingErrorWindowSeconds:null});
  assert.equal(await sensitivity(fixture("point")),undefined);
});

test("joint bill scenarios retain all minimum sets, including ties and offsetting credits",async()=>{
  const c=fixture("portfolio");
  const [aws,vercel,supabase]=c.finance.statements;
  // AWS +600 and Supabase +125 against a -110 credit means neither alone suffices.
  vercel.lines[1].minor=1090;
  const answer=await sensitivity(c);
  assert.deepEqual(answer,{kind:"offsets",currency:"USD",increasesMinor:725,decreasesMinor:110,
    minimumFlatSets:[{providers:["aws","supabase"],remainingDeltaMinor:-110}]});
  vercel.lines[1].minor=600;
  assert.deepEqual((await sensitivity(c)).minimumFlatSets,[
    {providers:["aws"],remainingDeltaMinor:-475},{providers:["supabase"],remainingDeltaMinor:0}]);
  assert.deepEqual((await sensitivity(fixture("credits"))).minimumFlatSets,[]);
  assert.equal(await sensitivity(fixture("currency")),undefined);
  aws.complete=false;
  assert.equal(await sensitivity(c),undefined);
});

test("payment failures before and after a hit stay distinct, including a retry at the exclusive end",async()=>{
  const c=fixture("unseen"), p=c.sources[0].data;
  p.events.push({order:"a",event:"more",attempt:"more",at:c.start+89,state:"failed"});
  const expected={kind:"failure_sequence",interruptedOnly:1,beforeFirstHit:1,afterLastHit:1,
    hitWithUnknownAttempts:0,minimumPossibleHits:2,maximumPossibleHits:3};
  assert.deepEqual(await sensitivity(c),expected);
  c.sources[1].options.observations.interruptionsComplete=false;
  assert.deepEqual(await sensitivity(c),{...expected,beforeFirstHit:0,afterLastHit:0,
    hitWithUnknownAttempts:1,maximumPossibleHits:4});
  assert.equal(await sensitivity(fixture("missing")),undefined);
});

test("latency partitions the same seconds once across pools and disjoint interruptions, preserving monitor gaps",async()=>{
  const {default:demo}=await import("../examples/investigation.json",{with:{type:"json"}});
  const c=structuredClone(demo), start=c.start+120;
  const pool=c.sources.find(s=>s.id==="supabase/connection_pool_diagnostics").data;
  for(const rows of [pool.series,pool.utilization.rows,pool.queues.rows]){
    rows.push(...rows.map(r=>({...r,pool:"second"})));
  }
  const obs=c.sources.find(s=>s.id==="cloudflare/incident_triage").options.observations;
  obs.interruptions=[{start:start-5,end:start+20},{start:start+70,end:start+140}];
  const read=()=>sensitivity(c,"investigate_latency_spike");
  const w={measure:"p95",start,end:start+120,queueAloneSeconds:50,interruptionAloneSeconds:0,
    bothSeconds:70,neitherObservedSeconds:0,incompleteContext:false};
  assert.deepEqual(await read(),{kind:"latency_context",windows:[w]});
  obs.coverage=[{start:c.start,end:start+25},{start:start+65,end:c.end}];
  assert.deepEqual((await read()).windows,[{...w,incompleteContext:true}]);
  for(const r of pool.queues.rows) r.waiting=0;
  assert.deepEqual((await read()).windows,[{...w,incompleteContext:true,queueAloneSeconds:0,
    interruptionAloneSeconds:70,bothSeconds:0,neitherObservedSeconds:50}]);
});
