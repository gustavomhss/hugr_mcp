import test from "node:test";
import assert from "node:assert/strict";
import { collectors } from "./pagerduty.mjs";
import { tasks } from "./pagerduty.examples.mjs";
import { collectors as aws } from "./aws-records.mjs";
import { tasks as records } from "./aws-records.examples.mjs";

async function run(name, edit) {
  const key = "pagerduty/" + name;
  const entry = collectors[key], {now, mock, options} = tasks[key];
  const config = structuredClone(options);
  edit(config, now);
  const value = await entry.collect(entry.config.parse(config), {now, get: (path, query) => mock({path, query})});
  assert.deepEqual(entry.answer.parse(value), value);
  return value;
}

test("opening graph sensitivity includes currently absent services, ties and only their latest deployments", async () => {
  const review = (opening, coverage = "complete") => run("deployment_rca", (o, now) => {
    const openedAt = now - 3600;
    if (opening) o.openingDependencies = { incident:o.incident, service:"A", openedAt, coverage:opening, targets:["B"] };
    o.deployments = {coverage, records:[
      ["A",5], ["B",5], ["C",7], ["D",4], ["D",2], ["D",2], ["E",0], ["D",1],
    ].map(([service, age],i) => ({service, at:openedAt-age, change:"d"+i, environment:i===7?"test":"production"})).reverse()};
  });
  const current = await review();
  assert.deepEqual(current.recency, { latestConfirmedInScope:["d0"], couldTie:["d1"], couldLead:["d4","d5"],
    conclusion:"needs_opening_links" });
  assert.deepEqual((await review("partial")).recency, { latestConfirmedInScope:["d0","d1"], couldTie:[], couldLead:["d4","d5"],
    conclusion:"needs_opening_links" });
  assert.deepEqual((await review("complete")).recency, { latestConfirmedInScope:["d0","d1"], couldTie:[], couldLead:[],
    conclusion:"settled" });
  assert.equal((await review("complete","partial")).recency.conclusion, "partial_records");
  assert.equal((await run("deployment_rca", o => {o.deployments.records = [];})).recency.conclusion, "none_in_window");
  assert.equal(collectors["pagerduty/deployment_rca"].answer.safeParse({...current,recency:{...current.recency,extra:true}}).success,false);
});

test("late incomplete receipts bound the worst commitment delay without counting duplicate misses", async () => {
  const result = await run("status_post_ready", (o, now) => {
    o.publications.cutoff = now - 10;
    o.schedule.commitments = [
      ["one","A",30], ["one","B",120], ["one","C",50], ["two","A",25], ["two","D",10], ["three","Z",300],
    ].map(([commitment,channel,age]) => ({commitment,channel,due:now-age}));
    o.publications.channels = ["A","C"].map(channel => ({channel,coverage:"complete"}));
    o.publications.records = [["B",15], ["B",30], ["C",20], ["A",9]].map(([channel,age]) =>
      ({incident:o.incident,commitment:"one",channel,at:now-age}));
  });
  assert.deepEqual(result.commitmentDelays, [
    {commitment:"one", minimumSeconds:30, maximumSeconds:90, overdue:["A"],verify:["B"]},
    {commitment:"two", minimumSeconds:15, maximumSeconds:15, overdue:["A"],verify:[]},
    {commitment:"three", minimumSeconds:0, maximumSeconds:290, overdue:[],verify:["Z"]},
  ]);
  assert.deepEqual(result.nextVerificationChannels, ["D"]);
});

test("only uninterrupted identical reports extend a failure episode, with recurrence separately witnessed", async () => {
  const read = gap => run("workflow_finder", o => {
    const step = o.before.steps[0];
    const report = (at,result) => ({workflow:o.before.workflow,at,steps:[{...step,result}]});
    const interruption = report(4,"fail");
    if (gap === "absent") interruption.steps = [];
    if (gap === "version") interruption.steps[0].version = "v2";
    if (gap === "unknown") interruption.steps[0].result = "unknown";
    o.earlier = [report(1,"fail"),report(2,"pass"),report(3,"fail"),interruption];
    o.before = report(5,"fail");
    o.after = report(6,"fail");
  });
  const expected = {step:"A",runStartAt:5,runLength:2,lastPassAt:2,onset:"after_gap",failedBeforePass:true};
  for (const gap of ["absent","version","unknown"]) {
    const result = await read(gap);
    assert.deepEqual(result.failureEpisodes,[expected]);
    assert.deepEqual(result.regressions,[]);
  }
  assert.deepEqual((await read()).failureEpisodes,[{...expected,runStartAt:3,runLength:4,onset:"after_pass"}]);
});

test("selected threshold curve respects restricted and shared records and incomplete rosters", async () => {
  const key = "aws-security-ext/macie_finding_summary", entry = aws[key], fixture = records[key];
  const review = async complete => {
    const options = structuredClone(fixture.options);
    options.complete = complete;
    options.buckets = [2,1,2,1].map((threshold,i) => ({id:"ABCD"[i],name:"sample-" + i, threshold}));
    options.selected = Array.from("ABCDE",id => ({id,findingId:id}));
    const value = await entry.collect(entry.config.parse(options), {
      region:"us-east-1", accountId:"123456789012", now:fixture.now,
      async aws(service,operation,input) {
        assert.deepEqual([service,operation,input], ["macie2","get-findings",{findingIds:[..."ABCDE"]}]);
        const data = await fixture.mock({service,operation,input});
        const [a,b,c,d] = data.findings;
        // Two A-only candidates, a single shared one, one confirmed D and a low record.
        for (const row of [a,b]) {
          row.resourcesAffected = {s3Bucket:{name:"sample-0"}};
          delete row.severity;
        }
        c.resourcesAffected = {};
        d.resourcesAffected = {s3Bucket:{name:"sample-3"}};
        data.findings[4].severity.description = "Low";
        return data;
      },
    });
    return entry.answer.parse(value);
  };
  const result = await review(true);
  assert.deepEqual(result.selectedThresholds, { reached:1, possible:3, minimumResolutions:[
    {additional:1,records:1},{additional:2,records:3},
  ] });
  assert.equal(result.simultaneousMaximum,3);
  const partial = await review(false);
  assert.equal(partial.simultaneousMaximum,null);
  assert.deepEqual(partial.selectedThresholds,result.selectedThresholds);
});

test("the observation envelope fits 32 new failures, 32 removed steps and six uncertain checkpoints", async () => {
  const { bindTask } = await import("./bind.mjs");
  const id = "pagerduty/workflow_finder";
  const answer = await run("workflow_finder", (o, now) => {
    const report = (at, result, prefix = "X") => ({
      at, workflow:"W".repeat(32),
      steps:Array.from({length:32}, (_, i) => ({
        step:prefix.repeat(30)+String(i).padStart(2,"0"), criterion:"elapsed", version:"v1", parameters:[], result,
      })),
    });
    o.before = report(now-1,"unknown","Y");
    o.after = report(now,"fail");
    o.earlier = Array.from({length:6}, (_,i) => report(now-7+i, i ? "unknown" : "pass"));
  });
  const tool = bindTask(id, collectors[id], {answer, kind:"local", query:{}, sourceSha256:"a".repeat(64)});
  const reply = await tool.invoke({},new AbortController().signal);
  assert.deepEqual(reply.structuredContent.findings.answer,answer);
  assert.equal(answer.failureEpisodes.length,32);
  assert.equal(answer.comparison.length,64);
});
