import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./aws-records.mjs";
import { examples } from "./aws-records.examples.mjs";
import { CollectionFailure } from "./transport.mjs";

const cost = "aws-rds/db_cost_optimizer";
const storage = "aws-rds/db_instance_health";
const rotation = "aws-security/secrets_rotation_compliance";
const role = "aws-iam/role_permission_blast_radius";

async function analyze(id, change = ()=>{}) {
  const e = examples[id], c = collectors[id];
  const options = c.config.parse(structuredClone(e.options));
  for (const [key,value] of Object.entries(c.scope(options,e.now))) assert.equal(e.query[key],value);
  const data = await c.collect(options,{
    ...e,async aws(service,operation,input) {
      const response = structuredClone(await e.mock({service,operation,input}));
      change(response,service,input);
      return response;
    },
  });
  assert.doesNotMatch(JSON.stringify(data),/123456789012|SampleRole|ReportRead|sts:|s3:|lambda.amazonaws.com|store-db|sample-AbCd12/);
  const tool = await import("@hugr/"+id.replace("/","/decision/"));
  return tool.analyze(tool.input.parse(e.query),tool.source.parse(data));
}

test("daily CE filters and rounding with a full CPU day",async()=>{
  const result = await analyze(cost,(r,service,input)=>{
    if(service==="ce") {
      assert.deepEqual(input.Filter.And.map(f=>f.Dimensions?.Values[0]??f.Tags.Values[0]),
        ["123456789012","us-east-1","Amazon Relational Database Service","Store"]);
      assert.deepEqual(input.TimePeriod,r.ResultsByTime[0].TimePeriod);
    }
  });
  assert.deepEqual(result.instances,[{id:"store",flags:["gp2"],directMinor:313,meanCpuBps:2000,
    cpuState:"observed",rank:1,state:"ranked"}]);
});
test("zero Cost Explorer spend remains an observed zero amount",async()=>{
  const result=await analyze(cost,r=>{
    if(r.ResultsByTime)r.ResultsByTime[0].Total.UnblendedCost.Amount="0.00";
  });
  assert.equal(result.instances[0].directMinor,0);
  assert.equal(result.instances[0].state,"ranked");
  assert.equal(result.instances[0].rank,1);
});
test("Cost Explorer denial preserves independently collected CPU evidence",async()=>{
  const e=examples[cost],c=collectors[cost],options=c.config.parse(structuredClone(e.options));
  const data=await c.collect(options,{...e,async aws(service,operation,input){
    if(service==="ce")throw new CollectionFailure("access_denied");
    return e.mock({service,operation,input});
  }});
  assert.equal(data.billing,"unavailable");
  assert.equal(data.usage,"complete");
  const tool=await import("@hugr/aws-rds/decision/db_cost_optimizer");
  const report=tool.answer.parse(tool.analyze(e.query,tool.source.parse(data)));
  assert.equal(report.instances[0].cpuState,"observed");
  assert.equal(report.instances[0].meanCpuBps,2000);
  assert.equal(report.instances[0].directMinor,null);
});
test("no estimated ranking and no partial mean",async()=>{
  const result = await analyze(cost,r=>{
    if (r.ResultsByTime) r.ResultsByTime[0].Estimated=true;
    if (r.Datapoints) r.Datapoints.pop();
  });
  assert.equal(result.instances[0].state,"incomplete");
  assert.equal(result.instances[0].cpuState,"partial");
  assert.equal(result.instances[0].directMinor,null);
});
test("reject incomplete pages, period drift, mismatched identities, missing opt-in",async()=>{
  for(const f of [
    r=>{if(r.DBInstances)r.Marker="more";},r=>{if(r.ResultsByTime)r.NextPageToken="more";},
    r=>{if(r.ResultsByTime)r.ResultsByTime[0].TimePeriod.End="2024-01-03";},
    r=>{if(r.DBInstances)r.DBInstances[0].DbiResourceId="db-OTHER";},
    r=>{if(r.Datapoints)r.Datapoints[0].Unit="Bytes";},
  ]) await assert.rejects(analyze(cost,f),/Invalid or incomplete/);
  assert.equal(collectors[cost].config.safeParse({...examples[cost].options,acceptCostExplorerCharges:false}).success,false);
});
test("storage trend uses three minute averages and rejects duplicate samples",async()=>{
  const result = await analyze(storage,r=>r.Datapoints?.reverse());
  assert.equal(result.volumes[0].secondsToThreshold,92);
  assert.equal(result.volumes[0].state,"within");
  assert.equal((await analyze(storage,r=>r.Datapoints?.pop())).volumes[0].state,"stale");
  await assert.rejects(analyze(storage,r=>{if(r.Datapoints)r.Datapoints[1]=r.Datapoints[0];}));
});
test("only linked, single-cycle metadata with known rotation history supports deadlines",async()=>{
  assert.equal((await analyze(rotation)).cycles[0].state,"late");
  assert.equal((await analyze(rotation,r=>delete r.LastRotatedDate)).cycles[0].state,"insufficient");
  assert.equal((await analyze(rotation,r=>r.RotationEnabled=false)).cycles[0].state,"insufficient");
  await assert.rejects(analyze(rotation,r=>r.ARN+="X"));
});
test("selected inline drift survives partial permission coverage without raw policy values",async()=>{
  const result = await analyze(role,r=>{
    if (r.PolicyDocument) r.PolicyDocument=encodeURIComponent(JSON.stringify(r.PolicyDocument));
  });
  assert.equal(result.permissions.state,"incomplete");
  assert.deepEqual(result.permissions.changes[0].fields,["condition_added"]);
  assert.equal(result.trust.state,"unchanged");
  const nested = await analyze(role,r=>{
    if (r.Role) {
      r.Role.Path="/teams/ops/";
      r.Role.Arn=r.Role.Arn.replace("role/","role/teams/ops/");
    }
  });
  assert.equal(nested.trust.state,"unchanged");
  await assert.rejects(analyze(role,r=>{if(r.Role) delete r.Role.Path;}));
  await assert.rejects(analyze(role,r=>{if(r.Role) r.Role.Path="/other/";}));
  await assert.rejects(analyze(role,r=>{if(r.Role) r.Role.RoleId+="Q";}));
  await assert.rejects(analyze(role,r=>{if(r.PolicyDocument) delete r.PolicyDocument.Statement[0].Sid;}));
});

