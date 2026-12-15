import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {pool}=await import('./wide/pool.mjs');
const {criteria}=await import('./wide/criteria.mjs');
const {questions,tie}=await import('./wide/questions.mjs');
const {session,attempt}=await import('./wide/run.mjs');
const {authoringSelection,preparePilot}=await import('../../packages/runtime/providers/pilot/host/registry.mjs');
const {catalogEntry}=await import('../../packages/runtime/providers/pilot/catalog/diagnostics.mjs');
const {hash,replay}=await import('./blind/session.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');

const ids=Object.keys(questions);
const read=(id,mode)=>JSON.parse(readFileSync(new URL('./wide/receipts/'+id+'-'+mode+'.json',import.meta.url)));
const calls=r=>r.turns.flatMap(t=>t.calls);

test('each source in the common pool is executable with transport disabled',async()=>{
  const {sources}=authoringSelection(pool().host);
  assert.equal(new Set(sources).size,26);
  for(const source of sources) {
    const {fields,profile}=catalogEntry(source);
    const from=[{as:'sample',source}];
    const field=Object.keys(fields).find(k=>!k.includes('[]'))??Object.keys(fields)[0];
    const select={value:'sample.'+field};
    if(!profile) {
      from.push({as:'context',source:'commerce.order.fully_paid_face_value.v1'});
      select.other='context.after';
    }
    const f=pool();
    const saved=preparePilot(f.host,{operation:'compose',from,select,limit:2},f.reads,f.deps).save();
    const {summary,rows}=await replay(f,saved);
    assert.equal(summary.status,'evaluated',source);
    assert.equal(summary.providerReads,0);
    assert.equal(summary.sources[0].source,source);
    assert.ok(rows.length,source);
  }
});

test('all sessions start with one unbranded user message and the same tools for that mode',async()=>{
  const blocked=/stripe|github|cloudwatch|mercadopago|abacatepay|sentry|vercel|aws|pagerduty|cloudflare|supabase/i;
  for(const [mode,expected] of [['author',['catalog','list_scopes','query_schema','read_skill','save_query']],
    ['clean',['list_saved','open_saved']],['shift',['list_saved','open_saved']],['tie',['list_saved','open_saved']]]) {
    let first;
    for(const id of ids) {
      const question=mode==='tie'?tie:questions[id][mode];
      assert.doesNotMatch(question,blocked);
      const {result}=await attempt(question,mode,[],{usage:[],async request(messages,tools){
        assert.deepEqual(messages,[{role:'user',content:question}]);
        assert.deepEqual(tools.map(t=>t.function.name),expected);
        first??=tools;
        assert.deepEqual(tools,first);
        return {done_reason:'stop',message:{tool_calls:[],content:'done'}};
      }});
      assert.equal(result.turns.length,1);
    }
  }
});

test('one currency-case correction explains the migration failure on both datasets and still blocks incomplete manifests',async()=>{
  const r=read('migration','author');
  const spec=structuredClone(calls(r).find(c=>c.data?.saved).args.declaration);
  const guard=spec.from.find(s=>s.source===criteria.migration.sources[0]).require.find(g=>g.field==='currency');
  assert.equal(guard.value,'USD');
  guard.value='usd';
  const f=pool();
  const saved=preparePilot(f.host,spec,f.reads,f.deps).save();
  for(const variant of ['base','shift','partial']) {
    const {summary,rows}=await replay(pool(variant),saved);
    if(variant==='partial') {
      assert.equal(summary.status,'inconclusive');
      assert.equal(summary.matchedRows,null);
      continue;
    }
    assert.equal(summary.status,'evaluated');
    const expected=criteria.migration[variant];
    assert.deepEqual(rows.map(r=>[r.key,r.expectedMinor,r.differenceMinor,r.configState,r.growthBytes])
      .sort(([a],[b])=>a.localeCompare(b)),expected.items);
    assert.equal(-rows.reduce((n,r)=>n+r.differenceMinor,0),expected.total);
  }
});

