import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {archived:session}=await import('./direction/archived.mjs');
const {pool,question,ids,nextQuestion,mirrored}=await import('./direction/cases.mjs');
const {expected,unknown,mirroredExpected}=await import('./direction/criteria.mjs');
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

function grade(id,reuse,actions,saved,followup=false){
  const w=(followup?mirroredExpected:expected)[id][reuse?'reuse':'author'];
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
  assert.deepEqual(args,{[name]:followup?(reuse?125:101):(reuse?120:98)});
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
  for(const followup of [false,true])for(const reuse of [false,true])for(const [i,id] of ids.entries()){
    const f={...(followup?mirrored:pool)(reuse),expectedComparisons:expect(id)};
    const open=fn=>withTools(savedLibrary(f,plans,{review:true}),fn,{current:true});
    await open(async({call,author})=>{
      const bad=await call('open_saved',{digest:plans[1-i].digest,expect:expect(ids[1-i])});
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
      assert.ok((await call('open_saved',{digest:plans[i].digest,expect:expect(id)})).opened);
      const {reportId}=await run('smart_query_saved',{atrasoMin:followup?(reuse?125:101):(reuse?120:98)});
      for(const name of ['smart_query_page','smart_query_audit']){
        let cursor;
        do{
          assert.ok(actions.length<7);
          ({next:cursor}=await run(name,{reportId,...cursor?{cursor}:{}}));
        }while(cursor);
      }
      grade(id,reuse,actions,author.accepted.saved,followup);
    });
  }
});

const {session:current}=await import('./direction/run.mjs');
const reviewed=json('./direction/reviewed');

async function restore(id,reuse,plans,followup=false){
  const key=(followup?'mirror-':'')+id+'-'+(reuse?'reuse':'author');
  const r=json('./direction/receipts/'+key);
  assert.equal(r.question,(followup?nextQuestion:question)(id,reuse));
  assert.equal(r.stop==='answer'?hash(r.answer):r.stop,reviewed[key]);
  const saved=await replayCalls(r,fn=>followup?current(reuse,plans,fn,{retryExpectations:false}):session(reuse,plans,fn));
  return {r,saved,actions:events(r)};
}

test('first trial / preserve the exploratory save, turn limit and wrong-direction reuse',async()=>{
  const up=await restore('up',false,[]);
  grade('up',false,up.actions,up.saved);
  const down=await restore('down',false,[]);
  assert.equal(down.r.stop,'turn_limit');
  assert.deepEqual(down.saved.intent.from.map(s=>s.source),['work.completed.v1']);
  assert.equal(down.actions.at(-1).data.error,'revision_changes_scope_or_guard');
  const plans=[up.saved,down.saved];
  for(const id of ids){
    const reuse=await restore(id,true,plans);
    assert.equal(reuse.saved.digest,up.saved.digest);
    // Both answers used the positive opening change. This fails the second question.
    grade('up',true,reuse.actions,reuse.saved);
    if(id==='down')assert.notEqual(expected.down.reuse.sum,expected.up.reuse.sum);
  }
});

test('reviewed selection rejects a reversed comparison even with no host-supplied expectation',async()=>{
  const saved=await current(false,[],async({call,author})=>{
    const {review}=await call('save_query',variant('up'));
    assert.ok((await call('confirm_query',{digest:review.digest,expect:expect('up')})).saved);
    return author.accepted.saved;
  });
  await current(true,[saved],async({call,author})=>{
    const response=await call('open_saved',{digest:saved.digest,expect:expect('down')});
    assert.equal(response.issues[0].reason,'intent_mismatch');
    assert.equal(response.terminal,true);
    assert.equal(author.accepted,undefined);
    assert.deepEqual(await call('open_saved',{digest:saved.digest,expect:expect('up')}),response);
  });
});

test('two workspaces with identical declarations require different confirmations, with no private data in the preview',async()=>{
  const app=discovery(new Map([['workspace',pool()],['elsewhere',pool()]]),new Map(),{review:true});
  await withTools(app,async({call,author})=>{
    const args=variant('down');
    const first=await call('save_query',args);
    const second=await call('save_query',{...args,scope:'elsewhere'});
    assert.equal(second.review.scope,'elsewhere');
    assert.notEqual(first.review.digest,second.review.digest);
    assert.doesNotMatch(JSON.stringify(second.review),/mica|cobalt|opal|amber/);
    assert.equal((await call('confirm_query',{digest:first.review.digest,expect:expect('down')})).error,'stale_review');
    assert.equal(author.accepted,undefined);
    assert.ok((await call('confirm_query',{digest:second.review.digest,expect:expect('down')})).saved);
    assert.equal(author.accepted.scope,'elsewhere');
  },{current:true});
});

