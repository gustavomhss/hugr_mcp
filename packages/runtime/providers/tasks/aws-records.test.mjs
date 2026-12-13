import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { collectors } from "./aws-records.mjs";
import { tasks } from "./aws-records.examples.mjs";

const work = "aws-lambda/event_source_triage";
const allocation = "aws-lambda/function_health_snapshot";
const urls = "aws-lambda/function_url_exposure";
const volume = "aws-rds/db_event_log";
const cases = "aws-security-ext/detective_finding_groups";
const macie = "aws-security-ext/macie_finding_summary";
const guard = "aws-security/guardduty_finding_details";
const tickets = "aws-security/vulnerability_triage";

async function run(id,configure,respond) {
  const entry = collectors[id], fixture = tasks[id];
  const options = structuredClone(fixture.options);
  configure?.(options);
  let reads = 0;
  const io = {now:fixture.now};
  if (entry.kind !== "local") Object.assign(io,{
    region:"us-east-1",accountId:"123456789012",
    async aws(service,operation,input) {
      reads++;
      const data = await fixture.mock({service,operation,input});
      if (respond) respond(data,input);
      return data;
    },
  });
  const result = await entry.collect(entry.config.parse(options),io);
  assert.equal(reads === 0,entry.kind === "local");
  assert.deepEqual(entry.answer.parse(result),result);
  return result;
}
for (const [id,entry] of Object.entries(collectors)) {
  test(id+" synthetic operator task and typed schemas",async () => {
    z.toJSONSchema(entry.config,{io:"input"});
    z.toJSONSchema(entry.answer,{io:"output"});
    const answer = await run(id);
    for (const [path,value] of Object.entries(tasks[id].expected)) {
      assert.deepEqual(path.split(".").reduce((r,k) => r[k],answer),value,path);
    }
  });
  if (entry.kind !== "local") {
    test(id+" propagates provider failures",async () => {
      await assert.rejects(run(id,null,() => { throw Error("rate_limited"); }),/rate_limited/);
    });
  }
}

test("imported evidence cannot redirect AWS reads to a different host selection",async () => {
  for (const [id,change] of [
    [allocation,o => { o.deployment.version = "6"; }],
    [urls,o => { o.policies.functions[0].name = "other"; }],
    [volume,o => { o.records.name = "other"; }],
    [guard,o => { o.previous.detectorId = "other"; }],
  ]) {
    let read = false;
    await assert.rejects(run(id,change,() => { read = true; }),/Inconsistent/);
    assert.equal(read,false);
  }
});

test("balances require comparable units, partitions, boundaries and complete intervals",async () => {
  for (const [change,reason] of [[{unit:"events"},"unit"],[{partition:"second"},"partition"],
    [{start:1699996401},"gap"],[{start:1699996399},"overlap"],[{complete:false},"incomplete"]]) {
    const {rows:[r]} = await run(work,o => Object.assign(o.sources[0].after,change));
    assert.deepEqual(r.gaps,[reason]);
    assert.equal(r.boundaryDifference,null);
    if (reason === "incomplete") assert.equal(r.afterResidual,null);
  }
  const result = await run(work,o => { o.sources[0].after.completed++; });
  assert.equal(result.rows[0].afterResidual,-1);
});

test("allocation requested amount and time must match the version sample",async () => {
  const short = (r,input) => {
    assert.deepEqual(input,{FunctionName:"sample-worker",Qualifier:"5"});
    r.Status = "IN_PROGRESS";
    r.AllocatedProvisionedConcurrentExecutions = 15;
  };
  const r = await run(allocation,null,short);
  assert.equal(r.deficit,5);
  assert.equal(r.state,"persistent_deficit");
  assert.equal((await run(allocation,o => { o.graceSeconds = 361; },short)).state,"within_grace");
  assert.equal((await run(allocation,null,r => { r.Status = "FAILED"; })).state,"failed");
  await assert.rejects(run(allocation,o => { o.deployment.requested++; }));
  await assert.rejects(run(allocation,o => { o.deployment.sampledAt++; o.deployment.completedAt = 1700000000; }));
  await assert.rejects(run(allocation,o => { o.deployment.region = "us-west-2"; }));
  await assert.rejects(run(allocation,null,r => { delete r.AllocatedProvisionedConcurrentExecutions; }));
});

test("provider fixtures retain required fields even when the answer redacts them",async () => {
  await run(urls,null,r => {
    assert.match(r.FunctionUrl,/^https:\/\/[a-z0-9]+\.lambda-url\.us-east-1\.on\.aws\/$/);
    assert.ok(Date.parse(r.CreationTime) <= Date.parse(r.LastModifiedTime));
  });
  await run(guard,null,(r,input) => {
    for (const f of r.Findings) {
      assert.equal(f.Arn,`arn:aws:guardduty:${f.Region}:${f.AccountId}:detector/${input.DetectorId}/finding/${f.Id}`);
      assert.ok(Date.parse(f.CreatedAt) <= Date.parse(f.UpdatedAt));
      assert.equal(f.SchemaVersion,"2.0");
      assert.equal(f.Resource.ResourceType,"AccessKey");
      assert.equal(f.Type,"Recon:IAMUser/UserPermissions");
    }
  });
});

