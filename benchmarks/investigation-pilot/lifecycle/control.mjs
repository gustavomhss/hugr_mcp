// Independent deterministic declarations. Not imported by the model driver.
import assert from 'node:assert/strict';
import {isDeepStrictEqual as same} from 'node:util';
import {stories,stages,variants,ids} from './world.mjs';
import {pageSize} from './contract.mjs';
import {truth} from './oracle.mjs';
import {execute,executeJS} from './engine.mjs';

const rule=(field,value,op='eq')=>({field,value,op});
const step=(as,key,where,require)=>({as,source:ids[as],...key?{on:[key]}:{},...where?{where}:{},...require?{require}:{}});
export function reference(id,i){
  const release=id==='release',output={pageSize:pageSize(i)};
  const call=step('call','transfers[].transfer',[rule('transfers[].state','acknowledged'),rule('transfers[].lateSeconds',i<2?90:release?135:105,'gt')],[rule('coverage','complete')]);
  const complete=[rule('complete',true)];
  return release?{operation:'compose',from:[
    step('build','files[].file',[rule('files[].result','changed')]),
    step('config','rows[].key',[rule('rows[].state','changed')],complete),
    step('drill','comparison[].step',[rule('comparison[].state','regressed')]),
    step('size','rows[].key',i>=2?[rule('rows[].delta',-65,'lt')]:undefined,complete),call,
    step('perf',null,[rule('after',650,'gt')]),
  ],select:{component:'build.files[].file',bytes:'size.rows[].delta',late:'call.transfers[].lateSeconds',
    routeP95:'perf.after',observer:'perf.provider',...i===4?{ackTime:'call.transfers[].acknowledgedAt',newBytes:'size.rows[].afterBytes'}:{}},output}:
  {operation:'compose',from:[
    step('charge','items[].item',[rule('items[].result','wrong_subtotal'),rule('items[].differenceMinor',i>=2?31:-23,i>=2?'gt':'lt')],[rule('currency','brl')]),
    step('dispute','verified[].transaction'),
    step('replay','checks[].issue',[rule('checks[].result','confirmed')]),call,
    step('paid',null,[rule('after',2000,'gt')],[rule('currency','BRL')]),
  ],select:{invoice:'charge.items[].item',caseId:'dispute.verified[].dispute',failure:'replay.checks[].error',
    signedMinor:'charge.items[].differenceMinor',processor:'paid.provider',...i===4?{authorization:'dispute.verified[].authorization',expected:'charge.items[].expectedMinor',late:'call.transfers[].lateSeconds'}:{}},
    join:{mode:'many_to_many',maxRows:8},output};
}
export const sortRows=rows=>rows?.map(r=>JSON.stringify(Object.entries(r).sort())).sort()??null;
export async function validate(){
  assert.deepEqual(await executeJS('(data)=>[data.a]',{a:12}),[12]);
  await assert.rejects(()=>executeJS('()=>{while(true){}}',{}));
  for(const id of stories)for(const [i,stage] of stages.entries()){
    for(const v of variants){
      const expected=truth(id,i,v);
      const r=await execute('hugr',id,i,v,JSON.stringify(reference(id,i)));
      const rows=r.output.status==='withheld'?null:r.output.pages.flat();
      if(!same(sortRows(rows),sortRows(expected.rows)))throw Error(JSON.stringify({id,stage,v,expected:expected.rows,rows,gaps:r.receipt.summary.gaps}));
    }
  }
}
