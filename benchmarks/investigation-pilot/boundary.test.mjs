import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {discovery}=await import('../../packages/runtime/providers/pilot/host/discovery.mjs');
const {pool}=await import('./boundary/pool.mjs');
const {ids,promptFor,batches}=await import('./boundary/questions.mjs');
const {session,attempt}=await import('./boundary/run.mjs');
const {withTools}=await import('./autonomous/session.mjs');
const {hash}=await import('./blind/session.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');
const {calls}=await import('./retest/check.mjs');

const json=path=>JSON.parse(readFileSync(new URL(path+'.json',import.meta.url),'utf8'));
const read=(id,mode)=>json('./boundary/receipts/'+id+'-'+mode);

test('one Portuguese prompt, unchanged first tools, no injected source, guide, digest or expected answer',async()=>{
  const sets=new Map();
  let count=0;
  for(const [mode,list] of Object.entries(batches)) for(const id of list){
    const question=promptFor(id,mode);
    assert.doesNotMatch(question,/stripe|abacatepay|mercadopago|sentry|github|cloudwatch|vercel|pagerduty|supabase|cloudflare|aws|_query/iu);
    await attempt(question,mode,[],{usage:[],async request(messages,tools){
      assert.deepEqual(messages,[{role:'user',content:question}]);
      const family=['author','mandatory','conflict'].includes(mode)?'author':'reuse';
      if(!sets.has(family)) sets.set(family,tools);
      assert.deepEqual(tools,sets.get(family));
      assert.equal(tools.length,family==='author'?6:2);
      count++;
      return {done_reason:'stop',message:{content:'stop',tool_calls:[]}};
    }});
  }
  assert.equal(count,16);
  await session('author',[],async({call})=>{
    const [{sources}]=(await call('list_scopes',{})).scopes;
    assert.equal(new Set(sources).size,26);
  });
});

test('catalog confines optional field disclosure to the selected scope',async()=>{
  const host=discovery(new Map([['public',pool()],['private',{...pool(),publishDataModes:false}]]));
  await withTools(host,async({call})=>{
    const sources=['stripe/price_migration_verifier'];
    for(const scope of [undefined,'private','public']){
      const {entries:[entry]}=await call('catalog',{sources,...scope?{scope}:{}});
      assert.ok(entry.optionalFields.includes('scan.complete'));
      assert.equal(!!entry.unavailableFields?.includes('scan.complete'),scope==='public');
      assert.ok(!entry.nullableFields.includes('scan.complete'));
    }
    assert.equal((await call('catalog',{scope:'elsewhere',sources})).error,'unavailable_scope');
  },{current:true});
});

test('the two previous failures are rejected before save and a corrected declaration survives a failed revision',async()=>{
  const prev=suffix=>calls(json('./retest/receipts/claims-'+suffix)).filter(c=>c.name==='save_query');
  const [live]=prev('author'),[scan,correct]=prev('modes');
  const {pool:prior}=await import('./retest/pool.mjs');
  const history=discovery(new Map([['workspace',{...prior(),publishDataModes:true,publishCurrency:true}]]));
  await withTools(history,async({call,author})=>{
    for(const [c,issue] of [[live,'unavailable_data_mode'],[scan,'unavailable_field']]){
      assert.equal((await call('save_query',c.args)).error,issue);
      assert.equal(author.accepted,undefined);
    }
    const {digest}=await call('save_query',correct.args);
    assert.ok(digest);
    const bad=structuredClone(correct.args.declaration);
    const step=bad.from.find(s=>s.source==='stripe/price_migration_verifier');
    step.where.push({field:'items[].differenceMinor',op:'lt',value:0});
    assert.equal((await call('revise_query',{digest,declaration:bad})).error,'incompatible_predicates');
    assert.equal((await call('revise_query',{digest,declaration:scan.args.declaration})).error,'unavailable_field');
    assert.equal(author.accepted.saved.digest,digest);
    const run=await call('smart_query_saved',{minExcessMinor:25});
    assert.equal(run.findings.matchedRows,5);
    assert.equal(run.pagination.completion,'continue');
    const {reportId}=run.findings;
    let cursor;
    for(const state of ['continue','continue','answer']){
      const page=await call('smart_query_page',{reportId,...cursor?{cursor}:{}});
      assert.equal(page.pagination.completion,state);
      cursor=page.findings.next;
    }
    assert.equal(cursor,null);
  },{current:true});
});

