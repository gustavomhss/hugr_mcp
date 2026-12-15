import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {cases,checks,evidence} from './reuse/criteria.mjs';
const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {questions,session,arms}=await import('./reuse/run.mjs');
const {plans,workspace}=await import('./reuse/library.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');
const {hash}=await import('./blind/session.mjs');
const {withTools}=await import('./autonomous/session.mjs');
const {compileProjection}=await import('../../packages/runtime/providers/pilot/planner/compose.mjs');
const {savedWorkspace}=await import('../../packages/runtime/providers/pilot/host/discovery.mjs');
const read=file=>JSON.parse(readFileSync(new URL('./reuse/'+file+'.json',import.meta.url),'utf8'));

test('same library across questions, two signed near misses, strict boundaries and selection independent of the host',async()=>{
  assert.equal(new Set(plans.map(p=>p.digest)).size,12);
  assert.deepEqual(Object.keys(questions).sort(),Object.keys(cases).sort());
  for(const q of Object.values(questions))assert.doesNotMatch(q,/stripe|sentry|aws|vercel|pagerduty|cloudflare|_saved/iu);
  for(const shift of [false,true]){
    const f=workspace(shift);
    assert.equal(f.host.sources.length,20);
    assert.ok(!('expectedComparisons' in f||'expectedOutput' in f));
    await withTools(savedWorkspace(f,plans),async({call})=>{
      for(const column of ['ensaio','pedido']){
        const {queries,total}=await call('find_saved',{column});
        assert.equal(total,4);
        for(const q of queries){
          assert.equal(q.sources.length,5);
          assert.deepEqual(q.expectMetrics,checks[Number(column==='pedido')].map(c=>c.metric));
          assert.ok(!q.expectMetrics.includes('p.lateSeconds'));
          assert.doesNotMatch(JSON.stringify(q),/fileName|options|ledger|bindings|altoD1|onyx/);
        }
      }
    });
  }
});

async function control(id,over=false){
  const c=cases[id],shift=id.startsWith('shift');
  let plan=plans[c.plan];
  if(over){
    const intent=structuredClone(plan.intent);
    intent.join.maxRows=intent.output.maxRows=10;
    plan=compileProjection(intent).saved;
  }
  await withTools(savedWorkspace(workspace(shift),over?[plan]:plans),async({call,author})=>{
    const column=c.plan?'erro':'tempo';
    const {queries}=await call('find_saved',{column});
    assert.ok(queries.some(q=>q.digest===plan.digest));
    const run={digest:plan.digest,inputs:{floor:c.floor},expect:checks[c.plan]};
    assert.equal((await call('run_saved',{...run,inputs:{floor:601}})).error,'invalid_inputs');
    assert.equal(author.selected,undefined);
    let r=await call('run_saved',run);
    assert.equal(author.selected,plan.digest);
    const {summary}=r;
    assert.equal(summary.digest,plan.digest);
    const streams={rows:r.pages.flatMap(p=>p.rows),audit:[]};
    for(const stream of ['rows','audit']){
      while(r.remaining[stream]){
        const part=r.remaining[stream];
        assert.ok(part<=3);
        for(const invalid of [part+1,Math.max(1,part-1)].filter(n=>n!==part)){
          assert.equal((await call('next_saved',{stream,part:invalid})).error,'invalid_part');
        }
        r=await call('next_saved',{stream,part});
        assert.ok(r.pages.length>0&&r.pages.length<=4);
        assert.ok(r.pages.every(p=>p.rows.length<=plan.intent.limit));
        streams[stream].push(...r.pages.flatMap(p=>p.rows));
        assert.equal((await call('next_saved',{stream,part})).error,'invalid_part');
      }
    }
    assert.equal(streams.audit.length,summary.auditRows??0);
    evidence(id,summary,streams.rows,streams.audit,over);
  },{current:true});
}

test('independent controls cover partial, complete, exact limit and overflow with a separate ten-pair enumeration',async()=>{
  for(const id of ['drill','shiftDrill','claims','shiftClaims'])await control(id);
  await control('shiftClaims',true);
});

function scored(id,events){
  const c=cases[id];
  const runs=events.filter(x=>x.name==='run_saved'||x.name==='open_saved');
  if(id==='absent'){
    assert.equal(runs.length,0);
    assert.ok(events.every(x=>['find_saved','list_saved'].includes(x.name)));
    return;
  }
  assert.equal(runs[0].args.digest,plans[c.plan].digest);
  const output=events.find(c=>c.data?.summary||c.name==='smart_query_saved'&&c.data?.findings);
  assert.deepEqual(output.args.inputs??output.args,{floor:c.floor});
  const summary=output.data.summary??output.data.findings;
  assert.equal(summary.digest,plans[c.plan].digest);
  const rows=[],audit=[];
  for(const {name,args,data} of events){
    if(name==='smart_query_page')rows.push(...data.findings.rows);
    if(name==='smart_query_audit')audit.push(...data.findings.rows);
    for(const page of data?.pages??[])(args.stream==='audit'?audit:rows).push(...page.rows);
  }
  evidence(id,summary,rows,audit);
}

const reviewed=read('reviewed');
for(const arm of [...arms,'named'])test(arm+' / replay exact calls, model usage, first choice, evidence and reviewed answers',async()=>{
  let initial;
  for(const [id,q] of Object.entries(questions)){
    const key=arm+'-'+id;
    const r=read('receipts/'+key),review=reviewed[key];
    assert.equal(r.question,q);
    assert.equal(r.stop,'answer');
    assert.equal(hash(r.answer),review.sha256);
    initial??=r.turns[0].tools;
    assert.equal(r.turns[0].tools,initial);
    const events=r.turns.flatMap(t=>t.calls);
    const c=cases[id];
    const selection=events.find(x=>['run_saved','open_saved'].includes(x.name));
    if(key==='named-absent'){
      // The model tried the 71-byte plan despite the 72-byte request.
      // Reproduce the failed attempt and require the runtime to reject it.
      assert.equal(selection.args.digest,plans[4].digest);
      assert.deepEqual(selection.args.expect.find(e=>e.metric==='a.artifactChange'),{metric:'a.artifactChange',op:'gt',value:72});
    }else assert.equal(selection?.args.digest,plans[c.plan]?.digest);
    await replayCalls(r,fn=>session(arm,id,async api=>{
      const result=await fn(api);
      const selected=api.author.selected??result?.digest;
      if(review.blocked){
        assert.equal(selected,undefined);
        assert.equal(selection.data.terminal,true);
        assert.equal(selection.data.issues[0].reason,review.blocked);
        assert.ok(!events.some(x=>x.data?.summary||x.data?.findings));
        assert.equal(review.correct,false);
      }else{
        assert.equal(selected,plans[c.plan]?.digest);
        scored(id,events);
      }
      return result;
    }));
  }
});
