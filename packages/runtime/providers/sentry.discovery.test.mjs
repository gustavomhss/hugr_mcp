import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { collectors } from "./sentry.mjs";
import { examples } from "./sentry.examples.mjs";

const alerts="sentry/alert_noise_audit", deploy="sentry/deploy_regression_report";
const latency="sentry/latency_spike_investigation", issues="sentry/release_regression_analysis";
const name = (prefix,raw)=>prefix+createHash("sha256").update(raw).digest("hex").slice(0,22);
const group = name("g","77");
const issueList = "/api/0/organizations/acme/issues/";
const listed = {id:"77",project:{id:"123"},status:"unresolved"};
async function run(id,options,edit=()=>{}) {
  const e = examples[id], c = collectors[id], config = c.config.parse({...e.options,...options});
  assert.deepEqual(c.scope(config),e.query);
  const data = await c.collect(config,{now:e.now,async get(path,query){
    let response;
    if (path===issueList) {
      assert.deepEqual(query,{project:"123",environment:"prod",query:"",shortIdLookup:"0",limit:"16",
        start:new Date(config.start*1000).toISOString(),end:new Date(config.end*1000).toISOString(),
        ...(query.cursor ? {cursor:"next"} : {})});
      response = {body:[structuredClone(listed)],headers:new Headers({link:'<x>; rel="next"; results="false"'})};
    } else response = await e.mock({path,query});
    edit(response,path,query);
    return response;
  }});
  assert.doesNotMatch(JSON.stringify(data),/private|GET \/cart|"101"|"701"|"77"/);
  const d = await import("@hugr/sentry/decision/"+id.split("/")[1]);
  return {data,answer:d.answer.parse(d.analyze(e.query,d.source.parse(data)))};
}

for (const [id,fields] of [[alerts,{rules:"a",channels:"c"}],[deploy,{routes:"r"}],[latency,{routes:"r"}]]) {
  test(id+" observed labels match explicit selection without changing partial coverage",async()=>{
    const manual = {}, auto = {};
    for (const [field,prefix] of Object.entries(fields)) {
      const [{value}] = examples[id].options[field];
      manual[field]=[{value,alias:name(prefix,value)}];
      auto[field]="observed";
    }
    if (id!==latency) manual.coverage=auto.coverage="partial";
    assert.deepEqual(await run(id,auto),await run(id,manual));
    await assert.rejects(run(id,auto,r=>r.body.data[0][id===latency?"transaction":
      id===deploy?"tag[route_name, string]":"tag[channel_id, string]"]=" "));
  });
}
test("route limits span both windows, explicit channels and versions remain strict",async()=>{
  await assert.rejects(run(latency,{routes:"observed"},(r,p,q)=>{
    if (q.start===new Date(examples[latency].options.start*1000).toISOString())
      r.body.data=Array.from({length:16},(_,i)=>({...r.body.data[0],transaction:"route"+i,
        "transaction.span_id":String(i).padStart(16,"0")}));
  }));
  await assert.rejects(run(alerts,{rules:"observed"},r=>r.body.data[0]["tag[channel_id, string]"]="other"));
  await assert.rejects(run(deploy,{routes:"observed"},r=>r.body.data[0]["tag[build_name, string]"]="other"));
});

test("discovered cohort matches explicit history and never infers state from issue status",async()=>{
  const baseline = {at:examples[issues].options.start,rows:[{issue:group,state:"resolved"}]};
  const discovered = await run(issues,{issues:"in_window",baseline});
  assert.deepEqual(discovered,await run(issues,{issues:[{id:"77",alias:group,state:"resolved"}]}));
  assert.deepEqual(discovered.answer.recurring,[group]);
  const unknown = await run(issues,{issues:"in_window"});
  assert.equal(unknown.answer.state,"partial");
  assert.deepEqual(unknown.answer.insufficientHistory,[group]);
  assert.deepEqual(unknown.answer.recurring,[]);
});
test("issue discovery rejects duplicate paginated IDs, malformed rows, scope drift and excess",async()=>{
  for(const edit of [
    r=>r.body[0].id="../escape",
    r=>r.body[0].project.id="987",
    r=>r.headers.delete("link"),
    r=>r.body=Array.from({length:16},(_,i)=>({...listed,id:String(i+1)})),
    (r,q)=>{if (!q.cursor) r.headers.set("link",'<https://other.invalid/>; rel="next"; results="true"; cursor="next"');},
  ]){
    let reads=0;
    await assert.rejects(run(issues,{issues:"in_window"},(r,p,q)=>{
      if (p===issueList) edit(r,q);
      else reads++;
    }),/invalid_or_incomplete_sentry_evidence/);
    assert.equal(reads,0);
  }
});
test("dynamic cohorts reject carry, mismatched baselines and foreign transitions",async()=>{
  const at=examples[issues].options.start;
  for (const extra of [{carryBaseline:true},{baseline:{at,rows:[{issue:"other",state:"resolved"}]}},
    {transitions:{coverage:"complete",rows:[{id:"c1",issue:"other",at,action:"resolved"}]}}])
    await assert.rejects(run(issues,{issues:"in_window",...extra}));
});
