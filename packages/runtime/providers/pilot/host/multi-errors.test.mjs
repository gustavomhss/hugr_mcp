import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {discovery} from './discovery.mjs';
import {parseDeclaration} from './declaration.mjs';
import {preparePilot} from './registry.mjs';
import {compilerIssue} from '../planner/diagnostics.mjs';
import {compileProjection} from '../planner/compose.mjs';

const host=JSON.parse(readFileSync(new URL('../../../examples/build-growth.json',import.meta.url)));
const query=()=>parseDeclaration(readFileSync(new URL('../planner/examples/compose-build.yaml',import.meta.url),'utf8'));
function rejected(q){
  let result;
  assert.throws(()=>preparePilot(host,q),error=>{
    result=compilerIssue(error,{all:true});
    assert.ok(result);
    assert.deepEqual(compilerIssue(error),result.issues?.[0]??result);
    assert.doesNotMatch(JSON.stringify(result),/privateMarker/);
    return true;
  });
  return result;
}

test('a bad metric, missing join key and bad projection get one repair turn without a read',async t=>{
  const q=query();
  delete q.from[0].on;
  q.from[1].where[1]={metric:'privateMarker',op:'eq',value:0};
  q.select.privateMarker='cache.privateMarker';
  const before=structuredClone(q);
  const report=rejected(q);
  assert.deepEqual(report.issues.map(i=>i.path),['from[1].where[1]','select[4]','from[0].on']);
  assert.equal(report.error,'invalid_metric');
  assert.ok(report.issues.every(i=>i.expected&&i.hint));
  assert.deepEqual(before,q);
  let reads=0;
  const app=discovery(new Map([['workspace',{host,deps:{fetch:()=>reads++}}]]),new Map(),{compact:true});
  t.after(()=>app.close());
  const preview=async declaration=>(await app.tools.get('preview_query').invoke({scope:'workspace',declaration})).structuredContent;
  assert.deepEqual(await preview(q),report);
  assert.equal(app.accepted,undefined);
  assert.ok((await preview(query())).review);
  assert.equal(reads,0);
});

test('report independent type, metric and guard failures at original indexes',()=>{
  const q=query();
  q.from[0].where.push({metric:'privateMarker',op:'eq',value:0});
  q.from[0].where.push({field:'project',op:'eq',value:123});
  q.from[1].require[0].field='rows[].key';
  const report=rejected(q);
  assert.deepEqual(report.issues.map(i=>i.path),['from[0].where[1]','from[0].where[2].value','from[1].require[0].field']);
});

test('schema paths are deduplicated, bounded and never reflect submitted names',()=>{
  const q=query();
  q.from[0].where=Array.from({length:8},()=>({field:'project',op:'privateMarker',value:'privateMarker'}));
  q.from[1].on='privateMarker';
  q.select.privateMarker={};
  const report=rejected(q);
  assert.equal(report.truncated,true);
  assert.equal(new Set(report.issues.map(i=>i.path)).size,8);
  assert.ok(JSON.stringify(report).length<4096);
});

test('a single issue and saved plan failures retain the original contract',()=>{
  const q=query();
  const pin=compileProjection(q).saved;
  q.from[0].where[0].value='privateMarker';
  assert.equal(rejected(q).issues,undefined);
  pin.intent.from[0].where[0].op='privateMarker';
  pin.intent.select.privateMarker={};
  assert.equal(rejected(pin).issues,undefined);
});
