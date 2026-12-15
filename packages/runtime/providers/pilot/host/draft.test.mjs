import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {composeWorkspace} from './discovery.mjs';
import {composeDraft} from './draft.mjs';
import {parseDeclaration} from './declaration.mjs';
import {catalogEntry} from '../catalog/diagnostics.mjs';
import {compileProjection,declaration} from '../planner/compose.mjs';

const path=n=>fileURLToPath(new URL(n,import.meta.url));
const host=JSON.parse(readFileSync(path('../../../examples/build-growth.json')));
const ids=['vercel/build_cache_health','vercel/artifact_storage_audit'];

test('the draft CLI emits a bare, editable compose file and no example business rule',()=>{
  const raw=execFileSync(process.execPath,[path('../../../bin/local-pilot.mjs'),'draft',...ids],{encoding:'utf8'});
  const query=parseDeclaration(raw);
  assert.deepEqual(query,composeDraft(ids).declaration);
  assert.deepEqual(query.from,ids.map((source,i)=>({as:'s'+(i+1),source})));
  assert.deepEqual(compileProjection(query).ids,ids);
  query.from[0].where=[{metric:'stageChange',op:'gt',value:12}];
  query.select={stage:'s1.rows[].stage',growth:'s2.knownGrowth'};
  assert.equal(compileProjection(query).saved.intent.from[0].where[0].field,'rows[].deltaSeconds');
});

test('starter columns resolve to published paths across the registry, including repeated aliases',()=>{
  const {sources,capabilities}=catalogEntry();
  for(const source of [...sources,...capabilities]){
    const {declaration:query,choices}=composeDraft([source,source]);
    declaration.parse(query);
    const {input,fields}=catalogEntry(source);
    for(const [i,{as}] of query.from.entries()){
      const value=Object.values(query.select)[i];
      assert.ok(value.startsWith(as+'.'));
      assert.ok(Object.hasOwn(fields,value.slice(as.length+1)));
      assert.deepEqual(choices[as].requiredArgs??[],input.required??[]);
      for(const {on} of choices[as].rowIdentities??[]){
        assert.ok(on.some(k=>k.includes('[]')));
        for(const k of on)assert.ok(['string','number'].includes(fields[k]));
      }
    }
  }
  const focus=composeDraft(['cost.selected_resource_usage_billed.v1']);
  assert.equal(focus.choices.s1.requireCurrency,'uppercase');
  assert.equal(focus.declaration.from[0].require,undefined);
  for(const bad of [null,[],[ids[0]],['private','unknown'],Array(7).fill(ids[0]),[null,ids[1]]])
    assert.throws(()=>composeDraft(bad));
});

test('catalog drafts require opt-in and selected sources, and preview without any reads',async t=>{
  const config={host,deps:{fetchImpl(){assert.fail('unexpected read');}}};
  const ordinary=composeWorkspace(config);
  const app=composeWorkspace(config,new Map(),{drafts:true});
  t.after(()=>{ordinary.close();app.close();});
  const call=async(name,args)=>(await app.tools.get(name).invoke(args)).structuredContent;
  const source={sources:ids};
  assert.equal(ordinary.tools.get('catalog').descriptor.inputSchema.properties.draft,undefined);
  assert.deepEqual(await call('catalog',source),(await ordinary.tools.get('catalog').invoke(source)).structuredContent);
  assert.ok((await call('catalog',{sources:[ids[0],'stripe/price_migration_verifier'],draft:true})).error);
  const {draft}=await call('catalog',{...source,draft:true});
  assert.deepEqual(draft,composeDraft(ids));
  assert.equal(draft.choices.s1.metrics.stageChange,'rows[].deltaSeconds');
  assert.ok(draft.choices.s2.arrays.includes('rows[]'));
  assert.deepEqual(draft.choices.s1.rowIdentities[0].on,['project','rows[].stage']);
  const preview=await call('preview_query',{declaration:draft.declaration});
  assert.equal(preview.saved,false);
  assert.ok(preview.review.digest);
  assert.equal(app.accepted,undefined);
});
