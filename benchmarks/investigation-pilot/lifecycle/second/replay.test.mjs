import {test} from 'node:test';
import assert from 'node:assert/strict';
import {preparePilot} from '../../../../packages/runtime/providers/pilot/host/registry.mjs';
import {compilerIssue} from '../../../../packages/runtime/providers/pilot/planner/diagnostics.mjs';
import {reference,validate} from './controls.mjs';
import {problems,sample} from './cases.mjs';
import {expected} from './oracle.mjs';
import {read,series} from '../evaluate.mjs';
import {summarize} from '../metrics.mjs';
import {change,stages} from '../world.mjs';

const dir=new URL('./sessions/',import.meta.url);
const scores=read('scores',new URL('./',import.meta.url));

test('operator controls reproduce the 60 raw-data results, including expansion and unknowns',async()=>{
  assert.equal(expected('pipeline',1,'visible').decision.total,211);
  assert.equal(expected('settlement',2,'visible').decision.total,176);
  assert.equal(expected('pipeline',2,'stress').rows.length,9);
  assert.equal(expected('settlement',2,'stress').rows,null);
  for(const id of problems){
    assert.deepEqual(expected(id,2,'empty').rows,[]);
    assert.equal(expected(id,2,'gap').rows,null);
  }
  await validate();
});

for(const id of problems){
  test(id+' cross-domain joins require a reviewed mapping before inferring omitted keys',()=>{
    const {host,deps}=sample(id,0,'visible');
    const prepare=(config,q)=>preparePilot(config,q,0,{...deps,inferKeys:true,inferOutput:true}).save();
    const explicit=reference(id,0);
    const mapping=Object.fromEntries(explicit.from.filter(s=>s.on).map(s=>[s.source,s.on]));
    const incomplete=structuredClone(explicit);
    delete incomplete.from[0].on;
    assert.throws(()=>prepare(host,incomplete),e=>compilerIssue(e)?.error==='explicit_key_required');
    const reviewed={...host,keyRelations:[mapping]};
    const inferred=prepare(reviewed,incomplete);
    assert.deepEqual(inferred,prepare(host,explicit));
    assert.deepEqual(prepare(host,inferred),inferred);
    const broken=structuredClone(incomplete);
    broken.from[1].where[0]={metric:'notARealMetric',op:'gt',value:1};
    assert.throws(()=>prepare(host,broken),e=>{
      const issues=compilerIssue(e,{all:true})?.issues;
      assert.ok(issues?.some(i=>i.error==='invalid_metric'));
      assert.ok(issues.some(i=>i.path==='from[0].on'));
      return true;
    });
  });
  test(id+' preserves model turns, hashes, pages, decisions and failed checks',async()=>{
    for(const arm of ['hugr','js']){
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
  assert.equal(Object.keys(scores).length,20);
  for(const arm of ['hugr','js']){
    const total=summarize(scores,arm,problems);
    assert.equal(total.stages,10);
    assert.equal(total.hiddenTests,50);
    assert.equal(total.total,total.setup+total.maintenance+total.answers);
    assert.ok(total.hidden<=5*total.executed&&total.exact<=total.executed);
  }
});