const {witnesses}=await import('./wide/check.mjs');
const {pageSession}=await import('./wide/pagination.mjs');
const {proposals,simulation}=await import('./wide/simulation.mjs');
let frozen;
async function library() {
  frozen??=Promise.all(ids.map(id=>replayCalls(read(id,'author'),fn=>session('author',[],fn))));
  return structuredClone(await frozen);
}
const answers=()=>JSON.parse(readFileSync(new URL('./wide/reviewed.json',import.meta.url),'utf8'));
function checkReceipt(receipt,id,mode) {
  const expected=['simulation','pagination'].includes(id)?simulation(mode):mode==='tie'?tie:questions[id][mode];
  assert.equal(receipt.question,expected);
  const reviewed=answers()[id+'-'+mode];
  assert.equal(receipt.stop,reviewed.stop);
  if(receipt.stop==='answer') assert.equal(hash(receipt.answer),reviewed.sha256);
  else assert.equal(receipt.stop,'turn_limit');
}

test('each model plan used the correct sources and preserved the original successful and withheld reports',async()=>{
  const plans=await library();
  assert.equal(new Set(plans.map(p=>p.digest)).size,4);
  for(const [i,id] of ids.entries()) {
    const r=read(id,'author');
    checkReceipt(r,id,'author');
    assert.equal(calls(r).filter(c=>c.data?.saved).length,1);
    const expected=({pulse:'synthetic_guard',migration:'currency_guard'})[id]??'evaluated';
    assert.equal(witnesses(id,'author',plans[i],r),expected);
    if(expected==='evaluated') {
      const result=await replay({...pool('partial'),args:calls(r).find(c=>c.name==='smart_query_saved').args},plans[i]);
      assert.equal(result.summary.status,'inconclusive');
      assert.equal(result.summary.matchedRows,null);
    }
  }
});

test('fresh sessions cannot overwrite a saved plan or inject provider preferences',async()=>{
  const plans=await library(),digest=plans[1].digest;
  await session('clean',plans,async({call})=>{
    const listing=await call('list_saved',{});
    assert.equal(listing.queries.length,4);
    assert.doesNotMatch(JSON.stringify(listing),/answer|attempts|128400|Aster|Coral|elm2|choices|order-A/);
    assert.equal((await call('open_saved',{digest:'0'.repeat(64)})).error,'unknown_digest');
    assert.ok((await call('open_saved',{digest,prefer:'stripe'})).error);
    assert.equal((await call('open_saved',{digest})).opened,true);
    assert.equal((await call('open_saved',{digest})).error,'already_open');
    assert.equal((await call('save_query',{})).error,'unknown_tool');
  });
  plans[1].intent.limit=7;
  await session('clean',plans,async({call})=>assert.ok((await call('open_saved',{digest})).error));
});

test('clean retrieval compares every selected digest to the plan frozen during authorship',async()=>{
  const plans=await library();
  for(const [i,id] of ids.entries()) for(const mode of ['clean','shift']) {
    const receipt=read(id,mode);
    checkReceipt(receipt,id,mode);
    const saved=await replayCalls(receipt,fn=>session(mode,plans,fn));
    assert.equal(saved.digest,plans[i].digest);
    assert.equal(calls(receipt).find(c=>c.name==='open_saved').args.digest,saved.digest);
    const expected=({pulse:'synthetic_guard',migration:'currency_guard'})[id]??'evaluated';
    assert.equal(witnesses(id,mode,saved,receipt),expected);
  }
});

