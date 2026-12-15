import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {session}=await import('./direction/run.mjs');
const {pool,question,ids}=await import('./direction/cases.mjs');
const {expected,unknown}=await import('./direction/criteria.mjs');
const {savedLibrary,discovery}=await import('../../packages/runtime/providers/pilot/host/discovery.mjs');
const {withTools}=await import('./autonomous/session.mjs');
const {checkStream,pages,rows}=await import('./output-trial/check.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');
const {hash}=await import('./blind/session.mjs');
const json=file=>JSON.parse(readFileSync(new URL(file+'.json',import.meta.url),'utf8'));
const events=r=>r.turns.flatMap(t=>t.calls);
const original=()=>events(json('./output-trial/receipts/surplus-author')).find(c=>c.name==='save_query').args;
const expect=(id,as='ev')=>[{metric:as+'.openingChange',op:id==='up'?'gt':'lt',value:id==='up'?6:-6}];
const variant=id=>{
  const args=original();
  const q=args.declaration;
  Object.assign(q.from[0].where[0],id==='up'?{op:'lt',value:-6}:{op:'gt',value:6});
  q.output.pageSize=6;
  return args;
};
const unique=xs=>[...new Set(xs)].sort();

function grade(id,reuse,actions,saved){
  const w=expected[id][reuse?'reuse':'author'];
  const runs=pages(actions,'smart_query_saved');
  assert.equal(runs.length,1);
  const {args,data:{findings:s}}=runs[0];
  assert.equal(s.digest,saved.digest);
  const {inputs,output}=saved.intent;
  assert.deepEqual(output.fields,{fila:'string',diferenca:'number',atraso:'number'});
  assert.equal(output.pageSize,6);
  assert.equal(output.coverage,'verified');
  assert.equal(output.auditKeys,true);
  const [[name,{type,min,max}]]=Object.entries(inputs);
  assert.deepEqual([type,min,max],['integer',0,600]);
  assert.deepEqual(args,{[name]:reuse?120:98});
  assert.equal(s.status,'partial');
  assert.equal(s.matchedRows,null);
  assert.equal(s.verifiedRows,Object.keys(w.rows).length);
  assert.equal(s.auditRows,24);
  const data=pages(actions,'smart_query_page'),audit=pages(actions,'smart_query_audit');
  checkStream(data,s.verifiedRows,6,s.reportId,true);
  checkStream(audit,24,6,s.reportId);
  assert.deepEqual(Object.fromEntries(rows(data).map(r=>[r.fila,[r.diferenca,r.atraso]])),w.rows);
  assert.equal(rows(data).reduce((n,r)=>n+Math.abs(r.diferenca),0),w.sum);
  const keys=state=>unique(rows(audit).filter(r=>r.state===state&&r.identity?.fila).map(r=>r.identity.fila));
  assert.deepEqual(keys('indeterminate'),unknown);
  assert.deepEqual(keys('included'),Object.keys(w.rows).sort());
  assert.equal(keys('excluded').length,w.excluded);
}

test('previous false negative gets an independent counterexample before any plan is opened',async()=>{
  await session(false,[],async({call,author})=>{
    const {review,saved}=await call('save_query',original());
    assert.equal(saved,false);
    assert.equal(author.accepted,undefined);
    const boundary=review.filters.find(f=>f.metric==='ev.openingChange');
    assert.equal(boundary.meaning,'ev.openingChange < -5');
    assert.equal((await call('confirm_query',{digest:review.digest,expect:[{metric:'ev.openingChange',op:'gt',value:5}]})).error,'intent_mismatch');
    assert.equal(author.accepted,undefined);
    assert.equal((await call('confirm_query',{digest:review.digest,expect:[]})).error,'stale_review');
    const a=await call('save_query',variant('up'));
    const b=await call('save_query',variant('down'));
    assert.equal((await call('confirm_query',{digest:a.review.digest,expect:expect('up')})).error,'stale_review');
    const confirmed=await call('confirm_query',{digest:b.review.digest,expect:expect('down')});
    assert.equal(confirmed.saved,true);
    const old=author.accepted;
    const change=await call('revise_query',{digest:old.saved.digest,declaration:variant('up').declaration});
    assert.equal(author.accepted,old);
    const wrong=await call('confirm_query',{digest:change.review.digest,expect:expect('down')});
    assert.equal(wrong.error,'intent_mismatch');
    assert.notEqual(wrong.counterexample.matched,wrong.counterexample.wanted);
    assert.equal(author.accepted,old);
  });
});

test('offline controls / both directions, matching source names and columns, two batches, independent operator checks',async()=>{
  const plans=[];
  for(const id of ids)await session(false,[],async({call,author})=>{
    const {review}=await call('save_query',variant(id));
    assert.ok((await call('confirm_query',{digest:review.digest,expect:expect(id)})).saved);
    plans.push(author.accepted.saved);
  });
  for(const reuse of [false,true])for(const [i,id] of ids.entries()){
    const f={...pool(reuse),expectedComparisons:expect(id)};
    const open=fn=>withTools(savedLibrary(f,plans,{review:true}),fn,{current:true});
    await open(async({call,author})=>{
      const bad=await call('open_saved',{digest:plans[1-i].digest});
      assert.equal(bad.issues[0].reason,'intent_mismatch');
      assert.equal(author.accepted,undefined);
    });
    await open(async({call,author})=>{
      const {queries}=await call('list_saved',{});
      assert.equal(unique(queries.map(q=>q.comparisons[0])).length,2);
      const actions=[];
      const run=async(name,args)=>{
        const data=await call(name,args);
        actions.push({name,args,data});
        assert.ok(data.findings,JSON.stringify(data));
        return data.findings;
      };
      assert.ok((await call('open_saved',{digest:plans[i].digest})).opened);
      const {reportId}=await run('smart_query_saved',{atrasoMin:reuse?120:98});
      for(const name of ['smart_query_page','smart_query_audit']){
        let cursor;
        do{
          assert.ok(actions.length<7);
          ({next:cursor}=await run(name,{reportId,...cursor?{cursor}:{}}));
        }while(cursor);
      }
      grade(id,reuse,actions,author.accepted.saved);
    });
  }
});
