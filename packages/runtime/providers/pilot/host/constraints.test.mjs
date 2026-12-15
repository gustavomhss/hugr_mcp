import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileProjection} from '../planner/compose.mjs';
import {checkConstraints} from './constraints.mjs';

const price='stripe/price_migration_verifier';
const ledger='stripe/balance_fund_flow_reconciliation';
const eq=(field,value)=>({field,op:'eq',value});
const rule=(op,value)=>({field:'items[].differenceMinor',op,value});
const normalized=(step,inputs)=>compileProjection({
  operation:'compose',limit:2,inputs,
  from:[{source:price,as:'price',...step},{source:ledger,as:'ledger'}],
  select:{price:'price.price',difference:'ledger.overallDifferenceMinor'}
}).saved.intent;
const check=(where,inputs)=>checkConstraints({},normalized({where},inputs));

test('preflight intersects require, where, public enums and repeated equality conditions per alias',()=>{
  const guard=eq('currency','USD');
  const compatible=normalized({require:[guard],where:[eq('currency','usd')]});
  assert.equal(checkConstraints({},compatible),undefined);
  const conflict=normalized({require:[guard],where:[eq('currency','EUR')]});
  const original=structuredClone(conflict);
  const issue=checkConstraints({},conflict);
  assert.deepEqual([issue.error,issue.as,issue.field],['incompatible_predicates','price','currency']);
  assert.ok(issue.hint);
  assert.deepEqual(conflict,original);
  assert.equal(check([eq('items[].result','not_a_result')]).error,'incompatible_predicates');
  assert.equal(check([eq('items[].result',{input:'result'})],
    {result:{type:'string',enum:['matched','missing']}}),undefined);
  assert.equal(check([eq('live',false),eq('live',true)]).error,'incompatible_predicates');
  assert.equal(checkConstraints({}, {operation:'correlate'}),undefined);
  const second={...compatible.from[0],as:'other',require:[eq('currency','eur')],where:undefined};
  assert.equal(checkConstraints({}, {...compatible,from:[...compatible.from,second]}),undefined);
});

test('strict inequalities respect number versus integer slots and repeated references',()=>{
  const floor={input:'floor'},ceiling={input:'ceiling'};
  const range={type:'integer',min:10,max:13};
  for(const [where,inputs] of [
    [[rule('gt',3),rule('lt',3)]],
    [[rule('eq',3),rule('gt',3)]],
    [[rule('lt',floor),rule('gt',floor)],{floor:range}],
    [[rule('gt',floor),rule('lt',10)],{floor:range}],
    [[rule('eq',floor),rule('lt',11),rule('gt',10)],{floor:range}],
    [[rule('eq',floor),rule('eq',10.1)],{floor:range}],
    [[rule('eq',floor),rule('gt',ceiling)],{floor:range,ceiling:{...range,min:13}}],
  ]) assert.equal(check(where,inputs).error,'incompatible_predicates');
  assert.equal(check([rule('eq',floor),rule('lt',11),rule('gt',10)],
    {floor:{...range,type:'number'}}),undefined);
  assert.equal(check([rule('gt',floor),rule('lt',11)],{floor:range}),undefined);
  assert.equal(check([rule('eq',floor),rule('gt',ceiling)],{floor:range,ceiling:range}),undefined);
});

test('scope flags are independent opt-ins and failures never echo currency, options or caller values',()=>{
  const config={host:{sources:[{id:price,options:{currency:'eur',live:false,private:'hidden'}}]}};
  const intent=normalized({where:[eq('currency',{input:'currency'})]},
    {currency:{type:'string',enum:['usd','brl']}});
  const mode=normalized({require:[eq('live',true)]});
  assert.equal(checkConstraints(config,intent),undefined);
  assert.equal(checkConstraints({...config,publishDataModes:true},intent),undefined);
  assert.equal(checkConstraints({...config,publishCurrency:true},mode),undefined);
  assert.equal(checkConstraints({...config,publishDataModes:true},mode).error,'unavailable_data_mode');
  const scope={...config,publishCurrency:true};
  const issue=checkConstraints(scope,intent);
  assert.equal(issue.error,'unavailable_currency');
  assert.doesNotMatch(JSON.stringify(issue),/eur|usd|brl|hidden/i);
  intent.inputs.currency.enum.push('eur');
  assert.equal(checkConstraints(scope,intent),undefined);
  assert.equal(checkConstraints({host:{sources:[]},publishCurrency:true},intent),undefined);
  const signal=compileProjection({operation:'compose',limit:1,from:[{as:'signal',
    source:'commerce.posted_brl_sales.v1',where:[eq('synthetic',false)]}],
    select:{sales:'signal.before'}}).saved.intent;
  const host={measurements:{checkout:{synthetic:true}}};
  assert.equal(checkConstraints({host},signal),undefined);
  assert.equal(checkConstraints({host,publishDataModes:true},signal).error,'unavailable_data_mode');
});
