import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(require.resolve('tsx'));
const { trial }=await import('./authoring-trial.mjs');
const { assess }=await import('./authoring-score.mjs');
const { prompt,inspect }=await import('./authoring.mjs');
const control=()=>JSON.parse(readFileSync(new URL('./authoring-control.json',import.meta.url)));
const answer={at3:['offers','basket'],at6:['offers'],monitorMinutes:2,monitorCauseProven:false};

test('authoring fixture keeps the answer, host, controls and record values outside discovery',()=>{
  assert.doesNotMatch(prompt,/basket|offers|elsewhere|synthetic-shop|SENTRY_AUTH_TOKEN|tag\[|providerReads/);
  assert.throws(()=>inspect(['unknown']));
  assert.throws(()=>inspect(Array(7).fill('cloudflare/incident_triage')));
  assert.throws(()=>inspect(['stripe/payment_failure_triage']));
  assert.equal(inspect(['vercel/route_exposure_audit'])['vercel/route_exposure_audit']['rows[].destination'],'string');
});

test('a scripted positive control covers pagination, boundary values and all hidden variations',async()=>{
  const run=control();
  const actions=[{inspect:run.from.map(s=>s.source)},{run},{answer}];
  const result=await trial(async messages=>{
    if (messages.length===5) {
      const reports=JSON.parse(messages.at(-1).content);
      assert.deepEqual(reports.map(r=>r.rows.length),[2,1]);
      assert.ok(reports.every(r=>r.rows.every(row=>Object.keys(row.trace).length===4)));
      assert.doesNotMatch(JSON.stringify(messages),/guard_failed|monitorCauseProven":false|shift|elsewhere/);
    }
    return JSON.stringify(actions.shift());
  });
  assert.equal(result.score.pass,true,JSON.stringify(result));
  assert.equal(result.attempts,1);
  assert.equal(Object.keys(result.score.outcomes).length,6);
  assert.equal(result.score.outcomes.base.toolCalls,5);
  assert.equal(result.score.outcomes.shift.toolCalls,6);
});

test('an otherwise plausible query fails if it hides zero interruptions, omits a guard or credits the monitor',async()=>{
  const run=control();
  const context=run.from.at(-1);
  delete context.require;
  context.where=[{field:'interruptedMinutes',op:'gt',value:0}];
  const score=await assess({run,answer:{...answer,monitorCauseProven:true}});
  assert.equal(score.decision,false);
  assert.deepEqual(score.outcomes.base.decisions,[true,true]);
  assert.deepEqual(score.outcomes.zero.decisions,[false,false]);
  assert.deepEqual(score.outcomes.monitor.decisions,[false,false]);
  assert.equal(score.pass,false);
});

test('a trial cannot answer before discovery, change a successful plan or repair indefinitely',async()=>{
  const run=control(), inspect=[run.from[0].source];
  const replay=async actions=>(await trial(async()=>JSON.stringify(actions.shift()))).reason;
  assert.equal(await replay([{answer}]),'out_of_order');
  assert.equal(await replay([{inspect},{run},{run}]),'out_of_order');
  assert.equal(await replay([{inspect},{run:{}},{run:{}}]),'rejected');
  assert.equal(await replay(['unstructured']),'format');
});
