import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {pool}=await import('./retest/pool.mjs');
const {expected}=await import('./retest/criteria.mjs');
const {batches,promptFor,session,attempt}=await import('./retest/run.mjs');
const {modeSession}=await import('./retest/modes.mjs');
const {verifyReport,calls}=await import('./retest/check.mjs');
const {hash,replay}=await import('./blind/session.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');
const {authoringSelection,preparePilot}=await import('../../packages/runtime/providers/pilot/host/registry.mjs');

const json=path=>JSON.parse(readFileSync(new URL('./retest/'+path+'.json',import.meta.url),'utf8'));
const receipt=(id,mode)=>json('receipts/'+id+'-'+mode);
const ids=batches.author;

test('one shared 26-source workspace with no preselected plan, guide or provider in user messages',async()=>{
  const scope=authoringSelection(pool().host);
  assert.equal(new Set(scope.sources).size,26);
  for(const [mode,list] of Object.entries(batches)){
    let first;
    for(const id of list) {
      const question=promptFor(id,mode);
      assert.doesNotMatch(question,/stripe|abacatepay|mercadopago|sentry|github|cloudwatch|vercel|pagerduty|supabase|cloudflare|aws|_query/iu);
      const {result}=await attempt(question,mode,[],{usage:[],async request(messages,tools){
        assert.deepEqual(messages,[{role:'user',content:question}]);
        first??=tools;
        assert.deepEqual(tools,first);
        assert.deepEqual(tools.map(t=>t.function.name),mode==='author'?
          ['catalog','list_scopes','query_schema','read_skill','revise_query','save_query']:['list_saved','open_saved']);
        return {done_reason:'stop',message:{content:'stop',tool_calls:[]}};
      }});
      assert.equal(result.turns.length,1);
    }
  }
});

test('data-mode disclosure is opt-in, limited to public contract flags and refuses contradictions before pinning',async()=>{
  assert.ok(!(await session('author',[],async({call})=>(await call('list_scopes',{})).scopes[0])).modes);
  await modeSession(async({author,call})=>{
    const [{modes}]=(await call('list_scopes',{})).scopes;
    assert.deepEqual(modes[expected.claims.sources[0]],{live:false});
    assert.deepEqual(modes[expected.pressure.sources[0]],{synthetic:true});
    for(const flags of Object.values(modes)) {
      assert.ok(Object.keys(flags).every(k=>['live','synthetic'].includes(k)));
      assert.ok(Object.values(flags).every(v=>typeof v==='boolean'));
    }
    const first=calls(receipt('claims','author')).find(c=>c.name==='save_query');
    const blocked=await call(first.name,first.args);
    assert.equal(blocked.error,'unavailable_data_mode');
    assert.equal(blocked.available,false);
    assert.equal(author.accepted,undefined);
  });
});

test('the prior migration declaration works without manual changes and the old spelling remains in the recorded receipt',async()=>{
  const last=JSON.parse(readFileSync(new URL('./wide/receipts/migration-author.json',import.meta.url),'utf8'));
  const request=calls(last).find(c=>c.data?.saved).args;
  const {pool:old}=await import('./wide/pool.mjs');
  for(const variant of ['base','shift','partial']) {
    const f=old(variant);
    const saved=preparePilot(f.host,request.declaration,f.reads,f.deps).save();
    assert.equal(saved.intent.from[0].require[0].value,'usd');
    assert.equal(request.declaration.from[0].require[0].value,'USD');
    const {summary,rows}=await replay(f,saved);
    if(variant==='partial') {
      assert.equal(summary.status,'inconclusive');
      assert.equal(summary.matchedRows,null);
    } else {
      assert.equal(summary.status,'evaluated');
      assert.equal(-rows.reduce((n,r)=>n+r.differenceMinor,0),variant==='shift'?100:49);
    }
  }
});

function checkText(r,id,mode) {
  const review=json('reviewed')[id+'-'+mode];
  assert.equal(r.stop,review.stop);
  assert.equal(r.question,promptFor(id,mode==='modes'?'author':mode));
  if(r.stop==='answer') assert.equal(hash(r.answer),review.sha256);
}
let plans;
function library() {
  plans??=Promise.all(ids.map(id=>replayCalls(receipt(id,'author'),fn=>session('author',[],fn))));
  return plans;
}

