import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkCommand,caller } from "../../test/reviewed-operations.mjs";
import { collectBatch,replayBatch } from "../session.mjs";
import { collectors } from "./aws-records.mjs";
import { tasks } from "./aws-records.examples.mjs";

const work = "aws-lambda/event_source_triage";
const cases = "aws-security-ext/detective_finding_groups";
const tickets = "aws-security/vulnerability_triage";
const now = 1700000000;
const iso = t => new Date(t*1000).toISOString();
const connection = {accountId:"123456789012",region:"us-east-1"};
const caseA = "oi-000000000001", caseB = "oi-000000000002";
const finding = "oi-000000000003", group = "oi-000000000004";
function host(id,options,respond) {
  const calls = [];
  const config = {version:1,sources:[{id,connection,options:structuredClone(options)}]};
  const deps = {
    clock:()=>now*1000,
    env:{AWS_ACCESS_KEY_ID:"synthetic",AWS_SECRET_ACCESS_KEY:"fixture",HUGR_MCP_HISTORY_KEY:"b".repeat(64)},
    async run(command,args) {
      const [service,operation] = args;
      const input = JSON.parse(args.at(-1));
      calls.push({command,service,operation,input,region:args[args.indexOf("--region")+1]});
      checkCommand(id,service,operation);
      const response = service === "sts" ? caller(connection.accountId) : respond(input);
      return {stdout:JSON.stringify(response)};
    },
  };
  const batch = () => collectBatch(config,deps);
  const read = async (result) => {
    const tool = (result ?? await batch()).registry.get(collectors[id].name);
    const response = await tool.invoke({},new AbortController().signal);
    const value = response.structuredContent;
    assert.ok(Buffer.byteLength(JSON.stringify(value)) <= 20000);
    assert.doesNotMatch(JSON.stringify(value),/oi-[0-9a-f]{12}|arn:aws|private|123456789012/);
    assert.equal((await tool.invoke({opsItemId:caseA},new AbortController().signal)).isError,true);
    return value.findings;
  };
  return {calls,config,deps,batch,read,options:config.sources[0].options};
}
const totals = {opening:[10,9],admitted:[8,8],completed:[6,6],otherTerminal:[0,0],closing:[12,11]};
const ledger = {
  scope:"west",readLedger:{id:"Q",partition:"east",unit:"jobs",complete:true,end:"now",period:60,
    namespace:"private/Ledger",dimensions:[{Name:"Partition",Value:"private-id"}],
    metrics:{opening:"Open",admitted:"In",completed:"Done",otherTerminal:"Other",closing:"Close"}},
};
const end = now - now%60;
function metrics() {
  return {Messages:[],MetricDataResults:Object.entries(totals).flatMap(([key,values]) =>
    ["Sum","SampleCount"].map(stat => ({
      Id:key+"_"+stat,Label:"private",StatusCode:"Complete",Timestamps:[iso(end-60),iso(end-120)],
      Values:stat === "Sum" ? [...values].reverse() : [1,1],
    }))).reverse()};
}
test("CloudWatch ledger uses five independent Count series and validates both windows in one request",async()=>{
  const {read,calls,options} = host(work,ledger,metrics);
  const {kind,answer} = await read();
  assert.equal(kind,"direct");
  assert.deepEqual(answer.rows[0],{
    id:"Q",before:{partition:"east",unit:"jobs",complete:true,start:end-120,end:end-60,
      opening:10,admitted:8,completed:6,otherTerminal:0,closing:12},
    after:{partition:"east",unit:"jobs",complete:true,start:end-60,end,
      opening:9,admitted:8,completed:6,otherTerminal:0,closing:11},
    beforeResidual:0,afterResidual:0,boundaryDifference:3,combinedResidual:3,offsettingDifferences:false,
    identityCheck:"totals_only",carry:null,duplicateTerminalCount:null,duplicateTerminalExamples:[],gaps:[],
  });
  assert.deepEqual(calls,[
    {command:"aws",service:"sts",operation:"get-caller-identity",region:connection.region,input:{}},
    {command:"aws",service:"cloudwatch",operation:"get-metric-data",region:connection.region,input:{
      StartTime:iso(end-120),EndTime:iso(end),
      MetricDataQueries:Object.entries(ledger.readLedger.metrics).flatMap(([key,MetricName]) =>
        ["Sum","SampleCount"].map(Stat => ({Id:key+"_"+Stat,MetricStat:{
          Metric:{Namespace:"private/Ledger",MetricName,Dimensions:[{Name:"Partition",Value:"private-id"}]},
          Stat,Period:60,Unit:"Count",
        }}))),
    }},
  ]);
  options.readLedger.complete = false;
  assert.equal((await read()).answer.rows[0].boundaryDifference,null);
});

