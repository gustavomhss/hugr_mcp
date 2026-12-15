import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {composeWorkspace,savedLibrary} from './discovery.mjs';
import {semanticReview} from './semantic.mjs';
import {compileProjection} from '../planner/compose.mjs';
import {parseDeclaration} from './declaration.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const selection=path('../../../examples/build-growth.json');
const host=JSON.parse(readFileSync(selection));
const file=path('../planner/examples/compose-build.yaml');
const declaration=parseDeclaration(readFileSync(file,'utf8'));
const pin=compileProjection(declaration,{inferOutput:true}).saved;
const keys={cache:['project'],assets:['project']};
const filters=pin.intent.from.flatMap(step=>['where','require'].flatMap(kind=>
  (step[kind]??[]).map(rule=>({as:step.as,kind,...rule}))));

test('host expectations bind a compact preview and confirmation without echoing the question',async t=>{
  const userIntent={question:'PrivateText. Compare project totals.',keys,filters};
  const app=composeWorkspace({host,userIntent});
  t.after(()=>app.close());
  const call=async(name,args)=>(await app.tools.get(name).invoke(args)).structuredContent;
  const wrong=structuredClone(declaration);
  wrong.from[0].where[0].value=77;
  const blocked=await call('preview_query',{declaration:wrong});
  assert.equal(blocked.error,'intent_mismatch');
  assert.deepEqual(blocked.semantic.issues.map(i=>i.code),['extra_filter','missing_filter']);
  assert.equal(app.accepted,undefined);
  const preview=await call('preview_query',{declaration});
  assert.equal(preview.review.semantic.blocked,false);
  assert.doesNotMatch(JSON.stringify(preview),/PrivateText/);
  const expect=preview.confirmMetrics.map(metric=>({metric,op:metric.endsWith('netChange')?'eq':'gt',value:0}));
  const result=await call('confirm_query',{digest:preview.review.digest,expect});
  assert.equal(result.saved,true);
  assert.equal(result.semantic.digest,result.digest);
  assert.deepEqual(result.semantic.issues,[]);
});

test('the library checks the saved plan before opening it and preserves a failed selection',async t=>{
  const lib=savedLibrary({host,userIntent:{keys:{cache:['rows[].stage']}}},[pin]);
  t.after(()=>lib.close());
  const open=async()=> (await lib.tools.get('open_saved').invoke({digest:pin.digest})).structuredContent;
  const blocked=await open();
  assert.equal(blocked.error,'intent_mismatch');
  assert.equal(blocked.terminal,true);
  assert.equal(lib.accepted,undefined);
  assert.deepEqual(blocked,await open());
  assert.equal(blocked.semantic.issues[0].code,'join_key_mismatch');
});

test('advisory review never edits a plan and explicit mismatches take precedence over the advice cap',()=>{
  const before=structuredClone(pin);
  const result=semanticReview(pin,{question:'deltaSeconds > 7'});
  assert.equal(result.blocked,false);
  assert.equal(result.issues[0].code,'unrequested_threshold');
  const conflict=semanticReview(pin,{filters:Array(30).fill(filters[0])});
  assert.equal(conflict.blocked,true);
  assert.equal(conflict.truncated,true);
  assert.equal(conflict.issues.length,16);
  assert.deepEqual(pin,before);
});

test('CLI rejects an inconsistent file before saving and reports an advisory on plan',t=>{
  const dir=mkdtempSync(join(tmpdir(),'hugr-intent-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const spec=join(dir,'intent.json');
  const run=(mode,intent)=>{
    writeFileSync(spec,JSON.stringify(intent));
    return spawnSync(process.execPath,[path('../../../bin/local-pilot.mjs'),mode,selection,file,'--compact','--intent',spec],{encoding:'utf8'});
  };
  const plan=run('plan',{question:'deltaSeconds > 7'});
  assert.equal(plan.status,0,plan.stderr);
  assert.equal(JSON.parse(plan.stdout).review.semantic.issues[0].code,'unrequested_threshold');
  const rejected=run('save',{filters:[]});
  assert.equal(rejected.status,1);
  assert.equal(rejected.stdout,'');
  assert.equal(JSON.parse(rejected.stderr).error,'intent_mismatch');
});

test('review context thresholds only with explicit empty-result semantics and preserve real guards',()=>{
  const query=structuredClone(declaration);
  delete query.from[0].on;
  delete query.from[1].on;
  query.from[1].require.push({field:'knownGrowth',op:'gt',value:42});
  const {saved}=compileProjection(query);
  const question='Apply scalar filters. Return zero rows when no value matches.';
  const findings=semanticReview(saved,{question});
  assert.equal(findings.blocked,false);
  assert.deepEqual(findings.issues.map(i=>[i.code,i.field]),[['context_filter_as_guard','knownGrowth']]);
  assert.deepEqual(semanticReview(saved,{question:'Withhold if growth is insufficient.'}).issues,[]);
  assert.deepEqual(semanticReview(saved,{question,filters:[...filters,
    {as:'assets',kind:'require',field:'knownGrowth',op:'gt',value:42}]}).issues,[]);
});
