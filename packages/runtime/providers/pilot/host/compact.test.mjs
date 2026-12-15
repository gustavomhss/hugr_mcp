import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {AjvJsonSchemaValidator} from '@modelcontextprotocol/sdk/validation/ajv';
import {authoringSchema} from './authoring.mjs';
import {discovery} from './discovery.mjs';
import {parseDeclaration} from './declaration.mjs';
import {preparePilot} from './registry.mjs';
import {expandMetrics} from '../planner/shorthand.mjs';
import {compilerIssue} from '../planner/diagnostics.mjs';
import {compileProjection} from '../planner/compose.mjs';

const path=n=>fileURLToPath(new URL(n,import.meta.url));
const file=path('../../../examples/build-growth.json');
const host=JSON.parse(readFileSync(file));
const draft=path('../planner/examples/compose-compact.yaml');
const query=()=>parseDeclaration(readFileSync(draft,'utf8'));
const expect=[{metric:'cache.stageChange',op:'gt',value:0},{metric:'assets.netChange',op:'eq',value:0}];
const types={project:'string',stage:'string',slowerBySeconds:'number',growthBytes:'number'};

test('raw and named comparisons pin the same declaration without altering the source object',()=>{
  const raw=query(),initial=structuredClone(raw);
  const compact=compileProjection(raw,{inferOutput:true}).saved;
  assert.deepEqual(raw,initial);
  const explicit=query();
  explicit.output.fields=types;
  explicit.from[0].where[0]={field:'rows[].deltaSeconds',op:'gt',value:0};
  explicit.from[1].where[1]={field:'netBytes',op:'eq',value:0};
  assert.deepEqual(compact,compileProjection(explicit).saved);
  assert.deepEqual(compileProjection(compact).saved,compact);
  const before=compileProjection(raw).saved;
  assert.equal(before.intent.output.fields,undefined);
  assert.deepEqual(compileProjection(before,{inferOutput:true}).saved,before);
  const forged=structuredClone(compact);
  forged.intent.from[0].where=raw.from[0].where;
  assert.throws(()=>compileProjection(forged));
});

test('strict signed translation only for a source-owned numeric metric',()=>{
  const row={source:'aws-lambda/event_source_triage'};
  const lower=r=>expandMetrics({operation:'compose',from:[{...row,where:[r]}]}).from[0].where[0];
  for(const [op,reversed] of [['lt','gt'],['eq','eq'],['gt','lt']]){
    for(const value of [-6,0,7])assert.deepEqual(lower({metric:'openingChange',op,value}),
      {field:'rows[].boundaryDifference',op:reversed,value:value===0?0:-value});
  }
  for(const metric of ['stageChange','q.openingChange','notPublished',null])
    assert.throws(()=>lower({metric,op:'gt',value:5}),e=>compilerIssue(e).error==='invalid_metric');
  assert.throws(()=>lower({metric:'openingChange',op:'lt',value:{input:'cut'}}),e=>compilerIssue(e).error==='metric_literal');
  assert.throws(()=>lower({metric:'openingChange',field:'rows[].id',op:'eq',value:0}));
  for(const patch of [{extra:true},{value:'0'},{op:'approx'}]){
    const q=query();
    Object.assign(q.from[0].where[0],patch);
    assert.throws(()=>compileProjection(q));
  }
});

test('compact CLI publishes the grammar and pins inferred types in a ready plan and saved query',()=>{
  const cli=(mode,arg)=>JSON.parse(execFileSync(process.execPath,[path('../../../bin/local-pilot.mjs'),mode,file,arg,'--compact']));
  const schema=cli('schema','compose');
  assert.deepEqual(schema,authoringSchema(host,'compose',{compact:true}));
  const validate=new AjvJsonSchemaValidator().getValidator(schema);
  assert.equal(validate(query()).valid,true);
  const unknown=query();
  unknown.from[0].where[0].metric='openingChange';
  assert.equal(validate(unknown).valid,false);
  const plan=cli('plan',draft),saved=cli('save',draft);
  assert.equal(plan.digest,saved.digest);
  assert.deepEqual(plan.review.output.fields,types);
  assert.deepEqual(preparePilot(host,saved).save(),saved);
});

test('compact edits keep independent contracts and the previous confirmed plan intact',async t=>{
  const expectedOutput={pageSize:25,fields:types};
  const app=discovery(new Map([['scope',{host,expectedOutput,expectedComparisons:expect}]]),new Map(),{compact:true});
  t.after(()=>app.close());
  const call=async(name,args)=>(await app.tools.get(name).invoke(args)).structuredContent;
  const preview=(declaration,digest)=>call('preview_query',{scope:'scope',declaration,digest});
  const first=await preview(query());
  assert.equal(app.accepted,undefined);
  assert.deepEqual(first.confirmMetrics,expect.map(e=>e.metric));
  assert.deepEqual(first.review.output.fields,types);
  const saved=await call('confirm_query',{digest:first.review.digest,expect});
  assert.ok(saved.saved);
  const prior=app.accepted;
  const q=query();
  q.output.fields={...types,stage:'number'};
  assert.equal((await preview(q,saved.digest)).error,'output_contract_changed');
  delete q.output.fields;
  q.from[0].where[0].op='lt';
  assert.equal((await preview(q,saved.digest)).error,'intent_mismatch');
  assert.equal((await preview(q)).error,'stale_digest');
  assert.equal(app.accepted,prior);
  const correction=query();
  correction.from[1].where[0].value=3;
  const changed=await preview(correction,saved.digest);
  assert.equal(app.accepted,prior);
  const update=await call('confirm_query',{digest:changed.review.digest,expect});
  assert.equal(update.previousDigest,saved.digest);
  assert.notEqual(update.digest,saved.digest);
});
