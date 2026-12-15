import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tasks,stress} from './scale-library/cases.mjs';
import {batch,batches} from './scale-library/batch.mjs';
import {batch as partition,batches as partitions} from './scale-library/dense.mjs';
import {vendorData} from './checkout/cases.mjs';
import {read,grade,arms} from './scale-library/score.mjs';
import {oracle} from './scale-library/oracle.mjs';
const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {plans,widePlans,records,exportsData,prompt,session,saved,data}=await import('./scale-library/session.mjs');
const {controls}=await import('./scale-library/control.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');
const {hash}=await import('./blind/session.mjs');

test('official Stripe and Sentry captures match every generated payment, served request and order',()=>{
  for(const [list,ids,source] of [[records,batches,batch],[exportsData,partitions,partition]]){
    assert.deepEqual(list.map(r=>r.id),ids);
    for(const r of list){
      assert.equal(r.versions['@stripe/mcp'],'0.2.4');
      assert.equal(r.versions['@sentry/mcp-server'],'4.8.0');
      const raw=vendorData(source(r.id));
      assert.deepEqual(r.payments,raw.payments);
      for(const k of ['order','served'])assert.deepEqual(r[k].results.map(x=>x.values),raw[k]);
    }
  }
  const {evidence:e}=data('cascade');
  assert.deepEqual([e.orders.length,e.requests.length,e.attempts.length],[72,76,272]);
  const refs=[...e.orders,...e.requests,...e.attempts].map(r=>r.ref);
  assert.equal(new Set(refs).size,refs.length);
});

test('192 distinct sequences per library with a real no-match case and two independent order algorithms',async()=>{
  assert.equal(plans.length,192);
  assert.equal(new Set(widePlans().map(p=>p.digest)).size,192);
  assert.deepEqual(widePlans().map(p=>p.intent.sequence),plans.map(p=>p.intent.sequence));
  for(const [id,count,minor] of [['return',6,94662],['pending',5,66401],['quiet',0,0],['absent',3,33432],
    ['cascade',29,525335],['delayed',24,452752]]){
    const r=oracle(data(id).evidence,tasks[id]??stress[id]);
    assert.deepEqual([r.count,r.minor],[count,minor]);
  }
  assert.deepEqual(oracle(data('conflict').evidence,tasks.conflict),{decision:'unknown'});
  await controls();
  await controls(true);
});

function verifyTrace(id,arm,r){
  const spec=tasks[id]??stress[id];
  const calls=r.turns.flatMap(t=>t.calls);
  const run=calls.find(c=>c.name==='run_saved');
  if(id==='absent'){assert.equal(run,undefined);return;}
  const pageSize=arm==='wide'?25:1;
  assert.equal(run.args.digest,saved(spec,pageSize).digest);
  const {evidence}=data(id);
  const index=new Map([...evidence.requests,...evidence.attempts].map(e=>[e.ref,e]));
  for(const page of calls.flatMap(c=>c.data?.pages??[])){
    assert.ok(page.rows.length<=pageSize);
    for(const row of page.rows){
      const o=evidence.orders.find(o=>o.ref===row.ref);
      assert.equal(row.amountMinor,o.amountMinor);
      assert.equal(row.trace.length,4);
      for(const [i,{ref,at}] of row.trace.entries()){
        const event=index.get(ref);
        assert.equal(event.order,row.ref);
        assert.equal(event.at,at);
        assert.ok(at<=evidence.scope.cutoff);
        if(i===0){
          assert.equal(event.revision,evidence.scope[spec.revision]);
          assert.equal(row.route,event.route);
        }else{
          assert.equal(event.state,['failed',spec.middle,'captured'][i-1]);
          const gap=at-row.trace[i-1].at;
          assert.ok(gap>0&&gap<=spec.windows[i-1]);
        }
      }
    }
  }
}

const frozen=JSON.parse(readFileSync(new URL('./scale-library/results.json',import.meta.url)));
for(const arm of [...arms,'wide'])test(arm+' / independent scoring, exact transcript and evidence',async()=>{
  for(const id of Object.keys({...tasks,...stress})){
    if((arm==='wide'&&!stress[id])||(id==='absent'&&arm!=='saved'))continue;
    const r=read(id,arm);
    assert.equal(r.question,prompt(arm,id));
    assert.deepEqual({hash:hash(r),...grade(id,arm,r)},frozen[id+'-'+arm]);
    assert.equal(r.stop,'answer');
    await replayCalls(r,fn=>session(arm,id,fn));
    if(arm==='saved'||arm==='wide')verifyTrace(id,arm,r);
  }
});
