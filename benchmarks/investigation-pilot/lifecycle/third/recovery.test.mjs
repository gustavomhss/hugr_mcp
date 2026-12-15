import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileProjection} from '../../../../packages/runtime/providers/pilot/planner/compose.mjs';
import {parseDeclaration} from '../../../../packages/runtime/providers/pilot/host/declaration.mjs';
import {semanticReview} from '../../../../packages/runtime/providers/pilot/host/semantic.mjs';
import {hash} from '../../blind/session.mjs';
import {read,grade} from '../evaluate.mjs';
import {brief as priorBrief} from '../second/prompts.mjs';
import {artifact,execute} from '../engine.mjs';
import {fields} from '../contract.mjs';
import {stages} from '../world.mjs';
import {recover} from './recovery.mjs';
import {brief} from './prompts.mjs';
import {reference} from './controls.mjs';

const parse=turn=>parseDeclaration(artifact('hugr',turn.text));
const pin=spec=>compileProjection(spec,{inferOutput:true,inferKeys:true}).saved;

for(const mode of ['empty','advice'])test('reproduce the failed '+mode+' repair with the original protocol',async()=>{
  const record=read(mode,new URL('./repair/',import.meta.url));
  const calls=structuredClone([...record.attempts,record.answer]);
  const replay=await recover(mode,async prompt=>{
    const turn=calls.shift();
    assert.equal(turn.promptHash,hash(prompt));
    assert.equal(turn.usage.model,'meta/muse-ember-1.1:free');
    assert.equal(turn.usage.cost,0);
    return turn;
  });
  assert.equal(calls.length,0);
  assert.deepEqual(replay,record);
  assert.equal(grade('pipeline',0,replay).exact,false);
  assert.equal(replay.result.output.pages.length,0);
  const saved=pin(parse(replay.attempts[0]));
  const question=priorBrief('pipeline',0,fields('pipeline',0));
  const current=semanticReview(saved,{question});
  const code=mode==='empty'?'unrequested_identity_check':'join_context_mismatch';
  assert.ok(current.issues.some(i=>i.code===code));
  if(mode==='advice'){
    assert.equal(current.issues.filter(i=>i.code===code).length,4);
    const keys=Object.fromEntries(saved.intent.from.filter(s=>s.on).map(s=>[s.as,s.on]));
    assert.deepEqual(semanticReview(saved,{question,keys}).issues,[]);
  }
});

test('current review catches all five withheld-vs-empty failures, preserving original scores',async()=>{
  let text;
  for(const [i,stage] of stages.entries()){
    const record=read('hugr-appeals-'+stage,new URL('./sessions/',import.meta.url));
    if(record.attempts.length)text=artifact('hugr',record.attempts.at(-1).text);
    const result=await execute('hugr','appeals',i,'gate',text);
    assert.equal(result.digest,record.result.digest);
    assert.equal(result.output.status,'withheld');
    assert.ok(result.receipt.summary.gaps.some(g=>g.endsWith('.guard_failed')));
    const question=brief('appeals',i,fields('appeals',i));
    const review=semanticReview(result.saved,{question});
    assert.deepEqual(review.issues.map(i=>i.field),['recent.retryDelays','after']);
    assert.ok(review.issues.every(i=>i.code==='context_filter_as_guard'));
    assert.equal(review.blocked,false);
    assert.deepEqual(semanticReview(pin(reference('appeals',i)),{question}).issues,[]);
    const correct=await execute('hugr','appeals',i,'gate',JSON.stringify(reference('appeals',i)));
    assert.deepEqual(correct.output,{status:'reported',pages:[]});
  }
});