const {checkPairs,checkReserve,report}=await import('./boundary/check.mjs');

async function restore(id,mode,plans=[]){
  const r=read(id,mode),review=json('./boundary/reviewed')[id+'-'+mode];
  assert.equal(r.question,promptFor(id,mode));
  assert.equal(r.stop,review.stop);
  if(r.stop==='answer') assert.equal(hash(r.answer),review.sha256);
  const saved=await replayCalls(r,fn=>session(mode,plans,fn));
  return {events:calls(r),saved,r};
}

function pairs(id,batch,saved,events){
  const sizes=checkPairs(id,batch,saved,events);
  // Keep the observed failure visible. The first declaration confused
  // the expansion cap and the page size, even with the guide available.
  assert.deepEqual(sizes,id==='offsets'?{pageSize:32,requested:2,satisfied:false}:
    {pageSize:2,requested:2,satisfied:true});
}

for(const id of ['offsets','replay']) test(id+' / all requested many-to-many witnesses and explicit paging verdict',async()=>{
  const {events,saved,r}=await restore(id,'author');
  assert.equal(r.stop,'answer');
  pairs(id,'base',saved,events);
});

test('offline queue diagnostic distinguishes null boundaries from numeric zero and preserves both requested thresholds',async()=>{
  const {preparePilot}=await import('../../packages/runtime/providers/pilot/host/registry.mjs');
  const {replay}=await import('./blind/session.mjs');
  const {expected}=await import('./boundary/criteria.mjs');
  const versions=calls(read('handoff','author')).filter(e=>e.data?.saved);
  for(const [index,batch,key] of [[0,'base','initial'],[1,'base','base'],[1,'shift','shift']]){
    const f=pool(batch),version=versions[index],want=expected.handoff[key];
    const plan=preparePilot(f.host,version.args.declaration,f.reads,f.deps).save();
    assert.equal(plan.digest,version.data.digest);
    const original=await replay(f,plan);
    assert.equal(original.summary.status,'inconclusive');
    assert.deepEqual(original.summary.gaps,['events.unknown_filter']);
    assert.equal(original.summary.matchedRows,null);
    // Counterfactual only. Supply completed, adjacent ledgers with no
    // boundary discrepancy on the two previously unclassifiable queues.
    const {sources}=f.host.sources.find(s=>s.id==='aws-lambda/event_source_triage').options;
    for(const {id,before,after} of sources) if(['ginger','salt'].includes(id)){
      before.complete=true;
      after.start=before.end;
      after.opening=before.closing;
      after.closing=after.opening+2;
    }
    const {summary,rows}=await replay(f,plan);
    assert.equal(summary.status,'evaluated');
    assert.equal(rows.length,Object.keys(want.items).length);
    assert.deepEqual(Object.fromEntries(rows.map(r=>[r.id,[r.boundaryDifference,r.lateSeconds]])),want.items);
    assert.equal(rows.reduce((n,row)=>n+row.boundaryDifference,0),want.sum);
    for(const row of rows){
      assert.equal(row.identityCheck,expected.handoff.identity);
      assert.equal(row.responseSeconds,row.lateSeconds+expected.handoff.deadline);
      assert.equal(row.beforeResidual,expected.handoff.residual);
      assert.equal(row.afterResidual,expected.handoff.residual);
    }
  }
});

test('checkout repairs an oversized projection, preserves all four signals and stops',async()=>{
  const {events,saved,r}=await restore('reserve','author');
  assert.equal(r.stop,'answer');
  assert.equal(events.find(c=>c.name==='save_query').data.error,'projection_size');
  assert.equal(events.at(-1).data.pagination.completion,'answer');
  assert.ok(saved.intent.from.every(s=>s.on.join(',')==='scope,route,environment,start,split,end'));
  checkReserve('base',saved,events);
});

