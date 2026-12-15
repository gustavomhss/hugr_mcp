import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {ids,stores,generate} from './checkout/cases.mjs';
import {oracle,decide} from './checkout/oracle.mjs';
import {reference} from './checkout/reference.mjs';
import plan from './checkout/saved.json' with {type:'json'};

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {lines,input,artifacts,score}=await import('./checkout/evaluate.mjs');
const {answerPrompt,authorPrompt,digest,sqlRows}=await import('./checkout/model.mjs');
const {save,queryResults}=await import('./checkout/pilot.mjs');
const {batch,grade}=await import('./checkout/stores.mjs');
const read=name=>lines(new URL('./checkout/receipts/'+name+'.jsonl',import.meta.url));
const captures=read('data'),tenants=read('stores'),setup=read('setup'),reuse=read('reuse');
const saved=save(plan);
const checkInference=(record,prompt)=>{
  assert.equal(record.promptHash,digest(prompt));
  assert.equal(record.usage.cost,0);
  assert.equal(record.usage.provider,'Meta');
  assert.ok(record.usage.inputTokens>0&&record.usage.outputTokens>0);
};

test('checkout authoring retains the missing catalog incident and both failed repairs',()=>{
  const initial=lines(new URL('./checkout/initial.jsonl',import.meta.url));
  assert.deepEqual(initial.map(r=>r.valid),[false,false,false]);
  assert.deepEqual(setup.map(r=>r.arm),['guided','sql','plain']);
  for(const row of setup) {
    const prompt=authorPrompt(row.arm);
    assert.doesNotMatch(prompt,/undefined|O000|99712|115967/);
    checkInference(row.trials[0],prompt);
    if(row.arm==='sql') continue;
    assert.equal(row.valid,false);
    const [first,repair]=row.trials;
    checkInference(repair,prompt+'\nPrevious submission: '+JSON.stringify(first.value)+'\nRejected: '+first.rejection+'. Repair once.');
    for(const t of row.trials) {
      assert.deepEqual(t.value.groupBy,['route']);
      assert.throws(()=>save(t.value),/invalid_correlation/);
    }
  }
});

test('five controlled cases replay the submitted answers, prompts and exact vendor inputs',async()=>{
  assert.deepEqual(captures.map(c=>c.id),ids);
  assert.equal(reuse.length,20);
  for(const [i,c] of captures.entries()) {
    const {e,raw}=input(c);
    const truth=oracle(e);
    assert.equal(truth.minor,[99712,115967,0,null,null][i]);
    assert.deepEqual(reference(e),truth);
    const results=reuse.filter(r=>r.id===c.id);
    const header=results.find(r=>!r.arm);
    assert.equal(header.rawHash,digest(raw));
    assert.deepEqual(header.truth,truth);
    assert.deepEqual(header.reference.value,truth);
    const data=await queryResults(e,saved);
    assert.equal(data.summary.matchedOrders,truth.count);
    assert.equal(data.summary.orderValueMinor,truth.minor);
    if(truth.count!==null) assert.deepEqual(decide(data.pages.flatMap(p=>p.rows)),truth);
    for(const arm of ['plain','guided','official']) {
      const result=results.find(r=>r.arm===arm);
      checkInference(result,answerPrompt(arm,e.scope,arm==='official'?raw:data));
      assert.deepEqual(score(result.value,truth),result.score);
      assert.equal(result.score.exact,!(c.id==='cobalt'&&arm==='official'));
      assert.equal(result.score.decision,true);
    }
  }
});

test('actual SQLite submission reproduces both false zeroes and the withheld results',()=>{
  const {sql}=artifacts(setup);
  const script=read('sql');
  assert.deepEqual(script.map(s=>s.id),[...ids,...stores]);
  for(const [i,c] of [...captures,...tenants].entries()) {
    const {e}=input(c);
    const truth=oracle(e);
    assert.deepEqual(reference(e),truth);
    const value=decide(sqlRows(sql.sql,e));
    assert.deepEqual(value,script[i].value);
    assert.deepEqual(score(value,truth),script[i].score);
    assert.equal(script[i].score.exact,[2,3,4].includes(i));
  }
});

test('four-store replay preserves tenant isolation and the four missed orders',async()=>{
  const {prompt,truth,calls}=await batch(tenants);
  const [header,...results]=read('multi');
  assert.deepEqual(header,{truth,calls,rawHash:digest(tenants)});
  assert.deepEqual(results.map(r=>r.arm).sort(),['guided','official','plain']);
  for(const result of results) {
    checkInference(result,prompt(result.arm));
    assert.deepEqual(grade(result.value,truth),result.score);
    assert.equal(result.score.exact,result.arm!=='official');
  }
  const direct=results.find(r=>r.arm==='official').value;
  assert.deepEqual(stores.map(s=>truth[s].count-direct[s].count),[0,2,2,0]);
  assert.deepEqual(stores.map(s=>truth[s].minor-direct[s].minor),[0,19328,26236,0]);
});

test('independent endpoint script, exhaustive enumeration and saved query agree across seeds',async()=>{
  for(let i=0;i<12;i++) {
    const e=generate(4400+i,'normal',3);
    const truth=oracle(e);
    assert.deepEqual(reference(e),truth);
    const {pages}=await queryResults(e,saved);
    assert.deepEqual(decide(pages.flatMap(p=>p.rows)),truth);
  }
});
