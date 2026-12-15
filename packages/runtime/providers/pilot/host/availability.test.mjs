import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tasks as stripe} from '../../tasks/stripe.examples.mjs';
import {tasks as vercel} from '../../tasks/vercel.examples.mjs';
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {checkAvailability,describeAvailability} from './availability.mjs';

const price='stripe/price_migration_verifier',fleet='stripe/terminal_fleet_audit',
  edge='vercel/edge_config_investigation',status='pagerduty/status_post_ready';
const scope=(id,options=(stripe[id]??vercel[id]).options)=>({
  publishDataModes:true,host:{sources:[{id,options}]},
  deps:{fetchImpl(){assert.fail('unexpected provider call');}},
});
const intent=(source,step)=>({operation:'compose',from:[{as:'sample',source,...step}]});
const scan={field:'scan.complete',op:'eq',value:true};
const paths=['scan.complete','scan.invoices','scan.through'];

test('the catalog distinguishes omission, nullability and alternative answer shapes',()=>{
  assert.deepEqual(describeAvailability(undefined,price),{optionalFields:paths});
  assert.ok(catalogEntry(price).nullableFields.includes('items[].differenceMinor'));
  assert.ok(!catalogEntry(price).nullableFields.includes('scan.complete'));
  const {optionalFields}=describeAvailability(undefined,status);
  assert.ok(optionalFields.includes('nextVerificationDue'));
  assert.ok(catalogEntry(status).nullableFields.includes('nextVerificationDue'));
  assert.ok(!optionalFields.includes('nextDue'));
  const {sources,capabilities}=catalogEntry();
  for(const id of sources){
    const {fields}=catalogEntry(id);
    for(const name of describeAvailability(undefined,id)?.optionalFields??[])
      assert.ok(Object.hasOwn(fields,name),id+' '+name);
  }
  for(const id of capabilities) assert.equal(describeAvailability(undefined,id),undefined);
});

test('only an opted-in scope can disclose fields unavailable for its mode',()=>{
  const config=scope(price);
  const expected={optionalFields:paths};
  assert.deepEqual(describeAvailability(config,price),{...expected,unavailableFields:paths});
  assert.deepEqual(describeAvailability({...config,publishDataModes:false},price),expected);
  assert.deepEqual(describeAvailability(scope(edge),price),expected);
  const api={subscription:'sub_private',currency:'usd',live:true};
  assert.deepEqual(describeAvailability(scope(price,api),price),{...expected,unavailableFields:paths});
  assert.deepEqual(describeAvailability(scope(price,{...api,resumeInvoices:true}),price),expected);
  const protectedConfig={get host(){assert.fail('private configuration accessed');}};
  assert.deepEqual(describeAvailability(protectedConfig,price),expected);
  assert.equal(checkAvailability(protectedConfig,intent(price,{require:[scan]})),undefined);
});

test('known absent predicates and keys fail before saving, optional projections remain legal',()=>{
  const config=scope(price);
  for(const kind of ['where','require','on']){
    const field=kind==='on'?'scan.through':scan.field;
    const plan=intent(price,{[kind]:[kind==='on'?field:scan]});
    const original=structuredClone(plan);
    const error=checkAvailability(config,plan);
    assert.equal(error.error,'unavailable_field');
    assert.equal(error.as,'sample');
    assert.equal(error.field,field);
    assert.equal(error.path,'from[0].'+kind+'[0]'+(kind==='on'?'':'.field'));
    assert.match(error.hint,/mandatory/);
    assert.deepEqual(plan,original);
    assert.equal(checkAvailability(scope(price,{resumeInvoices:true}),plan),undefined);
  }
  assert.equal(checkAvailability(config,{...intent(price,{}),select:{ok:'sample.scan.complete'}}),undefined);
  assert.equal(checkAvailability(config,{operation:'correlate'}),undefined);
  assert.equal(checkAvailability(config,intent(price,{where:[{field:'items[].differenceMinor',op:'gt',value:0}]})),undefined);
});

test('array members inherit absence from mode-dependent collections and flags',()=>{
  const noPlan=scope(edge);
  assert.deepEqual(describeAvailability(noPlan,edge).unavailableFields,
    ['assessment[].expected','assessment[].key','assessment[].result']);
  const q=intent(edge,{on:['assessment[].key']});
  assert.equal(checkAvailability(noPlan,q).error,'unavailable_field');
  assert.equal(checkAvailability(scope(edge,{plan:{changes:[]}}),q),undefined);
  assert.ok(describeAvailability(scope(fleet),fleet).unavailableFields.includes('readers[].previousStore'));
  assert.equal(describeAvailability(scope(fleet,{...stripe[fleet].options,comparePrevious:true}),fleet).unavailableFields,undefined);
});
