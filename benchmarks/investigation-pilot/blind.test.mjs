import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const require=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(require.resolve('tsx'));
const {cases,check}=await import('./blind/cases.mjs');
const {verify}=await import('./blind/verify.mjs');
const {author,authorPrompt,executionPrompt}=await import('./blind/trial.mjs');
const {parseDeclaration}=await import('../../packages/runtime/providers/pilot/host/declaration.mjs');
const read=file=>JSON.parse(readFileSync(new URL('./blind/receipts/'+file+'.json',import.meta.url),'utf8'));

for(const c of cases) for(const arm of ['plain','guided']) test(c.id+' '+arm+' replays the frozen author, MCP calls and independent witnesses',async()=>{
  const receipt=read(c.id+'-'+arm);
  assert.equal(receipt.id,c.id);
  assert.equal(receipt.arm,arm);
  const guided=arm==='guided';
  const prompt=authorPrompt(c,guided);
  const execution=executionPrompt(c,guided);
  assert.ok(prompt.includes(c.question)&&execution.includes(c.question));
  assert.equal(prompt.includes('SKILL.md')||prompt.includes('references/'),guided);
  assert.equal(execution.includes('references/'),guided);
  assert.doesNotMatch(prompt,/SENTRY_AUTH|SUPABASE_ACCESS|evidenceSha256|undefined|expected\(|fixtures\//);
  for(const variant of c.variants) for(const ref of c.expected(variant).refs??[]) {
    assert.ok(!prompt.includes('"'+ref+'"'));
    assert.ok(!execution.includes('"'+ref+'"'));
  }
  assert.equal(receipt.preparation.trials.length,1);
  assert.equal(receipt.execution.calls[0].name,'smart_query_saved');
  for(const step of [...receipt.preparation.usage,...receipt.execution.usage]) {
    assert.equal(step.cost,0);
    assert.equal(step.provider,'Meta');
    assert.ok(step.inputTokens>0&&step.outputTokens>0);
  }
  assert.equal(receipt.pass,c.id!=='capacity');
  assert.deepEqual(receipt.score.replays.map(r=>r.variant),c.variants);
  await verify(c,check,receipt);
});

test('a rejected plan gets one targeted repair with no access to the scored snapshot',async()=>{
  const c=cases.find(x=>x.id==='settlement');
  const good=parseDeclaration(read('settlement-plain').preparation.trials[0].text);
  const bad={...good,groupBy:[good.groupBy]};
  let turns=0;
  const request=async ([{content}])=>{
    turns++;
    if(turns===2) {
      assert.match(content,/"path":"groupBy"/);
      assert.match(content,/groupBy: route/);
      assert.doesNotMatch(content,/t05|t41|t18/);
    }
    return {done_reason:'stop',message:{content:JSON.stringify(turns===1?bad:good)}};
  };
  const result=await author(c,false,request);
  assert.equal(turns,2);
  assert.equal(result.saved.intent.groupBy,'route');
});
