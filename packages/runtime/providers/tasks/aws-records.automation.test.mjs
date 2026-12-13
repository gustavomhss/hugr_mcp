import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./aws-records.mjs";
import { tasks } from "./aws-records.examples.mjs";
import { Bootstrap } from "../history.mjs";

const work = "aws-lambda/event_source_triage";
const allocation = "aws-lambda/function_health_snapshot";
const urls = "aws-lambda/function_url_exposure";
const volume = "aws-rds/db_event_log";
const cases = "aws-security-ext/detective_finding_groups";
const guard = "aws-security/guardduty_finding_details";
const tickets = "aws-security/vulnerability_triage";
const now = 1700000000;
const scope = {accountId:"123456789012",region:"us-east-1"};
function setup(id,options) {
  const c = collectors[id];
  const io = {now,...scope,aws:(service,operation,input) => tasks[id].mock({service,operation,input})};
  const run = async () => c.answer.parse(await c.collect(c.config.parse(options),io));
  return {io,run,c};
}

test("job transitions derive counts from unordered rows and reject duplicate terminals and wrong windows",async()=>{
  const before = {opening:0,closing:0,start:10,end:20,complete:true,events:[
    {job:"A",kind:"completed",at:15},{job:"A",kind:"admitted",at:10},
  ]};
  const after = {opening:1,closing:0,start:20,end:30,complete:false,events:[{job:"B",kind:"otherTerminal",at:20}]};
  const {run} = setup(work,{scope:"west",sources:[{id:"Q",unit:"jobs",partition:"first",before,after}]});
  const [row] = (await run()).rows;
  assert.equal(row.beforeResidual,0);
  assert.equal(row.before.completed,1);
  assert.equal(row.after.otherTerminal,1);
  assert.equal(row.boundaryDifference,null);
  before.events.push({job:"A",kind:"otherTerminal",at:13});
  await assert.rejects(run());
  before.events.pop();
  before.events[0].at = 20;
  await assert.rejects(run());
});

for (const id of [allocation,cases,guard]) {
  test(id+" seeds one validated checkpoint, scopes it, then compares only a later observation",async()=>{
    const options = structuredClone(tasks[id].options);
    if (id === allocation) {
      options.trackAllocation = true;
      for (const k of ["sampledAt","requested","allocated"]) delete options.deployment[k];
    } else if (id === cases) {
      options.rememberReview = true;
      options.after = options.before;
      delete options.before;
    } else {
      options.trackReview = true;
      delete options.previous;
    }
    const {io,run,c} = setup(id,options);
    assert.equal(c.historyKey(tasks[id].options),null);
    const key = c.historyKey(options);
    assert.ok(key);
    await assert.rejects(run());
    let saved;
    io.history = {previous:null,save(value){saved = {value,at:io.now};},bootstrap(){throw new Bootstrap();}};
    const aws = io.aws;
    if (id !== cases) io.aws = async (...args) => {
      const r = await aws(...args);
      if (id === allocation) r.AllocatedProvisionedConcurrentExecutions = 12;
      else {r.Findings.pop(); r.Findings[0].Severity = 6;}
      return r;
    };
    await assert.rejects(run(),Bootstrap);
    assert.ok(saved);
    assert.doesNotMatch(JSON.stringify(saved),/alertA|sample-worker|123456789012/);
    if (id === guard) {
      for (const {findingId} of options.selected) assert.equal(JSON.stringify(saved).includes(findingId),false);
    }
    io.history.previous = saved;
    saved = undefined;
    io.aws = aws;
    await assert.rejects(run());
    assert.equal(saved,undefined);
    io.now++;
    if (id === cases) options.after = structuredClone(tasks[id].options.after);
    if (id === guard) {
      options.selected.reverse();
      assert.deepEqual((await run()).rows.map(r=>r.state),["temporal_conflict","unknown_history"]);
      io.aws = async (...args) => {
        const r = await aws(...args);
        r.Findings.forEach(f => { f.UpdatedAt = new Date(io.now*1000).toISOString(); });
        return r;
      };
    }
    assert.deepEqual(c.historyKey(options),key);
    const answer = await run();
    assert.ok(saved);
    if (id === allocation) {
      assert.equal(answer.priorAllocated,12);
      assert.equal(answer.sampledAt,now);
      io.history.previous.value.requested++;
      const reset = await run();
      assert.equal(reset.state,"request_changed");
      assert.equal(reset.previousRequested,21);
      assert.deepEqual(saved.value,{requested:20,allocated:20});
      options.deployment.completedAt++;
    } else if (id === cases) {
      assert.equal(answer.shared[0].state,"first_seen_history_uncertain");
      options.after.map = "other";
      await assert.rejects(run());
    } else {
      assert.equal(answer.priorComplete,false);
      assert.deepEqual(answer.rows.map(r => r.state),["crossed_up","unknown_history"]);
      options.selected[0].findingId = "other";
    }
    assert.notDeepEqual(c.historyKey(options),key);
  });
}

