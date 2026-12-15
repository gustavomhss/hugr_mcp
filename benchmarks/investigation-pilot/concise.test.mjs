import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {arms,session}=await import('./concise/run.mjs');
const {ids,pool,question}=await import('./concise/cases.mjs');
const {checks,controls,reference}=await import('./concise/reference.mjs');
const {verify,actions}=await import('./concise/check.mjs');
const {replayCalls}=await import('./autonomous/verify.mjs');
const {hash}=await import('./blind/session.mjs');
const {conversation}=await import('./autonomous/run.mjs');
const json=file=>JSON.parse(readFileSync(new URL('./concise/'+file+'.json',import.meta.url),'utf8'));

test('independent controls / exact rows, all 48 audit records and the eighth billing pair beyond the cap',async()=>{
  for(const [id,reuse,cap] of [['handover',false],['handover',true],['billing',false],['billing',true],['billing',true,8]]){
    const {plan,actions}=await reference(id,reuse,cap);
    verify(id,reuse,plan,actions,cap);
  }
});

test('the bound workspace publishes exactly authorized IDs, accepts named metrics and confirms a pinned many-to-many contract',async()=>{
  await session('workspace',false,[],async({tools,call,author})=>{
    const ids=pool().host.sources.map(s=>s.id);
    const descriptor=tools.find(t=>t.function.name==='catalog').function;
    const allowed=descriptor.parameters.properties.sources.items.enum;
    assert.equal(allowed.length,26);
    for(const id of ids)assert.ok(allowed.includes(id));
    assert.ok(!tools.some(t=>['query_schema','list_scopes'].includes(t.function.name)));
    assert.ok((await call('catalog',{sources:['not-a-selected-source']})).error);
    const declaration=structuredClone(controls.billing);
    const info=await call('catalog',{sources:declaration.from.map(s=>s.source)});
    assert.equal(info.entries.length,4);
    assert.ok(info.compose.rules.length);
    declaration.from[0].where[1]={metric:'subtotalChange',op:'lt',value:-29};
    const {review,confirmMetrics}=await call('preview_query',{declaration});
    assert.deepEqual(confirmMetrics,['m.subtotalChange']);
    assert.equal(review.output.maxRows,7);
    assert.equal(author.accepted,undefined);
    const result=await call('confirm_query',{digest:review.digest,expect:checks.billing});
    assert.equal(result.saved,true);
    assert.equal(author.accepted.saved.intent.output.fields.desvio,'number');
  });
});

test('provider-free questions, identical initial tool set across tasks and no expected answer in any workspace',async()=>{
  for(const reuse of [false,true]){
    const f=pool(reuse);
    assert.ok(!('expectedOutput' in f||'expectedComparisons' in f));
    for(const arm of [...arms,'workspace']){
      let initial;
      for(const id of ids){
        const q=question(id,reuse);
        assert.doesNotMatch(q,/stripe|sentry|aws|vercel|pagerduty|cloudflare|_query/iu);
        await conversation(q,{usage:[],async request(messages,tools){
          assert.deepEqual(messages,[{role:'user',content:q}]);
          initial??=hash(tools);
          assert.equal(hash(tools),initial);
          return {done_reason:'stop',message:{content:'stop',tool_calls:[]}};
        }},()=>{},fn=>session(arm,reuse,[],fn));
      }
    }
  }
});

const reviewed=json('reviewed');
for(const arm of [...arms,'workspace'])test(arm+' / exact declarations, reports, pages, audits, first selections and final answers',async()=>{
  const plans=[];
  for(const reuse of [false,true])for(const [i,id] of ids.entries()){
    const key=arm+'-'+id+'-'+(reuse?'reuse':'author');
    const r=json('receipts/'+key);
    assert.equal(r.question,question(id,reuse));
    assert.equal(r.stop,'answer');
    assert.equal(hash(r.answer),reviewed[key]);
    const plan=await replayCalls(r,fn=>session(arm,reuse,plans,fn));
    const events=actions(r);
    if(reuse){
      assert.equal(events[0].name,'list_saved');
      assert.equal(events.find(c=>c.name==='open_saved').args.digest,plans[i].digest);
      assert.equal(plan.digest,plans[i].digest);
    }else{
      assert.equal(events.find(c=>c.data?.saved).data.digest,plan.digest);
      plans.push(plan);
    }
    verify(id,reuse,plan,events);
  }
});