test("CloudWatch rejects missing, shifted, partial, duplicated, fragmented or ambiguous balances",async()=>{
  for (const change of [
    page => page.NextToken = "private",page => page.Messages.push({Code:"Warning"}),
    (_,r) => r.StatusCode = "PartialData",(_,r) => r.Id = "unknown",
    (page,r) => r.Id = page.MetricDataResults[1].Id,(_,r) => r.Values.pop(),
    (_,r) => r.Values[0] = 2,(_,r) => r.Timestamps[0] = r.Timestamps[1],
    (_,r) => r.Timestamps[0] = iso(end),(_,r) => r.Timestamps[0] = iso(end-60).replace(".000",".000001"),
    page => page.MetricDataResults[1].Values[1] = -1,
  ]) {
    const page = metrics();
    change(page,page.MetricDataResults[0]);
    await assert.rejects(host(work,ledger,()=>page).batch(),{code:"invalid_observation"});
  }
  const {batch,options,calls} = host(work,ledger,metrics);
  for (const invalid of [end+1,end+60,end-14*86400]) {
    options.readLedger.end = invalid;
    await assert.rejects(batch(),{code:"invalid_observation"});
  }
  options.readLedger.metrics.completed = "Open";
  await assert.rejects(batch(),{code:"invalid_config"});
  assert.ok(calls.every(c => c.service === "sts"));
});

function ops({OpsItemId},links=[],Version="2") {
  return {OpsItem:{OpsItemId,Version,Title:"private",Description:"private",
    OpsItemArn:"arn:aws:ssm:us-east-1:123456789012:opsitem/"+OpsItemId,
    CreatedTime:iso(now-3600),LastModifiedTime:iso(now-30),
    RelatedOpsItems:links.map(OpsItemId => ({OpsItemId})),
    OperationalData:{team:{Type:"String",Value:"private-team"},deadline:{Type:"SearchableString",Value:String(now-1)}},
  }};
}
const links = {scope:"west",map:"mapA",complete:true,
  cases:[{id:"A",opsItemId:caseA,complete:true},{id:"B",opsItemId:caseB,complete:true}],
  references:[{id:"X",type:"finding",opsItemId:finding},{id:"X",type:"group",opsItemId:group}]};
const compare = {readCaseLinks:links,before:{...connection,...tasks[cases].options.before}};

test("SSM case links use typed aliases, only read selected cases and preserve partial reference coverage",async()=>{
  const {read,calls,options} = host(cases,compare,input => ops(input,[finding,group]));
  const {kind,answer} = await read();
  assert.equal(kind,"hybrid");
  assert.deepEqual(answer.shared.map(r => [r.reference.type,r.state]),[
    ["finding","first_seen_history_uncertain"],["group","first_seen_history_uncertain"],
  ]);
  assert.deepEqual(calls.slice(1),[caseA,caseB].map(OpsItemId => ({
    command:"aws",service:"ssm",operation:"get-ops-item",input:{OpsItemId},region:connection.region,
  })));
  options.readCaseLinks.cases[1].complete = false;
  assert.deepEqual((await read()).answer.currentPartial,["B"]);
});

test("SSM encrypted baselines reject stale and inconsistent versions and rotate on changed link mappings",async t=>{
  const directory = await mkdtemp(join(tmpdir(),"aws-links-"));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  let at = now, version = "2", selected = [finding];
  const {config,deps,batch,options,read} = host(cases,{readCaseLinks:links,rememberReview:true},
    input => ops(input,input.OpsItemId === caseA ? selected : [finding,group],version));
  deps.clock = () => at*1000;
  await assert.rejects(batch(),{code:"history_required"});
  config.history = {directory,snapshotTtlSeconds:300};
  assert.deepEqual((await batch()).seeded,[cases]);
  await assert.rejects(batch(),{code:"history_clock"});
  at++;
  options.readCaseLinks.cases.reverse();
  options.readCaseLinks.references.reverse();
  selected = [group];
  await assert.rejects(batch(),{code:"invalid_observation"});
  version = "1";
  await assert.rejects(batch(),{code:"invalid_observation"});
  version = "3";
  const value = await read();
  assert.equal(value.kind,"direct");
  assert.equal(value.answer.shared[0].state,"new_overlap");
  assert.equal(value.answer.shared[0].reference.type,"group");
  assert.equal(value.answer.lost[0].state,"confirmed_loss");
  assert.equal(value.answer.lost[0].references[0].type,"finding");
  const replay = await replayBatch(config,{clock:deps.clock,env:{HUGR_MCP_HISTORY_KEY:deps.env.HUGR_MCP_HISTORY_KEY}});
  assert.deepEqual(await read(replay),value);
  at++;
  options.readCaseLinks.references[0].id = "Y";
  assert.deepEqual((await batch()).seeded,[cases]);
});

test("SSM refuses unknown, duplicate, truncated or missing administrative links",async()=>{
  for (const change of [
    r => r.RelatedOpsItems.push({OpsItemId:caseA}),r => r.RelatedOpsItems.push({OpsItemId:finding}),
    r => delete r.RelatedOpsItems,r => r.Version = "NaN",
  ]) {
    const {batch} = host(cases,compare,input => {
      const r = ops(input,[finding]); change(r.OpsItem); return r;
    });
    await assert.rejects(batch(),{code:"invalid_observation"});
  }
  const {batch,options,calls} = host(cases,compare,ops);
  options.readCaseLinks.references[0].opsItemId = caseB;
  await assert.rejects(batch(),{code:"invalid_config"});
  assert.equal(calls.length,0);
});

