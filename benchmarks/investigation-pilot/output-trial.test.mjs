import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {pool}=await import('./output-trial/pool.mjs');
const {ids,promptFor,batches}=await import('./output-trial/questions.mjs');
const {session,attempt}=await import('./output-trial/run.mjs');
const {hash}=await import('./blind/session.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');
const {calls}=await import('./retest/check.mjs');

const json=path=>JSON.parse(readFileSync(new URL(path+'.json',import.meta.url),'utf8'));
const read=(id,mode)=>json('./output-trial/receipts/'+id+'-'+mode);

test('one Portuguese prompt, unchanged first tools, no injected source, guide, digest or expected answer',async()=>{
  const sets=new Map();
  let count=0;
  for(const [mode,list] of Object.entries(batches)) for(const id of list){
    const question=promptFor(id,mode);
    assert.ok(!('expectedOutput' in pool(mode)));
    assert.doesNotMatch(question,/stripe|abacatepay|mercadopago|sentry|github|cloudwatch|vercel|pagerduty|supabase|cloudflare|\baws\b|_query/iu);
    await attempt(question,mode,[],{usage:[],async request(messages,tools){
      assert.deepEqual(messages,[{role:'user',content:question}]);
      const family=mode==='author'?'author':'reuse';
      if(!sets.has(family)) sets.set(family,tools);
      assert.deepEqual(tools,sets.get(family));
      assert.equal(tools.length,family==='author'?6:2);
      count++;
      return {done_reason:'stop',message:{content:'stop',tool_calls:[]}};
    }});
  }
  assert.equal(count,13);
  await session('author',[],async({call})=>{
    const [{sources}]=(await call('list_scopes',{})).scopes;
    assert.equal(new Set(sources).size,26);
  });
  assert.equal(promptFor('surplus','unknown'),promptFor('surplus','zero'));
});

const {contract,countPairs,evidence,pages,checkStream,rows,batchFor}=await import('./output-trial/check.mjs');
const {expected}=await import('./output-trial/criteria.mjs');
const {reference}=await import('./output-trial/reference.mjs');
test('offline control only / closing minus opening below -5 recovers both subtotals and distinguishes unknown from zero',reference);

async function restore(id,mode,plans=[]){
  const r=read(id,mode),review=json('./output-trial/reviewed')[id+'-'+mode];
  assert.equal(r.question,promptFor(id,mode));
  assert.equal(r.stop,review.stop);
  assert.equal(r.stop,'answer');
  assert.equal(hash(r.answer),review.sha256);
  const saved=await replayCalls(r,fn=>session(mode,plans,fn));
  return {events:calls(r),saved};
}

let library;
const authors=()=>library??=Promise.all(ids.map(id=>restore(id,'author')));
for(const [mode,list] of Object.entries(batches))for(const id of list){
  test(id+' / '+mode+' / reproduce the observed verdict including wrong predicates',async()=>{
    const initial=await authors(),plans=initial.map(r=>r.saved);
    const idx=ids.indexOf(id);
    const {events,saved}=mode==='author'?initial[idx]:await restore(id,mode,plans);
    if(mode!=='author'){
      assert.equal(events[0].name,'list_saved');
      assert.equal(events.find(e=>e.name==='open_saved').args.digest,plans[idx].digest);
      assert.equal(saved.digest,plans[idx].digest);
    }
    if(id==='builds'&&mode==='author'){
      assert.equal(events.find(e=>e.name==='save_query').data.error,'output_audit_keys');
    }
    if(id==='surplus'){
      const q=saved.intent.from.find(s=>s.source==='aws-lambda/event_source_triage');
      const boundary=q.where.find(p=>p.field==='rows[].boundaryDifference');
      // This is a recorded failure. Even the two correct empty-set decisions
      // are not evidence of a semantically correct saved plan.
      assert.deepEqual([boundary.op,boundary.value],['gt',5]);
      if(['author','clean','shift'].includes(mode)){
        const w=expected.surplus[batchFor(mode)];
        const s=contract(id,mode,events,saved);
        assert.equal(s.verifiedRows,0);
        assert.equal(s.matchedRows,null);
        assert.equal(s.status,'partial');
        assert.equal(pages(events,'smart_query_page').length,0);
        const audit=pages(events,'smart_query_audit');
        checkStream(audit,20,5,s.reportId);
        const excluded=rows(audit).filter(r=>r.state==='excluded').map(r=>r.identity?.fila);
        for(const key of Object.keys(w.items))assert.ok(excluded.includes(key));
        assert.notEqual(s.verifiedRows,Object.keys(w.items).length);
        return;
      }
    }
    evidence(id,mode,events,saved);
  });
}

test('the overflow fixture really exceeds the cap, with valid authorization and confirmed replay links',()=>{
  assert.equal(countPairs(pool()),6);
  assert.equal(countPairs(pool('shift')),6);
  assert.equal(countPairs(pool('overflow')),expected.claims.overflow.actual);
  assert.ok(expected.claims.overflow.actual>expected.claims.maxRows);
});
