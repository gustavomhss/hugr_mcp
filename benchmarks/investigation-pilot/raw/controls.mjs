import {collect} from './product.mjs';
import {fleet,stages,trials} from './fixtures.mjs';
import {truth} from './oracle.mjs';
import assert from 'node:assert/strict';

const sources={d:'release.success_report.v1',p:'http.route_sample_p95.v1',
  f:'payments.terminal_failure_share.v1',s:'commerce.posted_brl_sales.v1'};
export const reference={operation:'compose',
  from:Object.entries(sources).map(([as,source])=>({as,source,on:['scope','environment','route','start','split','end']
    })),
  select:{p0:'p.before',p1:'p.after',c0:'f.beforeCount',c1:'f.afterCount',f0:'f.before',f1:'f.after',
    s0:'s.before',s1:'s.after',d:'d.after',dp:'d.provider',fp:'f.provider'},output:{pageSize:1}};
export async function controls(){
  let pin;
  for(const i of stages.keys())for(const trial of trials){
    const input=fleet(i,trial),expected=truth(input,true);
    const result=await collect(input.stores,reference,pin);
    pin=result.pin;
    const unknown=result.records.filter(r=>!r.row).map(r=>r.scope).sort();
    assert.deepEqual(unknown,expected.unknown,JSON.stringify({i,trial,issues:result.issues}));
    const review=[];
    for(const {scope,row:r} of result.records){
      if(!r)continue;
      const {slowMs,minLoss,jumpBp}=input.policy;
      if(r.d&&r.p1-r.p0>slowMs&&r.s0-r.s1>=minLoss&&Math.round(1e8*(r.f1-r.f0))>jumpBp*1e4)review.push(scope);
    }
    assert.deepEqual(review.sort(),expected.review);
    for(const e of expected.evidence){
      const r=result.records.find(b=>b.scope===e.scope).row;
      assert.deepEqual([r.p0,r.p1,r.c0,r.c1,r.s0,r.s1,r.d,r.dp,r.fp], [...e.p95,...e.attempts,...e.posted,e.deploymentsAfter,e.deploy,e.pay]);
      assert.deepEqual([r.f0,r.f1],e.bad.map((n,j)=>n/e.attempts[j]));
    }
  }
}
