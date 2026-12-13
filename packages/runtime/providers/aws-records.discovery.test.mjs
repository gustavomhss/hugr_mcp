import assert from "node:assert/strict";
import test from "node:test";
import { collectors } from "./aws-records.mjs";
import { examples } from "./aws-records.examples.mjs";
import { histories } from "./aws-records.history.examples.mjs";

const cost = "aws-rds/db_cost_optimizer";
const storage = "aws-rds/db_instance_health";
const rotation = "aws-security/secrets_rotation_compliance";
const iam = "aws-iam/role_permission_blast_radius";
function byName(id,e=examples[id]) {
  const o = structuredClone(e.options);
  o.resolveByName=true;
  if (id===iam) delete o.roleId;
  else if (id===rotation) {
    delete o.secrets[0].arn;
    o.secrets[0].name="sample";
  } else delete o.databases[0].resourceId;
  return o;
}
async function run(id,{e=examples[id],options=byName(id,e),previous,change=()=>{}}={}) {
  const c = collectors[id], parsed = c.config.parse(options), calls = [];
  let saved;
  const data = await c.collect(parsed,{
    ...e,history:{previous,save(value){ saved={at:e.now,value}; }},
    async aws(service,operation,input) {
      calls.push({operation,input});
      const result = structuredClone(await e.mock({service,operation,input}));
      if (result.ARN) result.Name="sample";
      change(result,calls);
      return result;
    },
  });
  const scope = c.scope(parsed,e.now);
  assert.doesNotMatch(JSON.stringify({data,saved,scope}),/123456789012|store-db|db-ABC|sample|SampleRole|AROA|arn:/);
  return {data,scope,calls,saved};
}

for (const [id,c] of Object.entries(collectors)) {
  test(id+" exact name resolution requires opt-in and preserves scope and observations",async()=>{
    const options = examples[id].options;
    const {resolveByName,...unpinned} = byName(id);
    assert.equal(c.config.safeParse(unpinned).success,false);
    assert.equal(c.config.safeParse({...options,resolveByName}).success,false);
    const manual = await run(id,{options});
    const resolved = await run(id);
    assert.deepEqual(resolved.data,manual.data);
    assert.deepEqual(resolved.scope,manual.scope);
    assert.equal(resolved.calls.length,manual.calls.length);
  });
}

for (const id of [storage,cost]) {
  test(id+" one bounded inventory read in host order, rejects ambiguous inventory before downstream calls",async()=>{
    const options = byName(id);
    options.databases.push({...options.databases[0],id:"second",name:"other-db",...(id===cost?{tagValue:"Other"}:{})});
    function batch(r) {
      if (!r.DBInstances) return;
      const db = r.DBInstances[0];
      r.DBInstances.unshift({...db,DBInstanceIdentifier:"other-db",DbiResourceId:"db-SECOND",
        DBInstanceArn:db.DBInstanceArn.replace("store-db","other-db")});
    }
    const {calls,data} = await run(id,{options,change:batch});
    assert.deepEqual(calls.filter(c=>c.operation==="describe-db-instances"),[
      {operation:"describe-db-instances",input:{Filters:[{Name:"db-instance-id",Values:["store-db","other-db"]}],MaxRecords:20}},
    ]);
    assert.deepEqual(data.volumes??data.instances.map(i=>i.id),["store","second"]);
    for (const mutate of [
      r=>r.Marker="more", r=>r.DBInstances.pop(),
      r=>r.DBInstances[0].DBInstanceArn+="x",r=>r.DBInstances[0].DBInstanceIdentifier="unexpected",
      r=>r.DBInstances[0].DbiResourceId=r.DBInstances[1].DbiResourceId,
      r=>delete r.DBInstances[0].DbiResourceId,
    ]) {
      let count=0;
      await assert.rejects(run(id,{options,change(r){count++;batch(r);mutate(r);}}),/Invalid or incomplete/);
      assert.equal(count,1);
    }
  });
}
test("IAM pins the first RoleId through the trust recheck and requires prior approval",async()=>{
  const options = byName(iam);
  delete options.approved;
  assert.equal(collectors[iam].config.safeParse(options).success,false);
  await assert.rejects(run(iam,{change(r,calls){if(calls.length===3)r.Role.RoleId+="X";}}));
  await assert.rejects(run(iam,{change(r){if(r.Role)delete r.Role.RoleId;}}));
  await assert.rejects(run(iam,{change(r){if(r.Role)r.Role.CreateDate=new Date(examples[iam].now*1000).toISOString();}}));
});
test("DescribeSecret uses an exact name and verifies both name and full ARN",async()=>{
  assert.deepEqual((await run(rotation)).calls,[{operation:"describe-secret",input:{SecretId:"sample"}}]);
  for(const change of [r=>r.Name+="x",r=>r.ARN=r.ARN.replace("sample","other"),
    r=>r.ARN=r.ARN.replace("us-east-1","us-west-2"),r=>r.ARN+="x"])
    await assert.rejects(run(rotation,{change}));
});

for (const [id,{first,second}] of Object.entries(histories)) {
  test(id+" independent evidence remains mandatory and retained history rejects name reuse",async()=>{
    const c=collectors[id], options=byName(id,first);
    assert.notDeepEqual(c.historyKey(options),c.historyKey(first.options));
    const {saved} = await run(id,{e:first});
    assert.match(saved.value[0].identity,/^[0-9a-f]{64}$/);
    await run(id,{e:second,previous:saved});
    await assert.rejects(run(id,{e:second,previous:saved,change(r){
      if (r.ARN) r.ARN=r.ARN.replace("AbCd12","AbCd34");
      if (r.DBInstances) r.DBInstances[0].DbiResourceId="db-REPLACEMENT";
    }}),/Invalid or incomplete/);
    delete options[c.evidenceFields[0]];
    assert.equal(c.config.safeParse(options).success,false);
  });
}
