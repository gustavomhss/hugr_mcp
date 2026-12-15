import {test} from 'node:test';
import assert from 'node:assert/strict';
import {problems} from './cases.mjs';
import {read,series} from '../evaluate.mjs';
import {summarize} from '../metrics.mjs';
import {change,stages} from '../world.mjs';

const dir=new URL('./sessions/',import.meta.url);
const scores=read('scores',new URL('./',import.meta.url));

for(const id of problems){
  test(id+' preserves model turns, hashes, pages, decisions and failed checks',async()=>{
    for(const arm of ['ts','yaml','js']){
      const actual=await series(arm,id,dir,true);
      for(const [i,stage] of stages.entries()){
        const key=[arm,id,stage].join('-');
        const record=read(key,dir);
        assert.deepEqual(actual[key],scores[key],key);
        if(!change(i)){
          assert.equal(record.attempts.length,0);
          if(record.result)assert.equal(record.result.digest,record.prior);
          else assert.ok(record.error);
        }else assert.ok(record.attempts.length>=1&&record.attempts.length<=2);
      }
    }
  });
}

test('count blocked stages, all held-out checks, failed edits and answer calls',()=>{
  assert.equal(Object.keys(scores).length,30);
  for(const arm of ['ts','yaml','js']){
    const total=summarize(scores,arm);
    assert.equal(total.stages,10);
    assert.equal(total.hiddenTests,50);
    assert.equal(total.total,total.setup+total.maintenance+total.answers);
    assert.ok(total.hidden<=5*total.executed&&total.exact<=total.executed);
  }
});
