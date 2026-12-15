import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packageSkills } from '../../scripts/package-skills.mjs';
import receipts from './routing-receipts.json' with {type:'json'};

const runtime=createRequire(new URL('../../packages/runtime/package.json',import.meta.url));
await import(runtime.resolve('tsx'));
const {parse}=runtime('yaml');
const {choose,questions}=await import('./routing-trial.mjs');
const {transfer}=await import('./transfer-trial.mjs');
const sha=data=>createHash('sha256').update(data).digest('hex');

test('pilot artifact installs from a clean directory with all three guides and their references',t=>{
  const root=mkdtempSync(join(tmpdir(),'hugr-skills-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dest=join(root,'bundle');
  packageSkills(dest);
  assert.throws(()=>packageSkills(dest),{code:'EEXIST'});
  const read=file=>readFileSync(join(dest,file),'utf8');
  const files=read('SHA256SUMS').trim().split('\n').map(line=>{
    const [digest,path]=line.split('  ');
    assert.equal(sha(read(path)),digest);
    assert.equal(read(path),readFileSync(new URL('../../'+path,import.meta.url),'utf8'));
    return path;
  });
  const actual=readdirSync(dest,{recursive:true,withFileTypes:true}).filter(f=>!f.isDirectory())
    .map(f=>join(f.parentPath,f.name).slice(dest.length+1).replaceAll('\\','/'));
  assert.deepEqual(actual.sort(),[...files,'SHA256SUMS'].sort());
  assert.equal(files.length,10);
  assert.ok(files.includes('LICENSE'));
  for (const name of ['hugr-run-query','hugr-compose-query','hugr-compose-correlation']) {
    const base='skills/'+name+'/';
    const guide=read(base+'SKILL.md');
    if (name==='hugr-run-query') assert.equal(sha(guide),receipts.revised.skillSha256);
    const meta=parse(guide.split(/^---$/m)[1]);
    assert.equal(meta.name,name);
    assert.ok(meta.description);
    assert.ok(parse(read(base+'agents/openai.yaml')).interface.default_prompt.includes('$'+name));
    const links=[...guide.matchAll(/\]\((references\/[^)]+)\)/g)];
    assert.equal(links.length,1);
    assert.ok(read(base+links[0][1]).length);
  }
});

test('routing presents only descriptions and scores choices independently of execution',async()=>{
  assert.equal(new Set(questions.map(q=>q[0])).size,16);
  for (const [key,round] of Object.entries(receipts)) {
    const cases=key==='initial'?questions.slice(0,12):questions;
    assert.deepEqual(round.routes.map(r=>r.id),cases.map(q=>q[0]));
    for (const [i,record] of round.routes.entries()) {
      const [,question,expected]=cases[i];
      const choice=await choose(async(messages,tools)=>{
        assert.equal(messages.length,2);
        assert.equal(messages[1].content,question);
        assert.deepEqual(tools.map(t=>t.function.name),['hugr-compose-query','hugr-run-query','direct','neither']);
        assert.doesNotMatch(JSON.stringify([messages,tools]),/matchedRows|next_page|fixture|references\/|\.md|expected/);
        return {done_reason:'stop',message:{tool_calls:[{function:{name:record.selected,arguments:{}}}]}};
      },question);
      assert.equal(choice,record.selected);
      assert.equal(choice===expected,record.pass);
      assert.equal(record.usage.cost,0);
    }
  }
});

test('malformed or ambiguous selections cannot count as a successful choice',async()=>{
  const fn={function:{name:'direct',arguments:{}}};
  for(const tool_calls of [[],[fn,fn],[{function:{name:'direct',arguments:{foo:1}}}],[{function:{name:'other',arguments:{}}}]]) {
    assert.equal(await choose(async()=>({done_reason:'stop',message:{tool_calls}}),'test'),'invalid');
  }
});

for (const [round,data] of Object.entries(receipts)) {
  test(round+' retains every paired task and its recorded outcome',()=>{
    const arms=round==='initial'?[false,true]:[true];
    assert.deepEqual(data.transfer.map(t=>[t.id,t.withSkill]),
      ['rows','gap','empty'].flatMap(id=>arms.map(guided=>[id,guided])));
    assert.deepEqual(data.routes.filter(t=>!t.pass).map(t=>t.id),['refund']);
    if (round==='revised') assert.ok(data.transfer.every(t=>t.pass));
  });
  for (const record of data.transfer) {
    const {id,withSkill,usage,...expected}=record;
    test('replay '+round+' '+id+(withSkill?' guided':' control'),async()=>{
      let reportId,cursor;
      const queue=[...record.calls];
      const actual=await transfer(async messages=>{
        assert.equal(messages[0].content.includes('Usage skill'),withSkill);
        if (messages.length>1) {
          const f=JSON.parse(messages.at(-1).content).findings;
          reportId=f.reportId;
          cursor=f.next;
        }
        const action=queue.shift();
        if (!action) return {done_reason:'stop',message:{content:JSON.stringify(record.answer),tool_calls:[]}};
        const fn='sampleFloor' in action?{name:'smart_query_saved',arguments:{sampleFloor:action.sampleFloor}}:
          {name:'smart_query_page',arguments:{reportId,...(cursor?{cursor}:{})}};
        return {done_reason:'stop',message:{tool_calls:[{function:fn}]}};
      },id,withSkill);
      assert.deepEqual(actual,{id,withSkill,...expected});
      assert.equal(actual.reads,3);
      assert.equal(usage.length,actual.calls.length+1);
      assert.ok(usage.every(u=>u.cost===0));
    });
  }
}
