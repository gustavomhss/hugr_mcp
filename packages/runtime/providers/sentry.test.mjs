import test from "node:test";
import assert from "node:assert/strict";
import {collectors} from "./sentry.mjs";
import {examples} from "./sentry.examples.mjs";

const deploy = "sentry/deploy_regression_report", alerts = "sentry/alert_noise_audit";
const latency = "sentry/latency_spike_investigation", issues = "sentry/release_regression_analysis";
async function run(id, edit=()=>{}, overrides={}) {
  const e = examples[id], c = collectors[id];
  const config = c.config.parse({...e.options,...overrides});
  assert.deepEqual(c.scope(config,e.now),e.query);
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
  return d.answer.parse(d.analyze(d.input.parse(e.query),d.source.parse(data)));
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
