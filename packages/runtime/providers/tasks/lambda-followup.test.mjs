import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./aws-records.mjs";
import { tasks } from "./aws-records.examples.mjs";

const work="aws-lambda/event_source_triage",allocation="aws-lambda/function_health_snapshot";
async function run(id,options,io={}) {
  const entry=collectors[id];
  return entry.answer.parse(await entry.collect(entry.config.parse(options),{now:tasks[id].now,...io}));
}

test("balanced ledgers can require more distinct jobs at handoff than either snapshot contains",async()=>{
  const check=async(job,complete=true)=>{
    const {rows:[row]}=await run(work,{scope:"west",sources:[{id:"q",unit:"jobs",partition:"one",
      before:{opening:0,closing:1,start:10,end:20,complete:true,events:[{job:"A",kind:"admitted",at:11}]},
      after:{opening:1,closing:0,start:20,end:30,complete,events:[{job,kind:"completed",at:20}]},
    }]});
    return row;
  };
  const mismatch=await check("B");
  assert.equal(mismatch.combinedResidual,0);
  assert.deepEqual(mismatch.carry,{liveAdmissions:1,inheritedTerminals:1,matched:0,minimum:2,missingClosing:1,missingOpening:1});
  assert.deepEqual((await check("A")).carry,{liveAdmissions:1,inheritedTerminals:1,matched:1,minimum:1,missingClosing:0,missingOpening:0});
  assert.equal((await check("B",false)).carry,null);
});

test("signed residuals include the boundary once and expose hidden cancellation",async()=>{
  const options=structuredClone(tasks[work].options);
  options.sources[0].before.opening-=3;
  const {rows:[row]}=await run(work,options);
  assert.deepEqual([row.beforeResidual,row.boundaryDifference,row.afterResidual,row.combinedResidual,row.offsettingDifferences],
    [-3,3,0,0,true]);
  assert.equal(row.carry,null);
  options.sources[0].after.start++;
  const {rows:[gap]}=await run(work,options);
  assert.equal(gap.combinedResidual,null);
  assert.equal(gap.offsettingDifferences,null);
});

test("allocation distinguishes exact deadline evidence from two-point catch-up scenarios",async()=>{
  const review=async(graceSeconds,allocated,status="IN_PROGRESS",prior=15,requested=20)=>{
    const o=structuredClone(tasks[allocation].options);
    Object.assign(o.deployment,{requested,allocated:prior});
    const {accountId,region}=o.deployment;
    return run(allocation,{...o,graceSeconds},{accountId,region,aws:async()=>({
      Status:status,RequestedProvisionedConcurrentExecutions:requested,AllocatedProvisionedConcurrentExecutions:allocated,
    })});
  };
  assert.deepEqual((await review(420,19)).followup,{priorDeficit:5,allocationChange:4,
    sampleSeconds:240,pace:"meets",deficitAtDeadline:null,postGraceDeficits:0});
  assert.equal((await review(419,19)).followup.pace,"short");
  assert.equal((await review(420,19,"FAILED")).followup.pace,null);
  assert.equal((await review(360,18)).followup.deficitAtDeadline,2);
  assert.equal((await review(300,18)).followup.deficitAtDeadline,null);
  const both=await review(120,18);
  assert.equal(both.followup.deficitAtDeadline,5);
  assert.equal(both.followup.postGraceDeficits,2);
  assert.equal((await review(86400,999999999999,"IN_PROGRESS",0,1e12)).followup.pace,"meets");
});

test("changed requests do not inherit a pace or a prior deadline observation",async()=>{
  const o=structuredClone(tasks[allocation].options);
  const {accountId,region,sampledAt:at,allocated,requested,...deployment}=o.deployment;
  const saved=[];
  const result=await run(allocation,{...o,trackAllocation:true,deployment:{...deployment,accountId,region}},{
    accountId,region,history:{previous:{at,value:{allocated,requested:requested+1}},save:v=>saved.push(v)},
    aws:async()=>({Status:"IN_PROGRESS",RequestedProvisionedConcurrentExecutions:requested,
      AllocatedProvisionedConcurrentExecutions:allocated}),
  });
  assert.equal(result.state,"request_changed");
  assert.equal(result.followup,null);
  assert.deepEqual(saved,[{allocated,requested}]);
});

test("the full 20-ledger response fits even with long aliases, large values and opposing residuals",async()=>{
  const alias="a".repeat(24);
  const before={start:4000000000,end:4000000001,complete:true,opening:1e12,closing:1e12,
    events:[{job:alias,at:4000000000,kind:"admitted"}]};
  const after={...before,start:before.end,end:before.end+1,opening:1e12-1,events:[
    {job:"b".repeat(24),at:before.end,kind:"completed"},
  ]};
  const sources=Array.from({length:20},(_,i)=>({id:String(i).padStart(24,"q"),partition:alias,unit:alias,before,after}));
  const result=await run(work,{scope:alias,sources},{now:after.end});
  assert.ok(Buffer.byteLength(JSON.stringify(result))<19500);
  assert.ok(result.rows.every(row=>row.offsettingDifferences && row.carry.minimum===2));
});
