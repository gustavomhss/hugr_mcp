import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { ZodError } from 'zod';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/sdk/validation/ajv';
import { authoringSchema } from './authoring.mjs';
import { parseDeclaration } from './declaration.mjs';
import { preparePilot } from './registry.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const file=name=>path('../../../examples/'+name+'.json');
const host=name=>JSON.parse(readFileSync(file(name)));
const query=name=>parseDeclaration(readFileSync(path('../planner/examples/'+name+'.yaml'),'utf8'));

function check(raw,operation) {
  const schema=authoringSchema(raw,operation);
  const wire=JSON.stringify(schema);
  assert.ok(Buffer.byteLength(wire)<=6144);
  assert.doesNotMatch(wire,/scope\.complete|rev-a|billing|store|critical|shop\.json/);
  const validate=new AjvJsonSchemaValidator().getValidator(JSON.parse(wire));
  return (intent,expected=true)=>{
    const {valid,errorMessage}=validate(intent);
    assert.equal(valid,expected,errorMessage);
    if (expected) assert.equal(preparePilot(raw,intent).plan.ready,true);
    else {
      let plan;
      try {
        plan=preparePilot(raw,intent).plan;
      } catch (e) {
        assert.ok(e instanceof ZodError || (e instanceof TypeError && /^[a-z_]+$/.test(e.message)), String(e));
        return;
      }
      assert.ok(plan.status==='missing' || plan.status==='unsupported' || plan.ready===false);
    }
  };
}

for (const [fixture,example] of [['shop','failed-after-release'],['services','service-incidents'],
  ['revisions','revision-errors'],['applications','application-payments']]) {
  test('authoring grammar for '+fixture+' enforces scalar grouping, gaps and strict projections',()=>{
    const raw=host('pilot/'+fixture), q=query(example);
    const checkQuery=check(raw,'correlate');
    const {groupBy}=authoringSchema(raw,'correlate').properties;
    assert.equal(groupBy.type,'string');
    for (const field of groupBy.enum) checkQuery({...q,groupBy:field});
    const {output,...short}=q;
    checkQuery(short);
    checkQuery({...q,output:{view:'summary'}});
    const [first,{withinSeconds,...later},...rest]=q.sequence;
    checkQuery({...q,sequence:[first,{...later,withinSeconds:2592000},...rest]});
    checkQuery({...q,sequence:[first,{...first,withinSeconds},...q.sequence.slice(1)]});
    for (const patch of [
      {groupBy:[q.groupBy]},{groupBy:groupBy.enum},{outcome:[q.outcome]},{question:'unknown'},
      {sequence:[{...first,withinSeconds},...q.sequence.slice(1)]},{sequence:[first,later,...rest]},
      {sequence:[first,{...later,withinSeconds:2592001},...rest]},
      {sequence:[first,...q.sequence.slice(1).map(()=>({...first,withinSeconds}))]},
      {output:{view:'rows'}},{output:{...output,fields:['secret']}},{output:{...output,fields:['ref','ref']}},
      {output:{...output,limit:101}},{output:{view:'summary',limit:1}},{extra:true},
    ]) checkQuery({...q,...patch},false);
  });
}

test('application stream membership and selected cards agree in both directions',()=>{
  const raw=host('pilot/applications');
  const all=query('application-payments'), some=query('application-incidents');
  const full=check(raw,'correlate');
  full(some);
  full({...some,use:all.use},false);
  full({...all,use:some.use},false);
  raw.selected.pop();
  const limited=check(raw,'correlate');
  limited(some);
  limited(all,false);
  assert.doesNotMatch(JSON.stringify(authoringSchema(raw,'correlate')),/payments|payment_outcome/);
});

test('compose separates fields from grammar and rejects invalid projections, joins and guards',()=>{
  const raw=host('build-growth'), q=query('compose-build');
  const valid=check(raw,'compose');
  valid(q);
  valid(query('compose-many'));
  const [first,second]=q.from;
  for (const patch of [
    {limit:0},{select:{}},{select:{trace:'cache.project'}},{select:{name:'project'}},{from:[first]},
    {from:[first,{...second,source:'stripe/payment_failure_triage'}]},
    {from:[first,{...second,on:'project'}]},{from:[first,{...second,on:['project','project']}]},
    {from:[first,{...second,require:[{field:'rows[].key',op:'eq',value:'K'}]}]},
    {join:{mode:'many_to_many',maxRows:1000001}},{output:{view:'rows'}},
  ]) valid({...q,...patch},false);
  const checkout=check(host('recipes/checkout.host'),'compose');
  const dynamic=query('compose-thresholds');
  checkout(dynamic);
  checkout({...dynamic,inputs:{}},false);
  checkout({...dynamic,inputs:{name:{type:'string',enum:['x','x']}}},false);
});

test('mixed selections allow one portable measurement but require two diagnostic aliases',()=>{
  const raw=host('recipes/portable.host');
  raw.sources=host('build-growth').sources;
  const valid=check(raw,'compose');
  const paid=query('compose-paid'), build=query('compose-build');
  valid(paid);
  valid({...build,from:[build.from[0]],select:{stage:'cache.rows[].stage'}},false);
  valid({...build,from:[...build.from,...paid.from],select:{...build.select,paid:'paid.after'}});
});

test('query shape alone cannot authorize an unlisted field or alter the host',()=>{
  const raw=host('build-growth'), before=structuredClone(raw), q=query('compose-build');
  const schema=authoringSchema(raw,'compose');
  q.select.fake='cache.absentField';
  assert.equal(new AjvJsonSchemaValidator().getValidator(schema)(q).valid,true);
  assert.throws(()=>preparePilot(raw,q),/unknown_field/);
  schema.properties.from.items.properties.source.enum.push('unselected');
  assert.deepEqual(raw,before);
  assert.doesNotMatch(JSON.stringify(authoringSchema(raw,'compose')),/unselected/);
});

test('schema CLI returns only the selected operation and fails closed on the wrong host kind',()=>{
  const raw=host('pilot/shop');
  assert.throws(()=>authoringSchema(raw,'compose'),/wrong_host_kind/);
  assert.throws(()=>authoringSchema(host('build-growth'),'correlate'),/wrong_host_kind/);
  assert.throws(()=>authoringSchema(raw,'other'),/wrong_host_kind/);
  const out=execFileSync(process.execPath,[path('../../../bin/local-pilot.mjs'),'schema',file('pilot/shop'),'correlate']);
  assert.deepEqual(JSON.parse(out),authoringSchema(raw,'correlate'));
  raw.selected.pop();
  assert.throws(()=>authoringSchema(raw,'correlate'),/missing_capabilities/);
});
