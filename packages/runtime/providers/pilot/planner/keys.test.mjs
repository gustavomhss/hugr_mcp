import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {preparePilot} from '../host/registry.mjs';
import {compileProjection} from './compose.mjs';
import {identityKeys} from './keys.mjs';

const host=()=>JSON.parse(readFileSync(new URL('../../../examples/build-growth.json',import.meta.url),'utf8'));
const cache='vercel/build_cache_health',assets='vercel/artifact_storage_audit';
const mapping={[cache]:['project','rows[].stage'],[assets]:['project','rows[].key']};
const query=()=>({operation:'compose',from:[{as:'c',source:cache},{as:'a',source:assets}],
  select:{stage:'c.rows[].stage',delta:'a.rows[].delta'},limit:4});
const compact={inferKeys:true};

test('identity metadata references published non-boolean fields',()=>{
  const {sources,capabilities}=catalogEntry();
  for(const source of [...sources,...capabilities])for(const {on} of identityKeys(source)){
    const {fields}=catalogEntry(source);
    assert.ok(on.every(p=>['number','string'].includes(fields[p])),source);
  }
});

test('same-source compound identity is opt-in and pinned like explicit keys',()=>{
  const raw=query();
  raw.from[1].source=cache;
  raw.select.delta='a.rows[].deltaSeconds';
  const explicit=structuredClone(raw);
  for(const s of explicit.from)s.on=mapping[cache];
  assert.throws(()=>compileProjection(raw),/explicit_key_required/);
  const {saved}=compileProjection(raw,compact);
  assert.deepEqual(saved,compileProjection(explicit).saved);
  assert.equal(raw.from[0].on,undefined);
  assert.deepEqual(compileProjection(saved).saved,saved);
  delete saved.intent.from[0].on;
  assert.throws(()=>compileProjection(saved,compact),/unpaired_key/);
  raw.from[1].on=['rows[].stage'];
  assert.throws(()=>compileProjection(raw,compact),/unpaired_key/);
});

test('a selected operator relation links different row names with one or both keys omitted',async()=>{
  const raw=query(),config=host();
  config.keyRelations=[mapping];
  const records=config.sources.find(s=>s.id===assets).options;
  for(const snapshot of [records.baseline,records.revised])snapshot.rows[0].key='compile';
  assert.throws(()=>preparePilot(config,raw),/explicit_key_required/);
  const planned=preparePilot(config,raw,0,compact);
  assert.deepEqual(planned.plan.join,[{as:'c',on:mapping[cache]},{as:'a',on:mapping[assets]}]);
  raw.from[1].on=mapping[assets];
  assert.deepEqual(preparePilot(config,raw,0,compact).save(),planned.save());
  delete config.keyRelations;
  const run=preparePilot(config,planned.save()).open();
  try{
    const call=async name=>(await run.tools.get(name).invoke({},new AbortController().signal)).structuredContent.findings;
    assert.equal((await call('smart_query_saved')).matchedRows,1);
    const {rows}=await call('smart_query_page');
    assert.deepEqual(rows.map(({stage,delta})=>[stage,delta]),[['compile',30]]);
  }finally{run.close();}
});

test('unrelated arrays, ambiguous or invalid operator maps and unrelated types never imply keys',()=>{
  const raw=query(),config=host();
  assert.throws(()=>preparePilot(config,raw,0,compact),/explicit_key_required/);
  config.keyRelations=[mapping,{[cache]:['rows[].stage'],[assets]:['rows[].label']}];
  assert.throws(()=>preparePilot(config,raw,0,compact),/explicit_key_required/);
  raw.from[0].on=mapping[cache];
  assert.deepEqual(preparePilot(config,raw,0,compact).plan.join[1].on,mapping[assets]);
  for(const invalid of [[],[{}],[{...mapping,other:['id']}],[{...mapping,[assets]:['project','rows[].delta']}],
    [{...mapping,[cache]:['project','unknown']}],[{...mapping,[assets]:['project','project']}]])
    assert.throws(()=>preparePilot({...config,keyRelations:invalid},raw,0,compact),/invalid_key_relations/);
  config.keyRelations=[mapping];
  raw.select.delta='a.byLabel[].knownGrowth';
  assert.throws(()=>preparePilot(config,raw,0,compact),/unpaired_key/);
});

test('the full checkout tuple pairs exactly two portable measurements with one explicit anchor',()=>{
  const source='http.route_sample_p95.v1';
  const {on}=identityKeys(source)[0];
  const raw={operation:'compose',from:[{as:'a',source,on},{as:'b',source:'release.success_report.v1'}],
    select:{after:'a.after',count:'b.after'},limit:1};
  assert.deepEqual(compileProjection(raw,compact).steps[1].on,on);
  assert.throws(()=>compileProjection({...raw,select:{after:'a.after'}},compact),/unused_source/);
  raw.from[0].on=['scope'];
  assert.throws(()=>compileProjection(raw,compact),/unpaired_key/);
  delete raw.from[0].on;
  assert.ok(compileProjection(raw,compact).steps.every(s=>!s.on));
});
