import assert from 'node:assert/strict';
import test from 'node:test';
import {joinIssues} from './join-intent.mjs';
import {compileProjection} from '../planner/compose.mjs';

const cache='vercel/build_cache_health',files='vercel/artifact_storage_audit';
const make=(from,select)=>compileProjection({operation:'compose',from,select,limit:5}).saved;
const stages=(a,b)=>make([{as:'timing',source:cache,on:a},{as:'size',source:files,on:b}],
  {stage:'timing.rows[].stage',key:'size.rows[].key'});
const project=['project'];
const timing=['project','rows[].stage'],size=['project','rows[].key'];

test('global scope cannot identify rows across multiple repeated sources',()=>{
  const saved=make([
    {as:'queue',source:'aws-lambda/event_source_triage',on:['scope'],
      where:[{field:'rows[].beforeResidual',op:'eq',value:0}]},
    {as:'timing',source:cache,on:project},
    {as:'ticket',source:'sentry/incident_triage',on:['report']},
    {as:'replay',source:'sentry/replay_evidence_harvest',on:['example']},
  ],{worker:'queue.scope',seconds:'timing.rows[].deltaSeconds',rule:'ticket.incidents[].rule',error:'replay.checks[].error'});
  const snapshot=structuredClone(saved);
  const issues=joinIssues(saved,{question:'Cruze por worker. privateText'});
  assert.deepEqual(issues.map(i=>i.as),['queue','timing','ticket','replay']);
  assert.ok(issues.every(i=>i.code==='join_grain_mismatch'&&i.field&&i.hint));
  assert.doesNotMatch(JSON.stringify(issues),/privateText/);
  assert.deepEqual(saved,snapshot);
});

test('scalar context and deliberate within-project pairing keep their requested grain',()=>{
  const context=make([{as:'timing',source:cache,on:project},{as:'size',source:files,on:project}],
    {stage:'timing.rows[].stage',net:'size.netBytes'});
  assert.deepEqual(joinIssues(context),[]);
  const rows=stages(project,project);
  assert.equal(joinIssues(rows,{question:'For the selected project, match by stage.'}).length,2);
  assert.deepEqual(joinIssues(rows,{question:'Cruze todas as combinações por projeto.'}),[]);
  assert.deepEqual(joinIssues(rows,{question:'Join the two lists by project.'}),[]);
  assert.equal(joinIssues(rows,{question:'Do not join by project.'}).length,2);
  assert.equal(joinIssues(rows,{question:'Cruze por projeto e etapa.'}).length,2);
  assert.deepEqual(joinIssues(rows,{keys:{timing:project,[files]:project}}),[]);
});

test('compare ordered keys independently including source bindings and explicit scalar contexts',()=>{
  const q=stages(timing,size);
  assert.deepEqual(joinIssues(q),[]);
  assert.deepEqual(joinIssues(q,{keys:{[cache]:timing,size}}),[]);
  const reordered=stages(timing,size.toReversed());
  assert.ok(joinIssues(reordered).some(i=>i.code==='join_position_mismatch'));
  assert.deepEqual(joinIssues(reordered,{keys:{timing,size}}).map(i=>[i.code,i.as]),[['join_key_mismatch','size']]);
  const unused=joinIssues(q,{keys:{size:[]}});
  assert.equal(unused[0].code,'join_key_mismatch');
  assert.deepEqual(joinIssues(stages(['rows[].stage'],['rows[].key'])),[]);
  const context=make([{as:'timing',source:cache},{as:'size',source:files}],
    {stage:'timing.rows[].stage',net:'size.netBytes'});
  assert.deepEqual(joinIssues(context,{keys:{size:[]}}),[]);
  assert.equal(joinIssues(context,{keys:{size:project}})[0].code,'join_key_mismatch');
});

test('invalid or stale mappings cannot leak question text or map members',()=>{
  for(const keys of [null,[],{privateKey:[]},{size:['privateField']},{timing,[cache]:project}]){
    const issues=joinIssues(stages(timing,size),{keys,question:'privateQuestion'});
    assert.equal(issues[0].code,'invalid_join_expectation');
    assert.doesNotMatch(JSON.stringify(issues),/private/);
  }
});

test('incompatible units and disjoint domains fail even for type-compatible fields',()=>{
  const durationBytes=stages(['rows[].deltaSeconds'],['rows[].delta']);
  assert.equal(joinIssues(durationBytes)[0].code,'join_domain_mismatch');
  const swappedUnits=stages([...project,'rows[].deltaSeconds'],[...project,'rows[].delta']);
  assert.equal(joinIssues(swappedUnits)[0].position,2);
  const mixedCase=make([{as:'price',source:'stripe/price_migration_verifier',on:['currency']},
    {as:'paid',source:'commerce.order.fully_paid_face_value.v1',on:['currency']}],
    {expected:'price.items[].expectedMinor',paid:'paid.after'});
  assert.equal(joinIssues(mixedCase)[0].code,'join_domain_mismatch');
  const states=make([{as:'a',source:'sentry/incident_triage',on:['incidents[].reason']},
    {as:'b',source:'pagerduty/escalation_resolver',on:['transfers[].state']}],
    {ticket:'a.incidents[].incident',transfer:'b.transfers[].transfer'});
  assert.equal(joinIssues(states)[0].code,'join_domain_mismatch');
  const seconds=make([{as:'a',source:'stripe/balance_fund_flow_reconciliation',on:['intervals[].at']},
    {as:'b',source:'pagerduty/escalation_resolver',on:['transfers[].acknowledgedAt']}],
    {gap:'a.intervals[].differenceMinor',transfer:'b.transfers[].transfer'});
  assert.deepEqual(joinIssues(seconds),[]);
});
