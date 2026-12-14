import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { readQuestion } from "../studio/questions.mjs";
import { collectionRequirements } from "./composition/index.mjs";
import { deepCatalog } from "./composition/deep.mjs";
import { planner } from "./composition/planner.mjs";
import { compare } from "../../../benchmarks/smart-queries/compare.mjs";
import { freeAgentRequest } from "../../../benchmarks/smart-queries/free-agent.mjs";

const example = async name => JSON.parse(await readFile(new URL("../examples/"+name+".json",import.meta.url)));
test("exact 1.4 template exports still require a matching operator review", async () => {
  for (const { id, plan } of deepCatalog()) {
    delete plan.linked;
    const migrated = collectionRequirements({ plan });
    assert.equal(migrated.plan.linked,true);
    assert.equal(migrated.planSha256,collectionRequirements({template:id}).planSha256);
  }
  const x = await example("reviewed-build");
  delete x.sources[1].review;
  const result = planner(x).plan({template:"release_policy_review"},true);
  assert.deepEqual(result.missingReviews,[x.sources[1].id]);
  assert.equal(result.ready,false);
  assert.equal(result.receipt,undefined);
});

test("portable plans preserve conditions, groups, evidence and opposition", async () => {
  const q = await example("build-stage");
  const [a,b] = q.plan.steps;
  b.when = {id:a.id,check:1,outcome:"observed"};
  q.plan.sets = [{name:"stages",operation:"group_by",left:{id:b.id,rows:"rows",key:"stage"},op:"gt",value:1}];
  q.plan.hypotheses = [{name:"regression",support:[{id:b.id,check:0}],against:[{set:"stages"}]}];
  const {plan} = readQuestion(JSON.stringify(q));
  assert.deepEqual(plan,q.plan);
  const api = planner(await example("build-growth"),0);
  const {result} = await api.execute(api.plan({plan},true).receipt);
  assert.equal(result.sets[0].actual,2);
  assert.equal(result.hypotheses[0].status,"mixed");
  assert.equal(result.hypotheses[0].rank,null);
  for (const change of [
    p=>{p.steps[0].dependsOn=[b.id];},
    p=>{p.steps[1].when.check=0;},
    p=>{p.hypotheses[0].against=[{set:"unknown"}];},
    p=>{p.sets[0].left.args={};},
  ]) {
    const invalid=structuredClone(q);
    change(invalid.plan);
    assert.throws(()=>readQuestion(JSON.stringify(invalid)));
    assert.throws(()=>collectionRequirements({plan:invalid.plan}));
  }
});

test("held-out questions include true, false and ambiguous evidence in each arm", async () => {
  const report = await compare({unseen:true});
  assert.deepEqual(report.rows.map(row=>row.expected),Array(2).fill(["observed","not_observed","inconclusive"]).flat());
  for (const arm of ["diagnostics","smart"]) {
    assert.equal(report[arm].correct,6);
    assert.equal(report[arm].falseCertainty,0);
    assert.equal(report[arm].promptTokens,null);
  }
});

test("optional free benchmark pins model, pricing, endpoint and timeout", async () => {
  assert.throws(()=>freeAgentRequest(""));
  assert.throws(()=>freeAgentRequest("fixture",fetch,undefined,"another"));
  const request=freeAgentRequest("fixture",async(url,init)=>{
    assert.equal(url,"https://openrouter.ai/api/v1/chat/completions");
    assert.equal(init.redirect,"error");
    const body=JSON.parse(init.body);
    assert(body.model.endsWith(":free"));
    assert.deepEqual(body.provider.max_price,{prompt:0,completion:0});
    assert(init.signal);
    return Response.json({choices:[{message:{content:"ok"}}]});
  },async()=>{});
  assert.equal((await request("ignored",{body:"{}"})).status,200);
});
