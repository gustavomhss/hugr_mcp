import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseDeclaration } from './declaration.mjs';
import { preparePilot } from './registry.mjs';
import { compilerIssue } from '../planner/diagnostics.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const shop=path('../../../examples/pilot/shop.json');
const build=path('../../../examples/build-growth.json');
const read=name=>parseDeclaration(readFileSync(path('../planner/examples/'+name+'.yaml'),'utf8'));
function rejected(file,query,expectedPath,code) {
  const host=JSON.parse(readFileSync(file,'utf8'));
  let issue;
  assert.throws(()=>preparePilot(host,query),error=>{
    issue=compilerIssue(error);
    assert.equal(issue?.error,code);
    assert.equal(issue.path,expectedPath);
    assert.ok(issue.expected && issue.hint);
    assert.doesNotMatch(JSON.stringify(issue),/privateMarker|job4|store/);
    return true;
  });
  return issue;
}

test('correlation diagnostics locate invalid filters, bounds, streams and dimensions',()=>{
  const q=read('failed-after-release');
  const [first,next]=q.sequence;
  for (const [patch,location] of [
    [{by:'privateMarker'},'by'],[{outcome:'privateMarker'},'outcome'],[{groupBy:['privateMarker']},'groupBy'],
    [{sequence:[{...first,withinSeconds:3},next]},'sequence[0].withinSeconds'],
    [{sequence:[first,{...next,withinSeconds:0}]},'sequence[1].withinSeconds'],
    [{sequence:[first,{...next,state:'privateMarker'}]},'sequence[1].state'],
    [{sequence:[first,{...next,from:'privateMarker'}]},'sequence[1].from'],
    [{sequence:[first,{...next,privateMarker:1}]},'sequence[1]'],
    [{sequence:[first,{...first,withinSeconds:1}]},'sequence'],
  ]) rejected(shop,{...q,...patch},location,'invalid_correlation');
  rejected(shop,{...q,output:{view:'rows',fields:['ref']}},'output.limit','invalid_request');
  rejected(shop,{...q,output:{...q.output,limit:0}},'output.limit','invalid_page_limit');
  rejected(shop,{...q,output:{...q.output,fields:'privateMarker'}},'output.fields','invalid_request');
  rejected(shop,{...q,use:['privateMarker','privateMarker']},'use','invalid_request');
  assert.equal(compilerIssue(new TypeError('invalid_correlation')),undefined);
  assert.equal(compilerIssue(new Error('privateMarker')),undefined);
});

test('composition paths omit private aliases, values, record keys and unknown properties',()=>{
  for (const [edit,location,code='invalid_composition'] of [
    [q=>q.limit='privateMarker','limit'],
    [q=>q.from[0].where[0].op='privateMarker','from[0].where[0].op'],
    [q=>q.from[1].on='privateMarker','from[1].on'],
    [q=>q.from[0].privateMarker=true,'from[0]'],
    [q=>q.select.privateMarker={},'select'],
    [q=>q.from[0].args={privateMarker:{}},'from[0].args'],
    [q=>q.inputs={privateMarker:{type:'privateMarker'}},'inputs'],
    [q=>q.from[0].source='privateMarker','from[0].source','unknown_source'],
    [q=>q.from[1].on=['privateMarker'],'from[1].on[0]','unknown_key_field'],
    [q=>q.from[0].where[0].value='privateMarker','from[0].where[0].value','invalid_predicate'],
    [q=>q.from[0].where[0].value={input:'privateMarker'},'from[0].where[0].value.input','unknown_input'],
    [q=>q.select.project='privateMarker.field','select[0]','unknown_field'],
  ]) {
    const q=read('compose-build');
    edit(q);
    rejected(build,q,location,code);
  }
});

test('plan rejects array groupBy, suggests an equivalent scalar and accepts the explicit correction',t=>{
  const dir=mkdtempSync(join(tmpdir(),'pilot-group-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'privateMarker.json');
  const q=read('failed-after-release');
  writeFileSync(file,JSON.stringify({...q,groupBy:['route']}));
  const result=spawnSync(process.execPath,[path('../../../bin/local-pilot.mjs'),'plan',shop,file],{encoding:'utf8'});
  assert.equal(result.status,1);
  assert.equal(result.stderr,'');
  const issue=JSON.parse(result.stdout);
  assert.equal(issue.ready,false);
  assert.equal(issue.error,'invalid_correlation');
  assert.equal(issue.path,'groupBy');
  assert.match(issue.expected,/one string.*revision.*route/);
  assert.match(issue.hint,/groupBy: route/);
  assert.doesNotMatch(result.stdout,/privateMarker|store/);
  const {plan}=preparePilot(JSON.parse(readFileSync(shop,'utf8')),q);
  assert.equal(plan.ready,true);
  assert.equal(plan.providerReads,0);
});
