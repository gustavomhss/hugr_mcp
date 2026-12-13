import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./sentry.mjs";
import { tasks } from "./sentry.tasks.mjs";

const deploy = "sentry/deploy_regression_report", alerts = "sentry/alert_noise_audit";
const latency = "sentry/latency_spike_investigation", issues = "sentry/release_regression_analysis";

async function run(id,edit=()=>{},overrides={}) {
  const task = tasks[id], c = collectors[id];
  const config = c.config.parse({...task.options,...overrides});
  assert.deepEqual(c.scope(config),task.query);
  const data = await c.collect(config,{now:task.now,async get(path,query) {
    const response = await task.mock({path,query});
    edit(response,query,path);
    return response;
  }});
  const d = await import("@hugr/sentry/decision/"+id.split("/")[1]);
  return {data,answer:d.answer.parse(d.analyze(d.input.parse(task.query),d.source.parse(data)))};
}

test("midpoint and observed bins retain the p95 under a route mix reversal",async()=>{
  const {data,answer} = await run(latency);
  assert.deepEqual(data.upperMs,[50,100,200]);
  assert.deepEqual([answer.baselineP95Ms,answer.recentP95Ms,answer.reweightedP95Ms],[100,50,200]);
  assert.deepEqual(answer.exact,{baselineP95Ms:100,recentP95Ms:50,reweightedP95Ms:200,deltaMs:100,
    worsenedRoutes:["rbafb0e85134b39e584feb3"]});
  const start = tasks[latency].options.start;
  assert.throws(()=>collectors[latency].config.parse({...tasks[latency].options,end:start+1}));
  for (const value of [null,-1,86400000.1,"10"])
    await assert.rejects(run(latency,r=>r.body.data[0]["span.duration"]=value));
  await assert.rejects(run(latency,r=>{
    r.body.data[0]["transaction.span_id"]="a".repeat(16);
    r.body.data[1]["transaction.span_id"]="A".repeat(16);
  }));
  assert.equal((await run(latency,r=>r.body.data=[])).answer.state,"no_data");
});

test("more than 32 durations preserve both window p95s rounded up to milliseconds",async()=>{
  const {data,answer} = await run(latency,r=>{
    const first = r.body.data[0], offset = first["span.duration"]===100 ? 0 : 64;
    r.body.data = Array.from({length:64},(_,i)=>({...first,
      "transaction.span_id":String(offset+i).padStart(16,"0"),"span.duration":offset+i+0.1}));
  });
  assert.ok(data.upperMs.length<=32);
  assert.equal(data.upperMs.at(-1),128);
  assert.deepEqual([answer.baselineP95Ms,answer.recentP95Ms],[61,125]);
});

test("semantic log fields remain strict and never assert complete capture",async()=>{
  for (const [id,field] of [[deploy,"request"],[alerts,"incident"]]) {
    const {answer,data} = await run(id,(_r,q)=>assert.ok(q.field.includes("tag["+field+", string]")));
    assert.equal(answer.state,"partial");
    assert.doesNotMatch(JSON.stringify(data),/incident1|send1|req1|GET \/cart/);
    assert.throws(()=>collectors[id].config.parse({...tasks[id].options,marker:field}));
    await assert.rejects(run(id,r=>r.body.data[0]["tag["+field+", string]"]=" "));
    await assert.rejects(run(id,r=>delete r.body.data[0]["tag["+field+", string]"]));
  }
  assert.equal((await run(alerts)).answer.rules[0].candidateRepeats,1);
  await assert.rejects(run(deploy,r=>r.body.data[1]["tag[version, string]"]="v3"));
  assert.equal((await run(deploy)).answer.windows[0].assignedRate,"inconclusive");
  assert.equal((await run(deploy,undefined,{coverage:"complete"})).answer.windows[0].assignedRate,"higher");
});

test("occurrences only cannot accept independent facts or infer recurrence from current status",async()=>{
  const {data,answer} = await run(issues);
  assert.equal(data.occurrences.rows.length,1);
  assert.deepEqual(data.transitions,{coverage:"unavailable",rows:[]});
  assert.deepEqual(answer.insufficientHistory,["ga88a7902cb4ef697ba0b67"]);
  assert.equal(answer.netNewMinusResolved,null);
  assert.deepEqual(answer.recurring,[]);
  for (const item of [{carryBaseline:true},{transitions:{coverage:"complete",rows:[]}},
    {baseline:{at:tasks[issues].options.start,rows:[{issue:"ga88a7902cb4ef697ba0b67",state:"resolved"}]}}])
    assert.throws(()=>collectors[issues].config.parse({...tasks[issues].options,...item}));
  await assert.rejects(run(issues,(r,q)=>{if (q.limit) r.body[0].project.id="999";}));
  await assert.rejects(run(issues,(r,q,p)=>{if (p.endsWith("/events/")) r.body[0].tags=[];}));
});
