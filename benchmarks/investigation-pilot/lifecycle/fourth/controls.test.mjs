import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate,reference} from './controls.mjs';
import {problems} from './cases.mjs';
import {compileSdk} from '../../../../sdk/compile.mjs';

test('60 raw evidence controls agree with the planner and all pages',validate);

test('both complete operator policies compile with the typed SDK',()=>{
  for(const id of problems)for(const i of [0,4]){
    const plan=reference(id,i);
    const bindings=plan.from.map(({as,source,on,where,require})=>{
      let chain=as+':from('+JSON.stringify(source)+')';
      if(on)chain+='.on('+on.map(k=>JSON.stringify(k)).join(',')+')';
      for(const [key,items] of Object.entries({where,require}))
        for(const {field,op,value} of items??[])chain+='.'+key+'('+JSON.stringify([field,op,value]).slice(1,-1)+')';
      return chain;
    });
    const expr='query({'+bindings.join(',')+'},'+JSON.stringify(plan.select)+','+
      JSON.stringify({...plan.output,maxRows:plan.join.maxRows})+')';
    assert.deepEqual(compileSdk(expr),plan);
  }
});