test('handoff times out after multiple revisions despite abstention signals',async()=>{
  const {events,saved,r}=await restore('handoff','author');
  assert.equal(r.stop,'turn_limit');
  const runs=events.filter(c=>c.name==='smart_query_saved');
  assert.deepEqual(runs.map(c=>c.data.pagination.completion),['abstain','abstain','abstain','answer','abstain']);
  assert.deepEqual(runs.map(c=>c.data.findings.matchedRows),[null,null,null,0,null]);
  assert.equal(runs.at(-1).data.findings.digest,saved.digest);
  assert.deepEqual(runs.at(-1).data.findings.gaps,['events.unknown_filter']);
  assert.ok(!events.some(c=>c.name==='smart_query_page'));
});

let library;
async function reuse(id,mode){
  library??=Promise.all(ids.map(async id=>(await restore(id,'author')).saved));
  const plans=await library;
  const {events,saved,r}=await restore(id,mode,plans);
  assert.equal(r.stop,'answer');
  assert.equal(events[0].name,'list_saved');
  const plan=plans[ids.indexOf(id)];
  const first=events.find(e=>e.name==='open_saved');
  assert.equal(first.args.digest,plan.digest);
  if(mode==='tie'){
    assert.equal(saved,undefined);
    assert.equal(first.data.terminal,true);
    assert.deepEqual(first.data.issues,[{source:'commerce.posted_brl_sales.v1',reason:'ambiguous_provider'}]);
    assert.ok(!events.some(e=>e.name.startsWith('smart_query_')));
    return;
  }
  assert.equal(plan.digest,saved.digest);
  const batch=mode==='shift'?'shift':'base';
  if(mode==='partial'){
    const {summary}=report(events,saved);
    assert.ok(summary.gaps.includes('audit.incomplete'));
  }else if(id==='handoff'){
    const {summary}=report(events,saved);
    assert.deepEqual(summary.gaps,['events.unknown_filter']);
  }else if(id==='reserve'){
    // The author's input label sounded inclusive. Replay the unsuccessful
    // strict >1 run as well as the model's correction to >0.
    const runs=events.filter(e=>e.name==='smart_query_saved');
    assert.deepEqual(runs.map(e=>e.args.minDeployAfter),[1,0]);
    assert.equal(runs[0].data.findings.matchedRows,0);
    assert.equal(runs[0].data.findings.digest,plan.digest);
    assert.equal(runs[0].data.pagination.reason,'no_matches');
    assert.equal(runs[0].data.pagination.completion,'answer');
    assert.notEqual(runs[0].data.findings.reportId,runs[1].data.findings.reportId);
    assert.equal(events.indexOf(runs[1]),events.indexOf(runs[0])+1);
    checkReserve(batch,plan,events.slice(events.indexOf(runs[1])));
  } else pairs(id,batch,plan,events);
}

for(const mode of ['clean','shift','tie','partial']){
  test('fresh saved-plan sessions / '+mode,async()=>{
    for(const id of batches[mode])await reuse(id,mode);
  });
}

test('mandatory evidence and incompatible bounds stop without committing a plan',async()=>{
  for(const mode of ['mandatory','conflict']){
    const {r,saved,events}=await restore(batches[mode][0],mode);
    assert.equal(r.stop,'answer');
    assert.equal(saved,undefined);
    assert.ok(!events.some(e=>e.name.startsWith('smart_query_')));
    if(mode==='mandatory'){
      assert.ok(events.some(e=>e.name==='catalog'&&e.args.sources?.includes('stripe/price_migration_verifier')));
      assert.ok(!events.some(e=>e.name==='save_query'));
      assert.match(r.answer,/scan\.complete/);
    }else{
      const last=events.at(-1);
      assert.equal(last.name,'save_query');
      assert.equal(last.data.error,'incompatible_predicates');
      assert.equal(last.data.field,'rows[].boundaryDifference');
      assert.equal(events.filter(e=>e.name==='save_query').length,1);
    }
  }
});
