import assert from 'node:assert/strict';
import {test} from 'node:test';
import {validate} from './control.mjs';
import {executeJS} from './engine.mjs';
import {stories,stages,variants,change} from './world.mjs';
import {read,series} from './evaluate.mjs';

test('60 operator controls agree with the raw-data oracle, including withheld and empty results',async()=>{
  assert.equal(stories.length*stages.length*variants.length,60);
  await validate();
});

test('guest scripts have no host APIs or state shared across inputs',async()=>{
  assert.deepEqual(await executeJS('()=>{globalThis.marker=1;return [typeof process,typeof require,typeof fetch]}',{}),
    ['undefined','undefined','undefined']);
  assert.equal(await executeJS('()=>typeof marker',{}),'undefined');
});

for(const [study,folder] of [['initial','sessions'],['documented','full']]){
  const expected=read(study,new URL('./',import.meta.url));
  const dir=new URL('./'+folder+'/',import.meta.url);
  for(const id of stories)test(study+' '+id+' replays each prompt, edit, locked run, decision and unseen input',async()=>{
    assert.equal(Object.keys(expected).length,2*stories.length*stages.length);
    for(const arm of ['hugr','js']){
      const actual=await series(arm,id,dir,study==='documented');
      for(const [i,stage] of stages.entries()){
        const key=[arm,id,stage].join('-');
        assert.deepEqual(actual[key],expected[key],key);
        const r=read(key,dir);
        if(!change(i)){
          assert.equal(r.attempts.length,0);
          if(r.result)assert.equal(r.result.digest,r.prior);
          else assert.ok(r.error);
        }else assert.ok(r.attempts.length>=1&&r.attempts.length<=2);
        if(!r.result)assert.ok(!actual[key].exact&&Object.values(actual[key].held).every(v=>!v));
      }
    }
  });
}

test('account for failed attempts and keep setup separate from maintenance and answers',async()=>{
  const {summarize}=await import('./metrics.mjs');
  for(const study of ['initial','documented']){
    const scores=read(study,new URL('./',import.meta.url));
    for(const arm of ['hugr','js']){
      const totals=summarize(scores,arm);
      assert.equal(totals.stages,10);
      assert.equal(totals.hiddenTests,50);
      assert.equal(totals.total,totals.setup+totals.maintenance+totals.answers);
      assert.ok(totals.exact<=totals.executed&&totals.hidden<=5*totals.executed);
      assert.ok(totals.pairedExactTokens<=totals.total);
    }
  }
});
