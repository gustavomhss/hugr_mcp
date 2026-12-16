import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { collectors } from "./aws-records.mjs";
import { examples } from "./aws-records.examples.mjs";
import { histories } from "./aws-records.history.examples.mjs";

const cost = "aws-rds/db_cost_optimizer";
const storage = "aws-rds/db_instance_health";
const rotation = "aws-security/secrets_rotation_compliance";
const iam = "aws-iam/role_permission_blast_radius";

async function observe(id,e,previous=null,change=()=>{}) {
  const c = collectors[id], opts = c.config.parse(structuredClone(e.options));
  for (const [key,value] of Object.entries(c.scope(opts,e.now))) assert.equal(e.query[key],value);
  const key = c.historyKey(opts);
  assert.ok(key);
  let saved;
  const data = await c.collect(opts,{
    ...e, history:{previous,save(value){saved={at:e.now,value:structuredClone(value)};}},
    async aws(service,operation,input) {
      const r = structuredClone(await e.mock({service,operation,input}));
      change(r);
      return r;
    },
  });
  assert.ok(saved);
  assert.doesNotMatch(JSON.stringify(saved),/123456789012|arn:|store-db|sample-AbCd12|Allocation|db-ABC/);
  const tool = await import("@hugr/"+id.replace("/","/decision/"));
  const answer = tool.analyze(tool.input.parse(e.query),tool.source.parse(data));
  return {answer,saved,key};
}

test("legacy scopes do not record data and independent files cannot carry targets",()=>{
  for (const [id,c] of Object.entries(collectors)) {
    assert.ok(z.toJSONSchema(c.config,{io:"input"}));
    assert.equal(c.historyKey?.(c.config.parse(examples[id].options))??null,null);
    const options = structuredClone((histories[id]?.first??examples[id]).options);
    const field = c.evidenceFields[0];
    const value = options[field];
    const record = Array.isArray(value)?value[0]:value;
    record[id===iam?"roleName":"arn"]="other";
    assert.equal(c.config.safeParse(options).success,false);
  }
  assert.deepEqual(collectors[iam].evidenceFields,["approved"]);
});

for (const [id,{first,second}] of Object.entries(histories)) {
  test(id+" requires history, checks prior shape and preserves the scope across periods",async()=>{
    const c = collectors[id], opts = c.config.parse(first.options);
    await assert.rejects(c.collect(opts,{...first}));
    const a = await observe(id,first);
    const b = await observe(id,second,a.saved);
    assert.deepEqual(a.key,b.key);
    const bad = structuredClone(a.saved);
    bad.value[0].unknown=true;
    await assert.rejects(observe(id,second,bad));
    const changed = structuredClone(opts);
    if (id===rotation) changed.secrets[0].arn+="X";
    else changed.databases[0].name+="x";
    assert.notDeepEqual(a.key,c.historyKey(changed));
    if (id===rotation) {
      assert.deepEqual(a.answer.cycles.map(c=>c.state),["on_time"]);
      assert.deepEqual(b.answer.cycles.map(c=>c.state),["on_time","on_time"]);
    } else if (id===storage) assert.equal(b.answer.volumes[0].state,"within");
    else assert.equal(b.answer.instances[0].state,"ranked");
  });
}

for (const id of [storage,cost]) {
  test(id+" persistent configuration drift overrides a stale attestation",async()=>{
    const {first,second} = histories[id];
    const a = await observe(id,first);
    const resize = r=>{if(r.DBInstances) r.DBInstances[0].AllocatedStorage=120;};
    const b = await observe(id,second,a.saved,resize);
    const c = await observe(id,{...second,now:second.now+1},b.saved,resize);
    for (const result of [b,c]) {
      if (id===storage) {
        assert.equal(result.answer.coverage,"partial");
        assert.equal(result.answer.volumes[0].secondsToThreshold,null);
      } else {
        assert.equal(result.answer.inventory,"partial");
        assert.equal(result.answer.instances[0].rank,null);
        assert.equal(result.answer.instances[0].directMinor,null);
      }
    }
  });
}
test("tag mismatch suppresses spend and cannot be cleared by the next point",async()=>{
  const {first,second} = histories[cost];
  const a = await observe(cost,first,null,r=>{if(r.DBInstances)r.DBInstances[0].TagList=[];});
  assert.equal(a.answer.billing,"partial");
  assert.equal((await observe(cost,second,a.saved)).answer.billing,"partial");
});
test("rotation never fills a schedule gap or treats missing metadata as evidence",async()=>{
  const {first,second} = histories[rotation];
  const a = await observe(rotation,first);
  const options = structuredClone(second.options);
  options.calendar[0].startsAt++;
  const gap = await observe(rotation,{...second,options},a.saved);
  assert.deepEqual(gap.answer.cycles.map(c=>c.cycle),["B"]);
  const missing = await observe(rotation,second,a.saved,r=>delete r.LastRotatedDate);
  assert.equal(missing.answer.history,"partial");
  assert.deepEqual(missing.answer.cycles.map(c=>[c.cycle,c.state,c.history]),[
    ["A","on_time","complete"],["B","insufficient","partial"],
  ]);
  const unseen = await observe(rotation,first,null,r=>delete r.LastRotatedDate);
  const recovered = await observe(rotation,second,unseen.saved);
  assert.equal(recovered.answer.history,"partial");
  assert.deepEqual(recovered.answer.cycles.map(c=>[c.cycle,c.state]),[["A","insufficient"],["B","on_time"]]);
  await assert.rejects(observe(rotation,{...first,now:first.now+1,query:{asOf:first.now+1}},a.saved,
    r=>r.LastRotatedDate=new Date((first.now-2)*1000).toISOString()));
  await assert.rejects(observe(rotation,second,a.saved,r=>r.LastRotatedDate=new Date((first.now-300000)*1000).toISOString()));
});

test("a delayed last rotation corrects the adjacent cycle even after a stale or missing rollover read",async()=>{
  const {first,second} = histories[rotation];
  const {startsAt,dueAt} = first.options.calendar[0];
  const capture = (e,now,last,previous) => observe(rotation,{...e,now,query:{asOf:now}},previous,r=>{
    if (last===null) delete r.LastRotatedDate;
    else r.LastRotatedDate = new Date(last*1000).toISOString();
  });
  const initial = await capture(first,dueAt-30,startsAt-30);
  const direct = await capture(second,dueAt+60,dueAt-5,initial.saved);
  for (const stale of [startsAt-30,null]) {
    const interim = await capture(second,dueAt+5,stale,initial.saved);
    assert.equal(interim.answer.cycles[0].state,stale===null?"insufficient":"overdue_missing");
    const corrected = await capture(second,dueAt+60,dueAt-5,interim.saved);
    assert.deepEqual(corrected,direct);
    assert.equal(corrected.answer.cycles[0].state,"on_time");
    assert.equal(corrected.saved.value[0].prior.last,dueAt-5);
    await assert.rejects(capture(second,dueAt+61,dueAt,corrected.saved),/Invalid or incomplete/);
    const next = await capture(second,dueAt+62,dueAt+1,corrected.saved);
    assert.deepEqual(next.answer.cycles.map(r=>r.state),["on_time","on_time"]);
    // RC1 saved the confirmation in current.last but left prior unchanged.
    const legacy = structuredClone(corrected.saved);
    legacy.value[0].prior = interim.saved.value[0].prior;
    assert.deepEqual(await capture(second,dueAt+62,dueAt+1,legacy),next);
    if (stale===null) {
      const missing = await capture(second,dueAt+60,null,interim.saved);
      assert.equal(missing.answer.cycles[0].state,"insufficient");
    }
  }
});
