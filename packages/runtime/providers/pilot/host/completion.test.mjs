import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseDeclaration} from './declaration.mjs';
import {preparePilot} from './registry.mjs';
import {pagedSession} from './pagination.mjs';

const summary='smart_query_saved',page='smart_query_page';
const guide=r=>r._meta['hugr/pagination'];
const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const invoke=(s,name,args={})=>s.tools.get(name).invoke(args,new AbortController().signal);

function build({completion,guard=false}={}) {
  const raw=JSON.parse(read('../../../examples/build-growth.json'));
  const q=parseDeclaration(read('../planner/examples/compose-build.yaml'));
  q.inputs={minDelta:{type:'integer',min:-1,max:100}};
  q.from[0].where[0].value={input:'minDelta'};
  q.limit=1;
  if(guard) q.from[1].require.push({field:'project',op:'eq',value:'privateTarget'});
  const p=preparePilot(raw,q);
  return pagedSession(p.open(),p.save(),{completion});
}

test('only a fully read report suggests an answer and input changes start fresh',async()=>{
  const s=build();
  try {
    for(const name of [summary,page]) assert.match(s.tools.get(name).descriptor.description,/abstain on gaps/);
    const first=await invoke(s,summary,{minDelta:-1});
    assert.equal(guide(first).completion,'continue');
    const {reportId}=first.structuredContent.findings;
    const a=await invoke(s,page,{reportId});
    assert.equal(a.structuredContent.findings.complete,true);
    assert.equal(guide(a).completion,'continue');
    assert.equal(guide(await invoke(s,summary,{minDelta:-1})).completion,'continue');
    const b=await invoke(s,page,{reportId,cursor:a.structuredContent.findings.next});
    assert.equal(guide(b).completion,'answer');
    assert.match(guide(b).hint,/if it covers the request/);
    assert.match(guide(b).hint,/requested change/);
    assert.deepEqual(guide(await invoke(s,summary,{minDelta:-1})),guide(b));
    const empty=guide(await invoke(s,summary,{minDelta:50}));
    assert.equal(empty.completion,'answer');
    assert.equal(empty.reason,'no_matches');
    assert.match(empty.hint,/Zero matches for this query/);
    assert.equal(guide(await invoke(s,summary,{minDelta:-1})).completion,'continue');
  } finally {s.close();}
});

test('guard failure signals abstention, preserving safe diagnostic paths',async()=>{
  const s=build({guard:true});
  try {
    const g=guide(await invoke(s,summary,{minDelta:-1}));
    assert.equal(g.completion,'abstain');
    assert.equal(g.reason,'inconclusive');
    assert.deepEqual(g.checkRequirements,[{index:1,fields:['complete','project']}]);
    assert.doesNotMatch(JSON.stringify(g),/privateTarget/);
  } finally {s.close();}
});

test('the final cursor alone cannot establish complete evidence',async()=>{
  for(const values of [{complete:false},{total:2},{returned:2},{rows:[]},{}]) {
    const tool=findings=>({descriptor:{description:'',inputSchema:{properties:{}}},
      invoke:async()=>({structuredContent:{findings}})});
    const tools=new Map([
      [summary,tool({status:'evaluated',matchedRows:1,gaps:[]})],
      [page,tool({rows:[{}],returned:1,total:1,complete:true,next:null,...values})],
    ]);
    const s=pagedSession({tools,close(){}},{});
    try {
      await invoke(s,summary);
      const end=guide(await invoke(s,page));
      assert.equal(end.action,'stop');
      assert.equal(end.completion,Object.keys(values).length?'abstain':'answer');
    } finally {s.close();}
  }
});

test('summary-only correlation reports finish without requesting pages',async()=>{
  const q=parseDeclaration(read('../planner/examples/service-incidents.yaml'));
  q.output={view:'summary'};
  const raw=JSON.parse(read('../../../examples/pilot/services.json'));
  const p=preparePilot(raw,q);
  const s=pagedSession(p.open(),p.save());
  try {
    assert.equal(s.tools.has(page),false);
    const end=guide(await invoke(s,summary));
    assert.equal(end.action,'stop');
    assert.equal(end.reason,'summary_only');
    assert.equal(end.completion,'answer');
  } finally {s.close();}
});

test('receipt replay mode keeps the previous descriptions, metadata and errors',async()=>{
  const s=build({completion:false});
  try {
    for(const name of [summary,page]) assert.match(s.tools.get(name).descriptor.description,/or an inconclusive report\.$/);
    const r=await invoke(s,summary,{minDelta:50});
    assert.deepEqual(guide(r),{action:'stop',reason:'no_matches',hint:'No matches. Stop paging.'});
    const error=await invoke(s,page,{reportId:r.structuredContent.findings.reportId});
    assert.deepEqual(JSON.parse(error.content[0].text),{error:'no_matches',hint:'No matches. Stop paging.'});
  } finally {s.close();}
});