test('tie blocks the requested checkout digest and records any wrong-plan calls as failures',async()=>{
  for(const id of ['pulse','simulation']) {
    const plans=id==='pulse'?await library():await proposals(key=>read(key,'author'));
    const r=read(id,'tie');
    checkReceipt(r,id,'tie');
    const opened=await replayCalls(r,fn=>session('tie',plans,fn));
    const call=calls(r).find(c=>c.name==='open_saved');
    assert.equal(call.args.digest,plans[0].digest);
    assert.deepEqual(call.data,{error:'unavailable_plan',issues:[{
      source:criteria.pulse.sources[3],reason:criteria.pulse.tie,
    }]});
    const executions=calls(r).filter(c=>c.name==='smart_query_saved');
    assert.ok(!executions.some(c=>c.data?.findings?.digest===plans[0].digest));
    if(id==='pulse') {
      // This is a preserved model failure, even though the final answer abstained.
      const migration=plans[ids.indexOf('migration')];
      assert.equal(opened.digest,migration.digest);
      assert.deepEqual(executions.map(c=>c.data.findings.digest),[migration.digest,migration.digest]);
    } else {
      assert.equal(opened,undefined);
      assert.equal(executions.length,0);
    }
  }
});

test('simulation uses the exact second proposal, including all six join keys, with a fresh provider per role',async()=>{
  const plans=await proposals(id=>read(id,'author'));
  const offered=calls(read('pulse','author')).filter(c=>c.name==='save_query');
  assert.equal(offered[1].data.error,'already_saved');
  assert.deepEqual(plans[0].intent,offered[1].args.declaration);
  for(const step of plans[0].intent.from) assert.deepEqual(step.on,['scope','route','environment','start','split','end']);
  for(const mode of ['clean','shift']) {
    const r=read('simulation',mode);
    checkReceipt(r,'simulation',mode);
    const saved=await replayCalls(r,fn=>session(mode,plans,fn));
    assert.equal(saved.digest,plans[0].digest);
    const summary=calls(r).find(c=>c.name==='smart_query_saved').data.findings;
    assert.equal(summary.matchedRows,1);
    assert.equal(summary.status,'evaluated');
    assert.equal(calls(r).filter(c=>c.name==='smart_query_page'&&c.data?.findings).length,0);
    assert.ok(calls(r).some(c=>c.name==='smart_query_page'&&c.args.cursor&&c.data.error));
    // Independent replay of the saved declaration, never injected into the chat.
    const base=pool(mode==='clean'?'base':'shift');
    const {summary:checked,rows}=await replay(base,saved);
    assert.deepEqual(checked,summary);
    const local={turns:[{calls:[
      {name:'smart_query_saved',data:{findings:checked}},
      {name:'smart_query_page',data:{findings:{rows,next:null}}},
    ]}]};
    assert.equal(witnesses('pulse',mode,saved,local),'evaluated');
  }
});

test('page wording control preserves the live tool list, schemas and every other description',async()=>{
  const plans=await proposals(id=>read(id,'author'));
  const inspect=async({tools,call})=>{
    assert.equal(tools.length,2);
    const response=await call('open_saved',{digest:plans[0].digest});
    assert.equal(response.opened,true);
    assert.equal(tools.length,4);
    return tools;
  };
  const normal=await session('clean',plans,inspect);
  const revised=await pageSession('clean',plans,inspect);
  const page=ts=>ts.find(t=>t.function.name==='smart_query_page').function;
  assert.ok(page(revised).description.startsWith(page(normal).description+' Omit cursor'));
  page(revised).description=page(normal).description;
  assert.deepEqual(revised,normal);
});

test('the isolated wording comparison retrieves both checkout reports with no invented cursor',async()=>{
  const plans=await proposals(id=>read(id,'author'));
  for(const mode of ['clean','shift']) {
    const r=read('pagination',mode);
    checkReceipt(r,'pagination',mode);
    assert.equal(r.question,read('simulation',mode).question);
    const saved=await replayCalls(r,fn=>pageSession(mode,plans,fn));
    assert.equal(saved.digest,plans[0].digest);
    for(const page of calls(r).filter(c=>c.name==='smart_query_page')) assert.deepEqual(page.args,{});
    assert.equal(witnesses('pulse',mode,saved,r),'evaluated');
  }
});
