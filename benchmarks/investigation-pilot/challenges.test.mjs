import test from 'node:test';
import assert from 'node:assert/strict';
import {challenges,reference,check,scaleInput,scaleIds,compatible} from './challenges.mjs';
for(const c of challenges())test('independent challenge '+c.id,()=>{
 if(c.reject){assert.throws(()=>reference(c.input),/UNIQUE constraint failed/);return;}
 assert.equal(check(c,input=>reference(input).result).status,'checked');
});
test('10000 orders, 1500 exhaustive exceptions',()=>{
 const {result}=reference(scaleInput());assert.equal(result.metrics.failedOnly,1500);assert.equal(result.metrics.atRiskMinor,15000000);assert.deepEqual(result.exceptions,scaleIds());
});
test('semantic replacement accepts matching projection, refuses aggregate or incompatible unit/window',()=>{
 const a={measure:'payment_outcome',grain:'order',unit:'BRL_minor',clock:'cutoff_UTC',population:'checkout_test',keys:['order']};
 assert.equal(compatible(a,{...a,source:'synthetic_other'}),true);
 for(const b of [{...a,grain:'account',keys:[]},{...a,unit:'USD_minor'},{...a,clock:'hourly'}])assert.equal(compatible(a,b),false);
});
