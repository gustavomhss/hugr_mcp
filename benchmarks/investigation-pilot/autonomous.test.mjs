import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {questions}=await import('./autonomous/questions.mjs');
const {trial}=await import('./autonomous/run.mjs');
const {criteria}=await import('./autonomous/criteria.mjs');
const {restore,verifyVariant}=await import('./autonomous/verify.mjs');
const {world}=await import('./autonomous/world.mjs');
const {connect}=await import('./autonomous/session.mjs');

test('unassisted sessions start with a single user message and identical tools, including on unrelated requests',async()=>{
  let first;
  for(const question of [...Object.values(questions),'Qual a previsão do tempo?']) {
    const r=await trial(question,{usage:[],async request(messages,tools) {
      assert.deepEqual(messages,[{role:'user',content:question}]);
      first??=tools;
      assert.deepEqual(tools,first);
      assert.deepEqual(tools.map(t=>t.function.name),['catalog','list_scopes','query_schema','read_skill','save_query']);
      return {done_reason:'stop',message:{content:'abstain',tool_calls:[]}};
    }});
    assert.equal(r.turns.length,1);
    assert.equal(r.answer,'abstain');
  }
});

test('discovery reads no provider data and refuses host overrides and hidden scopes',async()=>{
  const datasets=world();
  let hits=0;
  for(const {deps} of datasets.values()) deps.fetchImpl=()=>{hits++;throw Error('unexpected_read');};
  await connect(datasets,async({call,author})=>{
    const {scopes}=await call('list_scopes',{});
    assert.equal(scopes.length,6);
    assert.equal((await call('catalog',{})).sources.length,108);
    for(const s of scopes) {
      const res=await call('query_schema',{scope:s.scope,operation:s.entity?'correlate':'compose'});
      assert.ok(res.schema);
      assert.doesNotMatch(JSON.stringify([s,res]),/build-luna|junco|k12|AUTH_TOKEN|synthetic|rail-|incomplete_incidents/);
    }
    for(const [name,args] of [
      ['list_scopes',{question:'choose for me'}],['read_skill',{name:'unknown'}],
      ['query_schema',{scope:'unknown',operation:'compose'}],
      ['save_query',{scope:'billing',declaration:{operation:'compose',plan:{}}}],
      ['save_query',{scope:'edge',declaration:{operation:'compose'},reads:10}],
      ['smart_query_saved',{}],
    ]) assert.ok((await call(name,args)).error);
    assert.equal(author.accepted,undefined);
    assert.equal(hits,0);
  });
});

for(const [id,c] of Object.entries(criteria)) test('unassisted '+id+' reproduces tools, declared semantics and data changes',async()=>{
  const receipt=JSON.parse(readFileSync(new URL('./autonomous/receipts/'+id+'.json',import.meta.url),'utf8'));
  const saved=await restore(id,receipt);
  const calls=receipt.turns.flatMap(t=>t.calls);
  const accepted=calls.filter(x=>x.data?.saved);
  assert.equal(accepted.length,1);
  assert.equal(accepted[0].args.scope,c.scope);
  assert.equal(accepted[0].data.digest,saved.digest);
  const summaries=calls.filter(x=>x.name==='smart_query_saved'&&x.data.findings);
  assert.equal(summaries.length,1);
  const pages=calls.filter(x=>x.name==='smart_query_page'&&x.data.findings);
  if(!c.by) assert.deepEqual(Object.values(summaries[0].args),[750]);
  if(c.expected.base===null) assert.equal(summaries[0].data.findings.status,'inconclusive');
  else {
    assert.equal(pages.at(-1).data.findings.next,null);
    assert.equal(pages.flatMap(x=>x.data.findings.rows).length,c.expected.base.length);
    if(c.limit) assert.equal(pages.length,3);
  }
  for(const variant of Object.keys(c.expected)) await verifyVariant(id,saved,variant);
});