test("declarations retain supporting aliases without URLs or raw statements",async () => {
  const answer = await run(urls,o => {
    o.policies.functions[0].statements.push({id:"second",effect:"Allow",action:"function",applicability:"broad"});
    o.policies.functions[1].complete = false;
  },r => { r.FunctionUrl = "private-text"; });
  assert.equal(answer.rows[0].state,"pair");
  assert.deepEqual(answer.rows[0].functionAllows,["second"]);
  assert.equal(answer.rows[1].state,"incomplete");
  assert.doesNotMatch(JSON.stringify(answer),/private-text|sample-a/);
  const deny = await run(urls,o => { o.policies.functions[0].statements[0].effect = "Deny"; });
  assert.deepEqual(deny.rows[0].denies,["onlyUrl"]);
  assert.equal(deny.rows[0].state,"deny_present");
  await assert.rejects(run(urls,null,r => { r.FunctionArn += ":another"; }));
});

test("RDS provider counts and keyed export coverage stay separate",async () => {
  const raw = await run(volume,o => { delete o.records; },(r,input) => {
    assert.equal(input.SourceIdentifier,"orders-db");
    r.Events[0].Message = "private-text";
    if (!r.Marker) r.Events.push({...r.Events[0],Date:input.EndTime});
  });
  assert.equal(raw.apiRows,24);
  assert.equal(raw.basis,"provider_rows");
  assert.equal(raw.duplicates,null);
  assert.doesNotMatch(JSON.stringify(raw),/private-text/);
  const incomplete = await run(volume,o => { o.records.complete = false; });
  assert.equal(incomplete.delta,null);
  assert.equal(incomplete.categories[0].delta,null);
  const mismatch = await run(volume,o => { o.records.events.shift(); });
  assert.equal(mismatch.basis,"export_disagrees");
  assert.equal(mismatch.delta,null);
  await assert.rejects(run(volume,o => { o.records.events[0].id = "e1"; }));
  await assert.rejects(run(volume,null,r => { r.Marker = "next"; }));
  await assert.rejects(run(volume,null,r => { r.Events[0].SourceArn += "-other"; }));
});

test("reference type matters and mapping drift blocks comparison",async () => {
  const changed = await run(cases,o => { o.before.cases[1].complete = true; });
  assert.equal(changed.shared[0].state,"new_overlap");
  const repeat = await run(cases,o => { o.before.cases[1].refs[0].type = "finding"; });
  assert.equal(repeat.shared[0].state,"repeated");
  const none = await run(cases,o => { o.after.cases[1].refs = []; });
  assert.deepEqual(none.shared,[]);
  await assert.rejects(run(cases,o => { o.before.map = "mapB"; }));
});

test("Macie missing rows, missing severity and incomplete inventory preserve bounds",async () => {
  const incomplete = await run(macie,o => { o.complete = false; o.buckets[0].threshold = 2; });
  assert.equal(incomplete.buckets[0].state,"reached");
  assert.equal(incomplete.buckets[1].needsList,true);
  assert.equal(incomplete.buckets[1].maximum,null);
  const missing = await run(macie,null,r => { r.findings.pop(); });
  assert.deepEqual(missing.notReturned,["C"]);
  assert.deepEqual(missing.buckets[0].review,[{id:"C",missing:["record"]}]);
  const severity = await run(macie,null,r => { delete r.findings[2].severity; });
  assert.deepEqual(severity.buckets[0].review[0].missing,["bucket","severity"]);
  const low = await run(macie,null,r => { r.findings[2].severity.description = "Low"; });
  assert.equal(low.buckets[0].state,"below");
  await assert.rejects(run(macie,null,r => { r.findings[0].region = "us-west-2"; }));
  await assert.rejects(run(macie,null,r => { r.findings.push(r.findings[0]); }));
});

test("GuardDuty unknown prior severity differs from a new entry or missing current detail",async () => {
  const partial = await run(guard,o => { o.previous.findings[0].severity = null; },r => { r.Findings.pop(); });
  assert.deepEqual(partial.rows.map(r => r.state),["unknown_history","missing_current"]);
  const added = await run(guard,o => { o.previous.findings.shift(); },r => { r.Findings.reverse(); });
  assert.equal(added.rows[0].state,"new_above");
  const uncertain = await run(guard,o => { o.previous.findings.shift(); o.previous.complete = false; });
  assert.equal(uncertain.rows[0].state,"unknown_history");
  await assert.rejects(run(guard,null,r => { r.Findings[0].Id = "extra"; }));
  await assert.rejects(run(guard,null,r => { delete r.Findings[0].Arn; }));
  await assert.rejects(run(guard,null,r => { r.Findings[0].Arn = r.Findings[1].Arn; }));
  await assert.rejects(run(guard,null,r => { r.Findings[0].Arn = r.Findings[0].Arn.replace("detector/","detector/other"); }));
  await assert.rejects(run(guard,null,r => { r.Findings[0].AccountId = "123456789013"; }));
});

test("ticket selection resolves known exclusions and distinguishes an incomplete roster",async () => {
  const result = await run(tickets,o => {
    o.alerts.rows[0].severity = null;
    o.alerts.rows.push({...o.alerts.rows[0],id:"C",status:"CLOSED"});
    o.roster.complete = false;
  });
  assert.deepEqual(result.rows.map(r => r.state),["missing_data","roster_unknown","excluded"]);
  assert.deepEqual(result.rows[0].missing,["severity"]);
  assert.deepEqual(result.rows[2].mismatch,["status"]);
  const due = await run(tickets,o => { o.roster.rows[0].dueAt = 1700000000; });
  assert.equal(due.rows[0].state,"scheduled");
  await assert.rejects(run(tickets,o => { o.roster.rows.push(o.roster.rows[0]); }));
  await assert.rejects(run(tickets,o => { o.roster.scope = "other"; }));
});
