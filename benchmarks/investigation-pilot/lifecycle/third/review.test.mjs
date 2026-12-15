import assert from 'node:assert/strict';
import {test} from 'node:test';
import {reference,validate} from './controls.mjs';
import {expected} from './oracle.mjs';
import {inspect} from './review.mjs';
import {read} from '../evaluate.mjs';
import {execute,artifact} from '../engine.mjs';
import {fields} from '../contract.mjs';
import {brief} from '../second/prompts.mjs';
import {semanticReview} from '../../../../packages/runtime/providers/pilot/host/semantic.mjs';
import {compileProjection} from '../../../../packages/runtime/providers/pilot/planner/compose.mjs';
import {parseDeclaration} from '../../../../packages/runtime/providers/pilot/host/declaration.mjs';

test('the third trial matches the raw oracle on all 60 operator controls',async()=>{
  assert.equal(expected('backlog',1,'visible').decision.total,608);
  assert.equal(expected('appeals',4,'visible').decision.total,4887);
  // Two artifacts at exactly +64 fall outside the strict growth predicate.
  assert.equal(expected('backlog',0,'stress').rows.length,10);
  const capped=reference('backlog',0);
  capped.join.maxRows=9;
  const overflow=await execute('hugr','backlog',0,'stress',JSON.stringify(capped));
  assert.equal(overflow.output.status,'withheld');
  assert.deepEqual(overflow.receipt.summary.gaps,['join.max_rows']);
  await validate();
});

test('prior false zeros trigger an aggregate warning, including the original wrong grain',()=>{
  const dir=new URL('../second/sessions/',import.meta.url);
  for(const [stage,i] of [['create',0],['policy',2],['output',4]]){
    const original=read('hugr-pipeline-'+stage,dir);
    const query=parseDeclaration(artifact('hugr',original.attempts.at(-1).text));
    const {saved}=compileProjection(query,{inferOutput:true});
    assert.equal(saved.digest,original.result.digest);
    const review=semanticReview(saved,{question:brief('pipeline',i,fields('pipeline',i))});
    assert.equal(review.blocked,false);
    assert.ok(review.issues.some(x=>x.code==='unrequested_identity_check'));
    if(i===0)assert.equal(review.issues.filter(x=>x.code==='join_grain_mismatch').length,4);
  }
});

test('a single unsupported row condition has a measurable effect, with no new reads',async()=>{
  const query=reference('backlog',0);
  query.from[0].where.push({field:'rows[].identityCheck',op:'eq',value:'checked'});
  const result=await execute('hugr','backlog',0,'visible',JSON.stringify(query));
  assert.equal(result.receipt.summary.providerReads,0);
  assert.deepEqual(result.output,{status:'reported',pages:[]});
  const review=inspect('hugr','backlog',0,result);
  assert.deepEqual(review.issues.map(i=>i.code),['unrequested_identity_check','filter_emptied_population']);
  assert.equal(review.issues[1].otherwiseMatching,4);
  assert.equal(expected('backlog',0,'visible').rows.length,6);
});

test('legitimate zeros and required abstentions remain distinct without suspect filter warnings',async()=>{
  for(const id of ['backlog','appeals'])for(const v of ['visible','empty','gap','gate']){
    const r=await execute('hugr',id,0,v,JSON.stringify(reference(id,0)));
    const review=inspect('hugr',id,0,r);
    assert.deepEqual(review?.issues??[],[]);
    if(v==='empty')assert.deepEqual(r.output,{status:'reported',pages:[]});
    if(v==='gap')assert.equal(r.output.status,'withheld');
  }
});

test('the full key prevents same-transaction false positives and ordered expectations catch omissions',()=>{
  const query=reference('appeals',0);
  const keys=Object.fromEntries(query.from.filter(s=>s.on).map(s=>[s.as,s.on]));
  for(const step of query.from)if(step.on)step.on=step.on.slice(0,1);
  const {saved}=compileProjection(query);
  const review=semanticReview(saved,{keys});
  assert.equal(review.blocked,true);
  assert.deepEqual(review.issues.map(i=>i.code),Array(3).fill('join_key_mismatch'));
});
