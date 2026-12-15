import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {preparePilot} from '../host/registry.mjs';
import {parseDeclaration} from '../host/declaration.mjs';
import {project} from './projection.mjs';
import {zeroIssues} from './zero.mjs';

const rule=(field,value)=>({field,op:'eq',value});
const record=(id,verified=false,ok=true)=>({id,verified,ok});

function report({rows=[record('privateRow')],partners=['privateRow'],global=true,
  require=true,complete=true,verified=false,reverse=false,semanticReview=true}={}){
  const steps=[
    {as:'work',source:'a',rows:'rows',on:['rows[].id'],
      where:[rule('rows[].ok',true),rule('rows[].verified',true)]},
    {as:'partner',source:'b',rows:'rows',on:['rows[].id']},
    {as:'gate',source:'c',where:[rule('active',true)],require:[rule('ready',true)]},
  ];
  const results=[{answer:{rows,complete}},
    {answer:{rows:partners.map(id=>({id}))}},{answer:{active:global,ready:require}}];
  if(reverse){steps.reverse();results.reverse();}
  const saved={digest:'D',intent:{from:steps,output:{coverage:verified?'verified':'complete'}}};
  const r=project({steps,projection:[],saved},results,0,semanticReview);
  const {summary}=r;
  r.close();
  return {summary,issues:zeroIssues(saved,summary)};
}

test('a filter review points at a single blocking predicate on otherwise joinable rows',()=>{
  for(const reverse of [true,false]){
    const options={reverse,rows:[record('privateRow'),record('elsewhere'),record('unknown'),
      record('privateRow',false,null),record('privateRow',false,false)]};
    const {summary,issues}=report(options);
    const legacy=report({...options,semanticReview:false});
    const {zeroIssues:alerts,...unchanged}=summary;
    assert.deepEqual(unchanged,legacy.summary);
    assert.deepEqual(legacy.issues,[]);
    assert.equal(summary.matchedRows,0);
    assert.equal(issues.length,1);
    assert.deepEqual(alerts,issues);
    const [{hint,...issue}]=issues;
    assert.ok(hint);
    assert.deepEqual(issue,{code:'filter_emptied_population',as:'work',field:'rows[].verified',
      index:1,examined:5,otherwiseMatching:1});
    assert.doesNotMatch(JSON.stringify(issues),/privateRow|elsewhere/);
    assert.deepEqual(zeroIssues({digest:'other'},summary),[]);
  }
});

test('empty arrays, no common keys, false gates and unresolved evidence are not filter wipeouts',()=>{
  for(const options of [
    {rows:[]},{partners:[]},{partners:['different']},{global:false},
    {rows:[record('other',true)]},{rows:[record('privateRow',true)]},
    {rows:[record('privateRow',false,null)]},{rows:[record('privateRow',false,false)]},
    {require:false},{complete:false},{rows:[record('privateRow',null)]},
    {verified:true,rows:[record('privateRow',null),record('privateRow')]},
  ]){
    const {summary,issues}=report(options);
    assert.deepEqual(issues,[],JSON.stringify(options));
    assert.equal(summary.zeroIssues,undefined);
  }
});

test('dynamic review keeps the same saved plan and checks only the active bound inputs',async t=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  const host=JSON.parse(read('../../../examples/build-growth.json'));
  const q=parseDeclaration(read('../planner/examples/compose-build.yaml'));
  q.inputs={minimum:{type:'integer',min:0,max:999}};
  q.from[0].where[0].value={input:'minimum'};
  const saved=preparePilot(host,q).save();
  const prepared=preparePilot(host,saved,0,{semanticReview:true});
  assert.deepEqual(prepared.save(),saved);
  const run=prepared.open();
  t.after(()=>run.close());
  const call=async minimum=>{
    const r=await run.tools.get('smart_query_saved').invoke({minimum},new AbortController().signal);
    assert.equal(r.isError,undefined);
    return r.structuredContent.findings;
  };
  const zero=await call(998);
  assert.equal(zero.providerReads,0);
  assert.equal(zero.matchedRows,0);
  assert.equal(zeroIssues(saved,zero)[0].field,'rows[].deltaSeconds');
  assert.doesNotMatch(JSON.stringify(zero.zeroIssues),/998/);
  assert.deepEqual(await call(998),zero);
  const match=await call(0);
  assert.equal(match.matchedRows,1);
  assert.notEqual(match.reportId,zero.reportId);
  assert.equal(match.zeroIssues,undefined);
  assert.equal(match.providerReads,0);
});
