import {ids,problems} from './cases.mjs';
import {expected} from './oracle.mjs';
import {execute} from '../engine.mjs';
import {sortRows} from '../control.mjs';
import {variants,stages} from '../world.mjs';
import {pageSize} from '../contract.mjs';
import assert from 'node:assert/strict';

const test=(field,value,op='eq')=>({field,op,value});
const src=(as,on,where,require)=>({as,source:ids[as],...on?{on}:{},...where?{where}:{},...require?{require}:{}});
export function reference(id,i){
  const first=id==='rollback',changed=i>=2;
  const from=first?[
    src('build',['rows[].stage'],[test('rows[].samples',2,'gt'),test('rows[].deltaSeconds',32,'gt')]),
    src('drill',['comparison[].step'],[test('comparison[].state','regressed')]),
    src('size',['rows[].label'],[test('rows[].state','changed'),test('rows[].delta',changed?77:-49,changed?'gt':'lt')],[test('complete',true)]),
    src('link',['checks[].issue'],[test('checks[].result','confirmed')]),
    src('load',null,[test('growth',100,'gt')],[test('residual',0)]),
    src('deploy',null,[test('after',0,'gt')]),
  ]:[
    src('pair',['pending[].since'],[test('pending[].reason',changed?'awaiting_review':'conflict')],[test('coverage','complete')]),
    src('notice',['timeline[].at'],[test('timeline[].classification','coincides')],[test('inventoryComplete',true),test('noticesComplete',true)]),
    src('call',['transfers[].acknowledgedAt'],[test('transfers[].state','acknowledged'),test('transfers[].lateSeconds',95,'gt')],[test('coverage','complete')]),
    src('ledger',['intervals[].at'],[test('intervals[].differenceMinor',changed?41:-23,changed?'gt':'lt')],[test('currency','brl')]),
    src('failures',null,[test('after',0.15,'gt')]),
  ];
  const select=first?{stage:'build.rows[].stage',file:'size.rows[].key',error:'link.checks[].error',
    bytes:'size.rows[].delta',slow:'build.rows[].deltaSeconds',origin:'deploy.provider',
    ...i===4?{median:'build.rows[].medianSeconds',previous:'size.rows[].beforeBytes',growth:'load.growth'}:{}}:
    {at:'ledger.intervals[].at',first:'pair.pending[].a',second:'pair.pending[].b',notice:'notice.timeline[].id',
      transfer:'call.transfers[].transfer',gap:'ledger.intervals[].differenceMinor',origin:'failures.provider',
      ...i===4?{balance:'ledger.intervals[].balanceMinor',late:'call.transfers[].lateSeconds',age:'pair.pending[].ageSeconds'}:{}};
  return {operation:'compose',from,select,join:{mode:'many_to_many',maxRows:12},output:{pageSize:pageSize(i)}};
}
export async function validate(){
  for(const id of problems)for(const [i,stage] of stages.entries())for(const v of variants){
    const r=await execute('hugr',id,i,v,JSON.stringify(reference(id,i)));
    const rows=r.output.status==='withheld'?null:r.output.pages.flat();
    assert.deepEqual(sortRows(rows),sortRows(expected(id,i,v).rows),[id,stage,v].join('/'));
  }
}