test("GuardDuty rejects a malformed first read before seeding",async()=>{
  const {previous,...options} = tasks[guard].options;
  const {io,run} = setup(guard,{...options,trackReview:true});
  const aws = io.aws;
  let writes = 0;
  io.history = {save(){writes++;}};
  io.aws = async (...args) => {
    const r = await aws(...args);
    r.Findings[0].Region = "us-west-2";
    return r;
  };
  await assert.rejects(run(),/Inconsistent/);
  assert.equal(writes,0);
});

test("Lambda reads only selected declarations, preserving unknown restrictions, denies and ARN checks",async()=>{
  const options = {readPolicies:true,functions:[{id:"A",name:"sample-a"}]};
  const {io,run,c} = setup(urls,options);
  assert.equal(c.kindFor(options),"direct");
  const Resource = "arn:aws:lambda:us-east-1:123456789012:function:sample-a";
  const base = {Resource,Principal:"*",Effect:"Allow",Action:"lambda:InvokeFunctionUrl",Sid:"private"};
  const Statement = [
    {...base,Condition:{StringEquals:{"lambda:FunctionUrlAuthType":"NONE"}}},
    {...base,Sid:"another",Action:"lambda:InvokeFunction",Condition:{Bool:{"lambda:InvokedViaFunctionUrl":"true"}}},
  ];
  const calls = [];
  io.aws = async (service,operation,input) => {
    assert.equal(service,"lambda");
    assert.deepEqual(input,{FunctionName:"sample-a"});
    calls.push(operation);
    if (operation === "get-policy") return {Policy:JSON.stringify({Version:"2012-10-17",Statement})};
    return tasks[urls].mock({service,operation,input});
  };
  const result = await run();
  assert.deepEqual(calls,["get-policy","get-function-url-config"]);
  assert.equal(result.rows[0].state,"pair");
  assert.deepEqual(result.rows[0].functionAllows,["s2"]);
  assert.doesNotMatch(JSON.stringify(result),/private|sample-a|arn:/);
  Statement[1].Effect = "Deny";
  assert.equal((await run()).rows[0].state,"deny_present");
  Statement[1].Condition = {Bool:{"lambda:InvokedViaFunctionUrl":"false"}};
  assert.equal((await run()).rows[0].state,"incomplete");
  Statement[1].Resource += ":other";
  await assert.rejects(run());
  assert.equal(c.config.safeParse({readPolicies:true,functions:Array.from({length:5},(_,i)=>({id:"f"+i,name:"fn"+i}))}).success,false);
});

test("RDS derives adjacent windows, reconciles envelope IDs and rejects mismatched scope or odd widths",async()=>{
  const {id,name,records:{events,...records}} = tasks[volume].options;
  const direct = await setup(volume,{id,name,end:"now",seconds:3600}).run();
  assert.equal(direct.end,now);
  assert.equal(direct.basis,"provider_rows");
  const arn = "arn:aws:rds:us-east-1:123456789012:db:orders-db";
  records.eventBridge = events.map(row => ({
    version:"0",time:new Date(row.atMs).toISOString(),
    id:"68f6e973-1a0c-d37b-f2f2-"+row.id.slice(1).padStart(12,"0"),source:"aws.rds",
    "detail-type":"RDS DB Instance Event",region:scope.region,account:scope.accountId,resources:[arn],
    detail:{SourceIdentifier:name,SourceType:"DB_INSTANCE",SourceArn:arn,Message:"private",EventID:"same",
      Date:new Date(row.atMs).toISOString(),EventCategories:[row.category]},
  }));
  const {run} = setup(volume,{id,name,records});
  const result = await run();
  assert.equal(result.basis,"distinct_keys");
  assert.equal(result.duplicates,1);
  assert.equal(result.delta,4);
  records.start++;
  await assert.rejects(run());
  records.start--;
  records.eventBridge[0].resources = [arn+"x"];
  await assert.rejects(run());
});