test("complete inline documents establish additions and removals only within the selected policy",async()=>{
  const report = examples[role].options.approved.permissions.Statement[0];
  const archive = {...report,Sid:"Archive"};
  const withStatements = rows=>analyze(role,r=>{
    if (r.PolicyDocument) r.PolicyDocument.Statement=rows;
  });
  const added = await withStatements([report,archive]);
  assert.equal(added.permissions.state,"incomplete");
  assert.equal(added.permissions.completePolicy,"inline");
  assert.equal(added.permissions.changes.length,1);
  const [change] = added.permissions.changes;
  assert.deepEqual(change,{policy:"inline",clause:change.clause,fields:["added"],
    beforeStatement:null,afterStatement:2});
  assert.doesNotMatch(JSON.stringify(added),/Report|Archive|s3:/);
  const replacement = await withStatements([archive]);
  assert.deepEqual(replacement.permissions.changes.map(c=>[c.beforeStatement,c.afterStatement,c.fields]),
    [[1,null,["removed"]],[null,1,["added"]]]);
  assert.deepEqual((await withStatements([report])).permissions.changes,[]);
  await assert.rejects(withStatements([report,report]));
});

test("RDS keeps complete daily CPU series when another database lacks an hour",async()=>{
  const e=examples[cost], c=collectors[cost], {account,start}=e.options;
  const databases=["A","B"].map(id=>({id,name:"db-"+id.toLowerCase(),resourceId:"db-"+id,stableSince:start}));
  const options=c.config.parse({account,start,mode:"usage_only",databases});
  const data=await c.collect(options,{...e,async aws(service,operation,input) {
    assert.notEqual(service,"ce");
    const r=await e.mock({service,operation,input});
    if (service==="rds") {
      const db=databases.find(d=>d.name===input.DBInstanceIdentifier);
      Object.assign(r.DBInstances[0],{DBInstanceIdentifier:db.name,DbiResourceId:db.resourceId,
        DBInstanceArn:"arn:aws:rds:"+e.region+":"+e.accountId+":db:"+db.name});
    } else if (input.Dimensions[0].Value==="db-b") r.Datapoints.pop();
    return r;
  }});
  const tool=await import("@hugr/aws-rds/decision/db_cost_optimizer");
  assert.equal(data.usage,"partial");
  assert.deepEqual(data.completeCpuIds,["A"]);
  const report=tool.answer.parse(tool.analyze(e.query,tool.source.parse(data)));
  assert.deepEqual(report.instances.map(r=>[r.id,r.cpuState,r.meanCpuBps,r.rank]),
    [["A","observed",2000,null],["B","partial",null,null]]);
  assert.throws(()=>tool.source.parse({...data,completeCpuIds:["B"]}));
  delete data.completeCpuIds;
  assert.equal(tool.analyze(e.query,tool.source.parse(data)).instances[0].meanCpuBps,null);
});

