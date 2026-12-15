import {ids,problems} from './cases.mjs';
import {expected} from './oracle.mjs';
import {execute} from '../engine.mjs';
import {sortRows} from '../control.mjs';
import {variants,stages} from '../world.mjs';
import {pageSize} from '../contract.mjs';
import assert from 'node:assert/strict';

const test=(field,value,op='eq')=>({field,op,value});
const src=(as,key,where,require)=>({as,source:ids[as],...key?{on:[key]}:{},where,...require?{require}:{}});
export function reference(id,i){
  const first=id==='pipeline',changed=i>=2;
  const brl=[test('currency','brl')];
  const from=first?[
    src('queue','rows[].id',[test('rows[].beforeResidual',0),test('rows[].afterResidual',0),
      test('rows[].boundaryDifference',changed?9:-7,changed?'gt':'lt')]),
    src('build','rows[].stage',[test('rows[].deltaSeconds',changed?35:24,'gt')]),
    src('ticket','incidents[].incident',[test('incidents[].reason','rule_mismatch')]),
    src('error','checks[].issue',[test('checks[].result','confirmed')]),
    src('load',null,[test('growth',100,'gt')],[test('residual',0)]),
    src('deploy',null,[test('after',0,'gt')]),
  ]:[
    src('ledger','intervals[].at',[test('intervals[].differenceMinor',changed?26:-17,changed?'gt':'lt')],brl),
    src('price','items[].at',[test('items[].result','wrong_subtotal'),test('items[].differenceMinor',0,changed?'lt':'gt')],brl),
    src('notice','timeline[].at',[test('timeline[].classification','coincides')],
      [test('noticesComplete',true),test('inventoryComplete',true)]),
    src('call','transfers[].acknowledgedAt',[test('transfers[].state','acknowledged'),
      test('transfers[].lateSeconds',changed?115:80,'gt')],[test('coverage','complete')]),
    src('failures',null,[test('after',0.15,'gt')]),
  ];
  const select=first?{worker:'queue.rows[].id',error:'error.checks[].error',boundary:'queue.rows[].boundaryDifference',
    slow:'build.rows[].deltaSeconds',rule:'ticket.incidents[].rule',origin:'deploy.provider',
    ...i===4?{observed:'ticket.incidents[].returnedRule',median:'build.rows[].medianSeconds',growth:'load.growth'}:{}}:
    {at:'ledger.intervals[].at',invoice:'price.items[].item',notice:'notice.timeline[].id',gap:'ledger.intervals[].differenceMinor',
      deviation:'price.items[].differenceMinor',origin:'failures.provider',...i===4?{balance:'ledger.intervals[].balanceMinor',
        late:'call.transfers[].lateSeconds',transfer:'call.transfers[].transfer'}:{}};
  return {operation:'compose',from,select,join:{mode:'many_to_many',maxRows:first?9:12},output:{pageSize:pageSize(i),...first?{coverage:'verified',auditKeys:true}:{}}};
}
export async function validate(){
  for(const id of problems)for(const [i,stage] of stages.entries())for(const v of variants){
    const r=await execute('hugr',id,i,v,JSON.stringify(reference(id,i)));
    const rows=r.output.status==='withheld'?null:r.output.pages.flat();
    assert.deepEqual(sortRows(rows),sortRows(expected(id,i,v).rows),[id,stage,v].join('/'));
  }
}