test('replay the four independent first attempts, including both turn limits',async()=>{
  const saved=await library();
  assert.equal(new Set(saved.map(p=>p.digest)).size,4);
  for(const [i,id] of ids.entries()){
    const r=receipt(id,'author'),events=calls(r),plan=saved[i];
    checkText(r,id,'author');
    const first=events.find(c=>c.data?.saved);
    assert.equal(events.filter(c=>c.data?.saved).at(-1).data.digest,plan.digest);
    if(id==='claims'){
      assert.equal(r.stop,'turn_limit');
      assert.equal(events.find(c=>c.name==='smart_query_saved').data.findings.matchedRows,0);
      assert.ok(events.some(c=>c.data?.error==='revision_changes_scope_or_guard'));
      assert.ok(plan.intent.from.find(s=>s.source===expected.claims.sources[2]).require
        .some(g=>g.field==='live'&&g.value===true));
      assert.deepEqual(events.filter(c=>c.name==='smart_query_saved').at(-1).data.findings.gaps,['balance.guard_failed']);
    } else if(id==='conflicts'){
      assert.equal(r.stop,'turn_limit');
      assert.equal(plan.digest,first.data.digest);
      verifyReport(id,'author',plan,events.slice(0,events.findIndex(c=>c.name==='revise_query')));
    } else if(id==='drill'){
      const f=pool(),initial=preparePilot(f.host,first.args.declaration,f.reads,f.deps).save();
      const cut=events.findIndex(c=>c.name==='revise_query'&&c.data?.saved);
      assert.equal(initial.digest,first.data.digest);
      assert.equal(events[cut].data.previousDigest,initial.digest);
      assert.notEqual(initial.digest,plan.digest);
      verifyReport(id,'author',initial,events.slice(0,cut),true);
      verifyReport(id,'author',plan,events.slice(cut));
    } else verifyReport(id,'author',plan,events);
  }
});

for(const mode of ['clean','shift','tie','partial']) test('fresh sessions choose from all four saved plans / '+mode,async()=>{
  const plans=await library();
  for(const id of batches[mode]){
    const r=receipt(id,mode),events=calls(r),plan=plans[ids.indexOf(id)];
    checkText(r,id,mode);
    const saved=await replayCalls(r,fn=>session(mode,plans,fn));
    assert.equal(events[0].name,'list_saved');
    const choice=events.find(e=>e.name==='open_saved');
    assert.equal(choice.args.digest,plan.digest);
    if(mode==='tie'){
      assert.equal(saved,undefined);
      assert.equal(choice.data.terminal,true);
      assert.ok(choice.data.issues.some(issue=>issue.source===expected.pressure.tie&&issue.reason==='ambiguous_provider'));
      assert.ok(!events.some(e=>e.name.startsWith('smart_query_')));
      continue;
    }
    assert.equal(saved.digest,plan.digest);
    if(id==='claims'){
      const runs=events.filter(c=>c.name==='smart_query_saved');
      assert.equal(runs.length,1);
      const [{args,data}]=runs;
      assert.deepEqual(Object.values(args),[expected.claims[mode==='clean'?'base':'shift'].floor]);
      assert.equal(data.findings.digest,plan.digest);
      assert.deepEqual(data.findings.gaps,['balance.guard_failed']);
      assert.equal(data.findings.matchedRows,null);
      assert.equal(data.pagination.action,'stop');
      assert.ok(!events.some(e=>e.name==='smart_query_page'));
    } else verifyReport(id,mode,saved,events);
  }
});

test('isolated counterfactual uses the rejected second save verbatim in new sessions',async()=>{
  const rejected=calls(receipt('claims','modes')).find(c=>c.name==='save_query'&&c.data?.error==='already_saved');
  assert.ok(rejected);
  const f=pool();
  const plan=preparePilot(f.host,rejected.args.declaration,f.reads,f.deps).save();
  for(const mode of ['clean','shift']){
    const events=[];
    await session(mode,[plan],async({call})=>{
      async function invoke(name,args) {
        const data=await call(name,args);
        events.push({name,args,data});
        return data;
      }
      const opened=await invoke('open_saved',{digest:plan.digest});
      assert.ok(opened.opened);
      const floor=expected.claims[mode==='clean'?'base':'shift'].floor;
      const summary=await invoke('smart_query_saved',{minExcessMinor:floor});
      const {reportId}=summary.findings;
      let cursor;
      do {
        assert.ok(events.length<6);
        const page=await invoke('smart_query_page',{reportId,...cursor?{cursor}:{}});
        cursor=page.findings.next;
      } while(cursor);
    });
    verifyReport('claims',mode,plan,events);
  }
});

test('mode disclosure diagnostic still misses claims on an optional scan field',async()=>{
  const r=receipt('claims','modes');
  checkText(r,'claims','modes');
  const saved=await replayCalls(r,modeSession);
  const events=calls(r);
  const run=events.find(c=>c.name==='smart_query_saved').data;
  assert.equal(run.findings.digest,saved.digest);
  assert.deepEqual(run.findings.gaps,['priceItems.guard_failed']);
  assert.equal(run.findings.matchedRows,null);
  assert.equal(run.pagination.action,'stop');
  assert.ok(saved.intent.from.every(s=>![...s.require??[],...s.where??[]].some(g=>g.field==='live')));
  const price=saved.intent.from.find(s=>s.source===expected.claims.sources[0]);
  assert.ok(price.require.some(g=>g.field==='scan.complete'&&g.value===true));
  assert.ok(events.some(c=>c.data?.error==='revision_changes_scope_or_guard'));
});