test("latest complete ticket snapshots overwrite assignments, reject ambiguous times and respect coverage",async()=>{
  const options = structuredClone(tasks[tickets].options);
  const {rows,...roster} = options.roster;
  options.roster = {...roster,complete:false,changes:[
    {...rows[0],at:roster.at,owner:null},{...rows[0],at:roster.at-1},
  ]};
  const {run} = setup(tickets,options);
  assert.deepEqual((await run()).rows.map(r=>r.state),["unassigned","roster_unknown"]);
  options.roster.changes[1].at = roster.at;
  await assert.rejects(run());
  options.roster.changes[1].at++;
  await assert.rejects(run());
});

async function trackedHost(t,id,options,clock,observe) {
  const {mkdtemp,rm} = await import("node:fs/promises");
  const {tmpdir} = await import("node:os");
  const {join} = await import("node:path");
  const directory = await mkdtemp(join(tmpdir(),"records-history-"));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const config = {version:1,history:{directory,snapshotTtlSeconds:300},sources:[
    {id,connection:scope,options},
  ]};

  const deps = {
    env:{AWS_ACCESS_KEY_ID:"synthetic",AWS_SECRET_ACCESS_KEY:"fixture",HUGR_MCP_HISTORY_KEY:"a".repeat(64)},
    clock:()=>clock()*1000,
    async run(_,args) {
      const [service,operation] = args;
      if (service === "sts") return {stdout:JSON.stringify({
        Account: scope.accountId, UserId: "AIDAEXAMPLE1234567890", Arn: "arn:aws:iam::123456789012:user/example",
      })};
      const result = await tasks[id].mock({service,operation,input:JSON.parse(args.at(-1))});
      observe(result);
      return {stdout:JSON.stringify(result)};
    },
  };
  return {config,deps};
}

test("host persists only a selected GuardDuty review and replays its comparison without new reads",async t=>{
  const {collectBatch,replayBatch} = await import("../session.mjs");
  const {previous,...options} = tasks[guard].options;
  let at = now, reads = 0;
  const {config,deps} = await trackedHost(t,guard,{...options,trackReview:true},()=>at,result=>{
    if (!reads++) result.Findings[0].Severity = 6;
    else result.Findings[0].UpdatedAt = new Date(at*1000).toISOString();
  });
  assert.deepEqual((await collectBatch(config,deps)).seeded,[guard]);
  at++;
  const live = await collectBatch(config,deps);
  const saved = await replayBatch(config,{env:{HUGR_MCP_HISTORY_KEY:deps.env.HUGR_MCP_HISTORY_KEY},clock:deps.clock});
  for (const {registry} of [live,saved]) {
    const tool = registry.get(collectors[guard].name);
    const {findings} = (await tool.invoke({},new AbortController().signal)).structuredContent;
    assert.equal(findings.kind,"direct");
    assert.equal(findings.answer.rows[0].state,"crossed_up");
  }
  assert.equal(reads,2);
  at++;
  config.sources[0].options.detectorId = "another";
  assert.deepEqual((await collectBatch(config,deps)).seeded,[guard]);
});

test("tracked allocation replays a request reset and compares the next sample to the new baseline",async t=>{
  const {collectBatch,replayBatch} = await import("../session.mjs");
  const options = structuredClone(tasks[allocation].options);
  options.trackAllocation = true;
  for (const key of ["sampledAt","requested","allocated"]) delete options.deployment[key];
  const samples = [[20,15],[30,25],[30,28],[30,30]];
  let at = now;
  const {config,deps} = await trackedHost(t,allocation,options,()=>at,result=>{
    [result.RequestedProvisionedConcurrentExecutions,result.AllocatedProvisionedConcurrentExecutions] = samples.shift();
    if (samples.length) result.Status = "IN_PROGRESS";
  });
  async function answer({registry}) {
    const tool = registry.get(collectors[allocation].name);
    return (await tool.invoke({},new AbortController().signal)).structuredContent.findings.answer;
  }
  assert.deepEqual((await collectBatch(config,deps)).seeded,[allocation]);
  at++;
  const reset = await answer(await collectBatch(config,deps));
  assert.equal(reset.state,"request_changed");
  assert.equal(reset.previousRequested,20);
  assert.equal(reset.requested,30);
  assert.equal(reset.deficit,5);
  assert.deepEqual(await answer(await replayBatch(config,{
    env:{HUGR_MCP_HISTORY_KEY:deps.env.HUGR_MCP_HISTORY_KEY},clock:deps.clock,
  })),reset);
  at++;
  const next = await answer(await collectBatch(config,deps));
  assert.equal(next.state,"persistent_deficit");
  assert.equal(next.priorAllocated,25);
  assert.equal(next.sampledAt,now+1);
  assert.equal(next.deficit,2);
  at++;
  assert.equal((await answer(await collectBatch(config,deps))).state,"ready");
  assert.equal(samples.length,0);
});