const assignments = {
  filters:tasks[tickets].options.filters,alerts:{...tasks[tickets].options.alerts,...connection},
  readAssignments:{scope:"west",map:"mapA",maxAlertAgeSeconds:60,ownerKey:"team",dueKey:"deadline",
    owners:[{id:"blue",value:"private-team"}],items:[{id:"A",opsItemId:caseA}]},
};
test("SSM assignment metadata joins an authorized snapshot without inferring missing records or assignment dates",async()=>{
  const page = ops({OpsItemId:caseA});
  const {read,calls} = host(tickets,assignments,()=>page);
  const {kind,answer} = await read();
  assert.equal(kind,"hybrid");
  assert.deepEqual(calls.slice(1),[{command:"aws",service:"ssm",operation:"get-ops-item",
    input:{OpsItemId:caseA},region:connection.region}]);
  assert.equal(answer.rosterComplete,false);
  assert.equal(answer.assignmentHistory,null);
  assert.deepEqual(answer.rows.map(r => [r.owner,r.dueAt,r.state,r.assignmentAt]),[
    ["blue",now-1,"overdue",undefined],[null,null,"roster_unknown",undefined],
  ]);
  const data = page.OpsItem.OperationalData;
  data.deadline.Value = String(now);
  assert.equal((await read()).answer.rows[0].state,"scheduled");
  data.deadline.Value = "-";
  assert.equal((await read()).answer.rows[0].state,"missing_deadline");
  data.team.Value = "-";
  assert.equal((await read()).answer.rows[0].state,"unassigned");
});
test("SSM rejects ambiguous owner data, invalid deadlines, stale alerts and unmatched selection before cross-scope reads",async()=>{
  for (const change of [
    data => delete data.team,data => data.team.Value = "unknown",data => data.deadline.Value = "0001",
    data => data.team.Type = "Json",data => data.deadline.Value = "4102444800",
  ]) {
    const page = ops({OpsItemId:caseA});
    change(page.OpsItem.OperationalData);
    await assert.rejects(host(tickets,assignments,()=>page).batch(),{code:"invalid_observation"});
  }
  for (const change of [
    o => o.alerts.region = "us-west-2",o => o.alerts.map = "other",o => o.alerts.at--,
    o => o.alerts.at = now+1,o => o.readAssignments.items[0].id = "XX",
  ]) {
    const {batch,calls,options} = host(tickets,assignments,ops);
    change(options);
    await assert.rejects(batch(),{code:"invalid_observation"});
    assert.ok(calls.every(c => c.service === "sts"));
  }
});
for (const [id,options] of [[tickets,assignments],[cases,compare]]) {
  test(id+" SSM refuses wrong account, region, identity, chronology, continuation and permission failures",async()=>{
    for (const change of [
      p => p.NextToken = "private",p => p.OpsItem.OpsItemId = caseB,
      p => p.OpsItem.OpsItemArn = p.OpsItem.OpsItemArn.replace("us-east-1","us-west-2"),
      p => p.OpsItem.OpsItemArn = p.OpsItem.OpsItemArn.replace(connection.accountId,"987654321012"),
      p => p.OpsItem.LastModifiedTime = iso(now+1),p => p.OpsItem.CreatedTime = iso(now-1),
    ]) {
      const {batch} = host(id,options,input => {const p = ops(input); change(p); return p;});
      await assert.rejects(batch(),{code:"invalid_observation"});
    }
    const {batch} = host(id,options,()=>{throw Object.assign(Error("private"),{stderr:"AccessDenied private"});});
    await assert.rejects(batch(),{code:"access_denied",message:"access_denied"});
  });
}

test("the largest selected SSM reviews retain every link and owner within the observation cap",async()=>{
  const id = i => "alias"+String(i).padStart(19,"0");
  const item = i => "oi-"+String(i).padStart(12,"0");
  const rows = Array.from({length:24},(_,i) => ({id:id(i),opsItemId:item(i)}));
  const references = rows.slice(6,12).map(row => ({...row,type:"finding"}));
  const options = {readCaseLinks:{...links,references,cases:rows.slice(0,5).map(r => ({...r,complete:true}))},
    before:{...compare.before,cases:rows.slice(0,5).map(({id}) => ({id,complete:false,refs:[]}))}};
  const result = await host(cases,options,input => ops(input,references.map(r => r.opsItemId))).read();
  assert.equal(result.answer.shared.length,60);
  const many = host(tickets,{
    ...assignments,alerts:{...assignments.alerts,rows:rows.map(({id}) => ({...assignments.alerts.rows[0],id}))},
    readAssignments:{...assignments.readAssignments,items:rows,owners:[{id:id(100),value:"private-team"}]},
  },ops);
  const roster = (await many.read()).answer;
  assert.equal(roster.rows.length,24);
  assert.ok(roster.rows.every(r => r.owner === id(100)));
  assert.equal(roster.rosterComplete,true);
  assert.equal(many.calls.length,25);
});
