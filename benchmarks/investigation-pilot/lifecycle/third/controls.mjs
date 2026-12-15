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
  const first=id==='backlog',changed=i>=2;
  const complete=[test('complete',true)],covered=[test('coverage','complete')];
  const from=first?[
    src('queue',['rows[].id'],[test('rows[].beforeResidual',0),test('rows[].boundaryDifference',0),
      test('rows[].afterResidual',changed?-8:5,changed?'lt':'gt')]),
    src('config',['rows[].key'],[test('rows[].state','changed')],complete),
    src('size',['rows[].label'],[test('rows[].state','changed'),test('rows[].delta',64,'gt')],complete),
    src('call',['transfers[].transfer'],[test('transfers[].state','acknowledged'),test('transfers[].lateSeconds',changed?110:90,'gt')],covered),
    src('load',null,[test('growth',100,'gt')],[test('residual',0)]),
    src('deploy',null,[test('after',0,'gt')]),
  ]:[
    src('pair',['pending[].a','pending[].b'],[test('pending[].reason',changed?'awaiting_review':'conflict'),
      test('pending[].ageSeconds',changed?650:450,'gt')],covered),
    src('link',['checks[].issue','checks[].error'],[test('checks[].result','confirmed')]),
    src('chain',['verified[].transaction','verified[].dispute']),
    src('lag',null,[test('recent.retryDelays',2,'gt')],complete),
    src('failures',null,[test('after',0.15,'gt')]),
  ];
  const select=first?{queue:'queue.rows[].id',artifact:'size.rows[].key',bytes:'size.rows[].delta',
    late:'call.transfers[].lateSeconds',balance:'queue.rows[].afterResidual',origin:'deploy.provider',
    ...i===4?{ack:'call.transfers[].acknowledgedAt',previous:'size.rows[].beforeBytes',growth:'load.growth'}:{}}:
    {transaction:'pair.pending[].a',dispute:'pair.pending[].b',age:'pair.pending[].ageSeconds',
      authorization:'chain.verified[].authorization',origin:'failures.provider',...i===4?{since:'pair.pending[].since',
        retries:'lag.recent.retryDelays',rate:'failures.after'}:{}};
  return {operation:'compose',from,select,...first?{join:{mode:'many_to_many',maxRows:10}}:{},output:{pageSize:pageSize(i)}};
}
export async function validate(){
  for(const id of problems)for(const [i,stage] of stages.entries())for(const v of variants){
    const r=await execute('hugr',id,i,v,JSON.stringify(reference(id,i)));
    const rows=r.output.status==='withheld'?null:r.output.pages.flat();
    assert.deepEqual(sortRows(rows),sortRows(expected(id,i,v).rows),[id,stage,v].join('/'));
  }
}