test('one Portuguese question with no answer injection, new sources selected only by the model',async()=>{
  for(const reuse of [false,true]){
    const f=mirrored(reuse);
    assert.ok(!('expectedComparisons' in f||'expectedOutput' in f));
    for(const id of ids){
      assert.doesNotMatch(nextQuestion(id,reuse),/aws|pagerduty|boundaryDifference|openingChange|_query/iu);
    }
  }
  await current(false,[],async({call})=>{
    const [scope]=(await call('list_scopes',{})).scopes;
    assert.equal(new Set(scope.sources).size,26);
    assert.ok(scope.measurements['aws-lambda/event_source_triage'].some(x=>x.includes('openingChange')));
    assert.ok(Object.keys(scope.measurements).every(id=>scope.sources.includes(id)));
  });
});

for(const id of ids)test('current confirmation can recover from the recorded extra metric without a new declaration / '+id,async()=>{
  const r=json('./direction/receipts/mirror-'+id+'-author');
  const actions=events(r);
  const attempts=actions.filter(a=>a.name==='confirm_query');
  assert.equal(attempts[0].data.error,'unexpected_expectation');
  assert.equal(attempts[1].data.error,'stale_review');
  await current(false,[],async({author,call})=>{
    for(const action of actions.slice(0,actions.indexOf(attempts[0]))){
      const value=await call(action.name,action.args);
      if(action.sha256)assert.equal(hash(value),action.sha256);
      else assert.deepEqual(value,action.data);
    }
    const {digest}=attempts[0].args;
    const result=await call('confirm_query',attempts[0].args);
    assert.equal(result.error,'unexpected_expectation');
    assert.deepEqual(result.metrics,attempts[1].args.expect.map(e=>e.metric));
    assert.equal(author.accepted,undefined);
    assert.equal((await call('confirm_query',{digest,expect:[]})).error,'missing_expectation');
    assert.equal(author.accepted,undefined);
    const ok=await call('confirm_query',attempts[1].args);
    assert.ok(ok.saved);
    assert.equal(ok.digest,attempts.at(-1).data.digest);
    assert.equal((await call('confirm_query',attempts[1].args)).error,'stale_review');
  });
});

test('mirrored follow-up / both saved signs, one author turn limit and independently selected clean reuses',async()=>{
  const authors=[];
  for(const id of ids){
    const {r,saved,actions}=await restore(id,false,[],true);
    const q=saved.intent.from.find(s=>s.source==='aws-lambda/event_source_triage');
    const rule=q.where.find(r=>r.field==='rows[].boundaryDifference');
    assert.deepEqual([rule.op,rule.value],id==='up'?['lt',-6]:['gt',6]);
    authors.push(saved);
    if(id==='up'){
      assert.equal(r.stop,'answer');
      grade(id,false,actions,saved,true);
    }else{
      // Correct rows from a plan do not count as an answer. The model
      // still had two unread audit pages when its turn allowance ran out.
      assert.equal(r.stop,'turn_limit');
      assert.equal(r.answer,undefined);
      const data=rows(pages(actions,'smart_query_page'));
      assert.deepEqual(Object.fromEntries(data.map(x=>[x.fila,[x.diferenca,x.atraso]])),mirroredExpected.down.author.rows);
      const audit=pages(actions,'smart_query_audit');
      assert.equal(rows(audit).length,12);
      assert.equal(audit.at(-1).data.findings.total,24);
      assert.ok(audit.at(-1).data.findings.next);
    }
  }
  for(const [i,id] of ids.entries()){
    const {r,saved,actions}=await restore(id,true,authors,true);
    assert.equal(r.stop,'answer');
    assert.equal(actions[0].name,'list_saved');
    assert.equal(actions.find(c=>c.name==='open_saved').args.digest,authors[i].digest);
    assert.equal(saved.digest,authors[i].digest);
    grade(id,true,actions,saved,true);
  }
});
