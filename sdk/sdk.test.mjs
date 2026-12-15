import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {compileSdk} from './compile.mjs';
import {from} from './index.mts';
import {generate} from './generate.mjs';
import {preparePilot} from '../packages/runtime/providers/pilot/host/registry.mjs';
import {parseDeclaration} from '../packages/runtime/providers/pilot/host/declaration.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const read=name=>readFileSync(path(name),'utf8');
const example=read('./build-growth.mts');
test('catalog declarations are reproducible from runtime contracts',()=>{
  assert.equal(generate(),read('./catalog.d.mts'));
});
test('immutable chains keep reused sources independent',()=>{
  const base=from('vercel/build_cache_health').on('project');
  const hot=base.metric('stageChange','gt',15);
  const cold=base.metric('stageChange','lt',-15);
  assert.equal(base.spec.where,undefined);
  assert.equal(hot.spec.where[0].value,15);
  assert.equal(cold.spec.where[0].value,-15);
  assert.throws(()=>hot.on('project'),/duplicate/);
});
test('CLI produces the same pinned intent as the corresponding YAML',()=>{
  const host='../packages/runtime/examples/build-growth.json';
  const cli=path('../packages/runtime/bin/local-pilot.mjs');
  const saved=JSON.parse(execFileSync(process.execPath,[cli,'save',path(host),path('./build-growth.mts')]));
  // The historical fixture uses bare limit. Request the same pinned output contract.
  const {limit,...spec}=parseDeclaration(read('../packages/runtime/providers/pilot/planner/examples/compose-build.yaml'));
  const yaml={...spec,output:{pageSize:limit}};
  const harness=JSON.parse(read(host));
  const expected=preparePilot(harness,yaml,0,{inferOutput:true,inferKeys:true}).save();
  assert.deepEqual(saved,expected);
  assert.equal(preparePilot(harness,saved).plan.ready,true);
});
test('untrusted files can express data and fluent builder calls only',()=>{
  for(const bad of [
    'process.exit(1)', 'import("fs")', 'query({}, {}, {pageSize:1}); void 0',
    'query({a: from("id").constructor("x")},{},{pageSize:4})',
    'query({[process.pid]:from("id")},{},{pageSize:4})',
    'query({__proto__: from("a")},{},{pageSize:4})',
    'query({a:from("a"),a:from("b")},{},{pageSize:4})',
    'query({...other},{},{pageSize:4})', 'query({a:from("a")},{},{pageSize:1e999})',
    '// @ts-ignore\n'+example, example.repeat(1024),
    example.replace("'project'",'process.exit()'),example.replace('true','(true as any)'),
  ])assert.throws(()=>compileSdk(bad));
});
test('type-check model literals before planning',()=>{
  assert.throws(()=>compileSdk(example.replace('cache.project','assets.rows[].stage')),/TS\d+/);
  assert.throws(()=>compileSdk(example.replace("'gt',0","'gt','zero'")),/TS\d+/);
});

test('nullable rehearsal outcomes cannot silently turn a regression into zero rows',async()=>{
  const {authoringEntry}=await import('../packages/runtime/providers/pilot/catalog/diagnostics.mjs');
  const {checkConstraints}=await import('../packages/runtime/providers/pilot/host/constraints.mjs');
  const source='pagerduty/workflow_finder';
  const {allowedValues,nullableFields}=authoringEntry(source);
  for(const field of ['comparison[].before','comparison[].after']){
    assert.deepEqual(allowedValues[field],['pass','fail','unknown']);
    assert.ok(nullableFields.includes(field));
    const review=value=>checkConstraints({},{operation:'compose',from:[
      {source,as:'test',where:[{field,value,op:'eq'}]}]});
    assert.equal(review('pass'),undefined);
    assert.equal(review('success').error,'incompatible_predicates');
  }
});

test('CLI diagnoses array projections without evaluating their contents',()=>{
  assert.throws(()=>compileSdk('query({},[process.exit()],{pageSize:4})',{explain:true}),/Argument 2.*object/);
});
