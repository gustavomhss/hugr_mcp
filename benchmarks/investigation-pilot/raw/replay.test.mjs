import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arms,metrics,score,read} from './score.mjs';
import {controls} from './controls.mjs';
import {fleet,stages,trials} from './fixtures.mjs';
import {truth} from './oracle.mjs';

test('four actual checkout adapters agree with independent controls',controls);
test('provider swap preserves events, merchant and policy semantics',()=>{
  for(const trial of trials){
    assert.deepEqual(truth(fleet(2,trial),false),truth(fleet(3,trial),false));
    assert.deepEqual(fleet(1,trial).stores,fleet(2,trial).stores);
    for(const [i,s] of fleet(2,trial).stores.entries()){
      const t=fleet(3,trial).stores[i];
      for(const role of ['failures','deploy'])
        assert.notEqual(s.host.sources[role].provider,t.host.sources[role].provider);
    }
  }
  const decisions=new Set(stages.flatMap((_,i)=>trials.map(v=>truth(fleet(i,v),true).decision)));
  assert.deepEqual(decisions,new Set(['hold','clear','investigate']));
});
for(const round of ['initial','review']){
  const record=JSON.parse(read('./'+round+'.json'));
  for(const arm of arms)test(round+' '+arm+' replays submitted code, reads and all verdicts',async()=>{
    const results=await score(arm,round==='review');
    assert.deepEqual({metrics:metrics(results),results},record[arm]);
    assert.equal(results.length,30);
    assert.equal(new Set(results.slice(0,round==='review'?30:24).map(r=>r.hash)).size,1);
    assert.ok(results.every(r=>!r.reads||r.reads.every(count=>count<=64)));
  });
}