test("RDS brackets uneven declines and stops at missing minutes",async()=>{
  const tool=await import("@hugr/aws-rds/decision/db_instance_health");
  const e=examples[storage], c=collectors[storage];
  const data=tool.source.parse(await c.collect(c.config.parse(e.options),{...e,async aws(service,operation,input) {
    const r=await e.mock({service,operation,input});
    if (r.Datapoints) r.Datapoints[0].Average=12010*1048576;
    return r;
  }}));
  const review=horizonSeconds=>tool.answer.parse(tool.analyze({...e.query,horizonSeconds},data)).volumes[0];
  assert.deepEqual(review(91).scenarioSeconds,{earliest:90,latest:92});
  assert.equal(review(91).secondsToThreshold,null);
  assert.deepEqual([89,90,91,92].map(h=>review(h).state),["beyond","inconclusive","inconclusive","within"]);
  data.readings[0].freeMiB=11500;
  assert.equal(review(91).state,"inconsistent");
  data.readings.splice(1,1);
  assert.equal(review(91).state,"gap");
  assert.equal(review(91).scenarioSeconds,undefined);
});

test("RDS keeps a Cost Explorer refusal visible regardless of the order of missing tags",async()=>{
  const e=examples[cost], c=collectors[cost];
  const store=e.options.databases[0];
  const other={...store,name:"other-db",resourceId:"db-OTHER",id:"other",tagValue:"Other"};
  for (const databases of [[store,other],[other,store]]) {
    const options=c.config.parse({...e.options,trackConfiguration:true,databases});
    let denied=0;
    const data=await c.collect(options,{...e,history:{save(){}},async aws(service,operation,input){
      if (service==="ce") {
        denied++;
        throw new CollectionFailure("access_denied");
      }
      const r=await e.mock({service,operation,input});
      if (service==="rds") {
        const db=databases.find(d=>d.name===input.DBInstanceIdentifier);
        Object.assign(r.DBInstances[0],{DBInstanceIdentifier:db.name,DbiResourceId:db.resourceId,
          DBInstanceArn:"arn:aws:rds:"+e.region+":"+e.accountId+":db:"+db.name,
          TagList:db===store?[{Key:"Allocation",Value:db.tagValue}]:[]});
      }
      return r;
    }});
    assert.equal(denied,1);
    assert.deepEqual(data.charges,[]);
    const tool=await import("@hugr/aws-rds/decision/db_cost_optimizer");
    const answer=tool.answer.parse(tool.analyze(e.query,tool.source.parse(data)));
    assert.equal(answer.billing,"unavailable");
    assert.equal(answer.inventory,"partial");
    assert.deepEqual(answer.instances.map(i=>[i.id,i.rank,i.meanCpuBps]),[["other",null,null],["store",null,2000]]);
  }
});

test("RDS daily CPU means round half up once independently of hourly point order",async()=>{
  for (const reverse of [false,true]) {
    for (const [last,expected] of [[1.6199999999999999,150],[1.62,151],[1.6200000000000003,151]]) {
      const answer=await analyze(cost,r=>{
        if (!r.Datapoints) return;
        r.Datapoints.forEach((p,i)=>{p.Average=i===23?last:1.5;});
        if (reverse) r.Datapoints.reverse();
      });
      assert.equal(answer.instances[0].meanCpuBps,expected);
    }
  }
});

test("an absent RDS charge has no amount or rank even when billing coverage is complete",async()=>{
  const e=examples[cost], c=collectors[cost];
  const data=await c.collect(c.config.parse(e.options),{...e,aws:(service,operation,input)=>e.mock({service,operation,input})});
  const tool=await import("@hugr/aws-rds/decision/db_cost_optimizer");
  const report=tool.answer.parse(tool.analyze(e.query,tool.source.parse({...data,charges:[]})));
  const [row]=report.instances;
  assert.deepEqual([row.state,row.directMinor,row.rank],["no_charge",null,null]);
});
