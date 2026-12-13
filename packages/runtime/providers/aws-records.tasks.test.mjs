import assert from "node:assert/strict";
import test from "node:test";
import { collectors } from "./aws-records.mjs";
import { tasks } from "./aws-records.tasks.mjs";

const cost = "aws-rds/db_cost_optimizer";
const storage = "aws-rds/db_instance_health";
const rotation = "aws-security/secrets_rotation_compliance";
const iam = "aws-iam/role_permission_blast_radius";

function invalid(id, patch) {
  const options = structuredClone(tasks[id].options);
  patch(options);
  assert.equal(collectors[id].config.safeParse(options).success,false);
}
async function read(id, change=()=>{}) {
  const e = tasks[id], c = collectors[id], calls = [];
  const options = c.config.parse(e.options);
  const data = await c.collect(options,{...e,async aws(service,operation,input) {
    calls.push(operation);
    const result = structuredClone(await e.mock({service,operation,input}));
    change(result);
    return result;
  }});
  const tool = await import("@hugr/"+id.replace("/","/decision/"));
  const answer = tool.analyze(tool.input.parse(e.query),tool.source.parse(data));
  return {calls,data,answer};
}

for (const id of [cost,storage]) {
  test(id+" rejects missing, overlapping or contradictory stability evidence",async()=>{
    invalid(id,o=>delete o.stableForWindow);
    invalid(id,o=>o.stableForWindow=false);
    invalid(id,o=>o.stability=[{id:"store",stableSince:0}]);
    invalid(id,o=>o.databases[0].stableSince=0);
    for (const conflict of [{InstanceCreateTime:"2023-11-14T22:10:00Z"},
      {AdditionalStorageVolumes:[{}]},{PendingModifiedValues:{AllocatedStorage:200}}]) {
      await assert.rejects(read(id,r=>{
        if (r.DBInstances) Object.assign(r.DBInstances[0],conflict);
      }),/Invalid or incomplete/);
    }
  });
}

test("usage-only collection never contacts Cost Explorer or implies zero spend",async()=>{
  invalid(cost,o=>delete o.mode);
  invalid(cost,o=>o.acceptCostExplorerCharges=true);
  invalid(cost,o=>o.databases[0].tagValue="Store");
  const {calls,data,answer} = await read(cost);
  assert.deepEqual(calls,["describe-db-instances","get-metric-statistics"]);
  assert.deepEqual(data.charges,[]);
  assert.equal(answer.sharedMinor,null);
  assert.equal(answer.unattributedMinor,null);
  assert.equal(answer.instances[0].state,"incomplete");
  const {answer:partial} = await read(cost,r=>r.Datapoints?.pop());
  assert.equal(partial.instances[0].meanCpuBps,null);
  assert.equal(partial.billing,"unavailable");
});

test("a rolling stability declaration cannot repair missing measurements",async()=>{
  const {answer} = await read(storage,r=>r.Datapoints?.shift());
  assert.equal(answer.volumes[0].state,"insufficient");
  assert.equal(answer.volumes[0].secondsToThreshold,null);
});

test("one shared deadline needs explicit assurance and scores each verified target independently",async()=>{
  invalid(rotation,o=>delete o.singleRotationPerCycle);
  invalid(rotation,o=>Object.assign(o.secrets[0],o.commonCycle));
  invalid(rotation,o=>o.calendar=o.secrets.map(({item})=>({item,...o.commonCycle})));
  invalid(rotation,o=>o.commonCycle.dueAt=o.commonCycle.startsAt-1);
  const {answer,calls} = await read(rotation,r=>{if (r.Name==="secondary") delete r.LastRotatedDate;});
  assert.deepEqual(calls,["describe-secret","describe-secret"]);
  assert.equal(answer.history,"partial");
  assert.deepEqual(answer.cycles.map(c=>[c.item,c.state,c.history,c.firstCompletionAt]),[
    ["backup","insufficient","partial",null],["primary","late","complete",1699834200],
  ]);
  assert.equal(answer.cycles[1].firstCompletionAt-answer.cycles[1].dueAt,600);
  const disabled = await read(rotation,r=>{if (r.Name==="sample") r.RotationEnabled=false;});
  assert.deepEqual(disabled.answer.cycles.map(c=>c.state),["on_time","insufficient"]);
  const tool = await import("@hugr/aws-security/decision/secrets_rotation_compliance");
  disabled.data.history.coverage="complete";
  assert.equal(tool.source.safeParse(disabled.data).success,false);
  await assert.rejects(read(rotation,r=>{if(r.Name==="secondary")r.Name="sample";}));
});

test("trust-only comparison cannot infer approvals or collect inline policies",async()=>{
  invalid(iam,o=>delete o.approved);
  invalid(iam,o=>delete o.mode);
  invalid(iam,o=>o.inlinePolicy="Reports");
  invalid(iam,o=>o.approved.permissions={Version:"2012-10-17",Statement:[
    {Sid:"Read",Effect:"Allow",Action:"s3:GetObject",Resource:"*"},
  ]});
  const {calls,data,answer} = await read(iam);
  assert.deepEqual(calls,["get-role"]);
  assert.ok(data.revisions.every(r=>r.permissions.coverage==="unavailable"));
  assert.deepEqual(answer.permissions.changes,[]);
  assert.doesNotMatch(JSON.stringify(data),/SampleRole|amazonaws|AROA|123456789012/);
  await assert.rejects(read(iam,r=>r.Role.Arn=r.Role.Arn.replace("123456789012","123456789013")));
  await assert.rejects(read(iam,r=>delete r.Role.AssumeRolePolicyDocument));
});
