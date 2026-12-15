import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const { trial,nativeActions }=await import('./authoring-trial.mjs');
const { runSaved,example }=await import('./saved-trial.mjs');
const { preparePilot }=await import('../../packages/runtime/providers/pilot/host/registry.mjs');
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const receipts=JSON.parse(read('./skill-receipts.json'));

test('compose skill trial sends only the guide and replays the recorded first submission',async()=>{
  const actions=[...receipts.compose.actions];
  const result=await trial(nativeActions(async messages=>{
    if (messages.length===1) {
      const question=messages[0].content;
      assert.ok(question.endsWith(read('../../skills/hugr-compose-query/SKILL.md')));
      assert.doesNotMatch(question,/basket|offers|vercel\/build_cache_health\n    on:|slowerBySeconds/);
    }
    const args=actions.shift();
    return {done_reason:'stop',message:{tool_calls:[{function:{name:Object.keys(args)[0],arguments:args}}]}};
  },true,true),{contracts:true,feedback:true});
  assert.equal(result.score.pass,true);
  assert.equal(result.attempts,1);
  assert.equal(result.inspections,1);
  assert.deepEqual(result.score,receipts.compose.score);
});

test('the documented YAML runs directly against the stock synthetic build host',async()=>{
  const {host,query}=example();
  const candidate=preparePilot(host,query);
  assert.equal(candidate.plan.maxProviderReads,0);
  const session=preparePilot(host,candidate.save()).open();
  const call=async (tool,args)=>(await session.tools.get(tool).invoke(args,new AbortController().signal)).structuredContent.findings;
  try {
    const {matchedRows,reportId}=await call('smart_query_saved',{seconds:30});
    assert.equal(matchedRows,1);
    const {rows}=await call('smart_query_page',{reportId});
    assert.deepEqual(rows.map(r=>[r.stage,r.slowerBySeconds,r.projectGrowthBytes]),[['compile',50,30]]);
  } finally { session.close(); }
});

// Use fresh server-issued IDs and cursors when replaying the recorded paths.
for (const id of ['run','initialRun']) test('saved query skill replays '+id+' over MCP',async()=>{
  const receipt=receipts[id];
  let reportId,cursor;
  const queue=[...receipt.calls];
  const actual=await runSaved(async (messages,tools)=>{
    assert.deepEqual(tools.map(t=>t.function.name).sort(),['smart_query_page','smart_query_saved']);
    assert.ok(messages[0].content.endsWith(read('../../skills/hugr-run-query/SKILL.md')));
    if (messages.length>1) {
      const f=JSON.parse(messages.at(-1).content).findings;
      reportId=f.reportId;
      cursor=f.next;
    }
    const action=queue.shift();
    if (!action) return {done_reason:'stop',message:{content:JSON.stringify(receipt.answer),tool_calls:[]}};
    const fn=action.seconds!==undefined?{name:'smart_query_saved',arguments:{seconds:action.seconds}}:
      {name:'smart_query_page',arguments:{reportId,...(cursor?{cursor}:{})}};
    return {done_reason:'stop',message:{tool_calls:[{function:fn}]}};
  });
  assert.deepEqual(actual.calls,receipt.calls);
  assert.equal(actual.correct,true);
  assert.equal(actual.verified,id==='run');
  assert.equal(actual.pass,id==='run');
});

test('sequence guide examples save and return one event path per order or mapped service',async()=>{
  const {parseDeclaration}=await import('../../packages/runtime/providers/pilot/host/declaration.mjs');
  const guide=read('../../skills/hugr-compose-correlation/references/sequences.md');
  const examples=[...guide.matchAll(/```yaml\n([\s\S]*?)```/g)].map(m=>parseDeclaration(m[1]));
  assert.deepEqual(examples.map(q=>q.by),['order','service']);
  for (const query of examples) {
    const order=query.by==='order';
    const host=JSON.parse(read('../../packages/runtime/examples/pilot/'+(order?'shop':'services')+'.json'));
    const candidate=preparePilot(host,query);
    assert.equal(candidate.plan.ready,true);
    assert.equal(candidate.plan.providerReads,0);
    assert.equal(candidate.plan.route,'linked');
    const session=preparePilot(host,candidate.save()).open();
    const call=async tool=>(await session.tools.get(tool).invoke({},new AbortController().signal)).structuredContent.findings;
    try {
      const summary=await call('smart_query_saved');
      assert.equal(summary.status,'observed');
      assert.equal(order?summary.matchedOrders:summary.matchedServices,order?1:2);
      const {rows,next}=await call('smart_query_page');
      assert.equal(next,null);
      assert.deepEqual(rows.map(({ref,trace})=>[ref,trace.map(e=>[e.ref,e.at])]),order?
        [['o4',[['r4',105],['a4',110],['retry_4',218]]]]:
        [['billing',[['d4',2800],['i4',3700]]],['catalog',[['d2',1400],['i1',1420]]]]);
    } finally { session.close(); }
  }
});
