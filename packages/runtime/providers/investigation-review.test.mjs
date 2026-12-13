import assert from "node:assert/strict";
import test from "node:test";
import { investigate } from "./investigations.mjs";
import { cases } from "../../../benchmarks/decisions/cases.mjs";

const fixture = id => structuredClone(cases.find(row=>row.id===id).config);
async function read(c) {
  const registry = await investigate(c,{env:{},fetchImpl:assert.fail,run:assert.fail});
  const tool = registry.get(c.questions[0]);
  const answers = [];
  for (const detail of ["summary","evidence"]) {
    const reply = await tool.invoke({detail},new AbortController().signal);
    assert(!reply.isError,reply.content[0].text);
    assert.doesNotMatch(reply.content[0].text,/"support"|SECRET/);
    assert(Buffer.byteLength(reply.content[0].text)<=20000);
    answers.push(reply.structuredContent.findings.review);
  }
  assert.deepEqual(...answers);
  return answers[0];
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
    const r=await tool.invoke({},new AbortController().signal);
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
