import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createLocalServer } from '../../../src/server.ts';
import { examples } from '../../sentry.examples.mjs';
import { tasks } from '../../tasks/vercel.examples.mjs';
import { preparePilot } from './registry.mjs';
import { parseDeclaration } from './declaration.mjs';
import { compileProjection } from '../planner/compose.mjs';
import { project } from '../evidence/projection.mjs';

const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const build=()=>JSON.parse(read('../../../examples/build-growth.json'));
const example=(key='build')=>parseDeclaration(read('../planner/examples/compose-'+key+'.yaml'));
const invoke=(r,tool='smart_query_saved',args={})=>r.tools.get(tool).invoke(args,new AbortController().signal);
const result=async call=>{
  const reply=await call;
  assert.equal(reply.isError,undefined,JSON.stringify(reply.content));
  return reply.structuredContent.findings;
};
test('projected types, guard, identity and saved contract stay fixed across hosts',async()=>{
  const raw=build(),query=example();
  const candidate=preparePilot(raw,query);
  assert.deepEqual(candidate.plan.fields,{project:'string',stage:'string',slowerBySeconds:'number',growthBytes:'number'});
  const saved=candidate.save();
  assert.doesNotMatch(JSON.stringify(saved),/store|baseline/);
  query.select.project='assets.after';
  const run=preparePilot(raw,saved).open();
  assert.equal((await invoke(run,'smart_query_page')).isError,true);
  assert.equal((await result(invoke(run))).matchedRows,1);
  assert.deepEqual((await result(invoke(run,'smart_query_page'))).rows,[{
    stage:'compile',slowerBySeconds:50,growthBytes:30,project:'store',trace:{cache:0,assets:null},
  }]);
  run.close();
  assert.equal((await invoke(run)).isError,true);
  raw.sources.pop();
  assert.equal(preparePilot(raw,saved).plan.ready,false);
  const tamper=structuredClone(saved);
  tamper.intent.limit=1;
  assert.throws(()=>preparePilot(raw,tamper),/saved_digest_mismatch/);
  saved.contracts='a'.repeat(64);
  assert.throws(()=>preparePilot(raw,saved),/changed_contract/);
});
test('bad field types, unavailable keys, unused reads and accidental products fail during compilation',()=>{
  for (const edit of [
    q=>q.from[0].on=['rows[].seconds'],q=>q.from[1].on=['complete'],
    q=>delete q.from[1].on,q=>q.from[0].where[0].value='0',
    q=>q.select.other='assets.byLabel[].label',q=>q.select.second='cache.cohort[].build',
    q=>q.select.trace='assets.project',q=>q.from[1].as='cache',
    q=>q.select.project='cache.constructor',q=>q.from[0].source='unregistered/tool',
    q=>q.from[0].args={connection:'other'},q=>q.from[0].options={},
    q=>q.from.push({as:'extra',source:q.from[0].source}),
    q=>q.select.unknown='missing.rows[].state',
  ]) {
    const q=example(); edit(q);
    if (q.select.other) for (const s of q.from) delete s.on;
    assert.throws(()=>preparePilot(build(),q),undefined,String(edit));
  }
});
test('multiple aliases share a collection, page by cursor, and drop unrequested host sources',async()=>{
  const raw=build(),q=example();
  delete q.from[0].where;
  q.limit=1;
  q.from.push({as:'labels',source:q.from[1].source,on:['project'],where:[{field:'byLabel[].label',op:'eq',value:'app'}]});
  q.select.growth='labels.byLabel[].knownGrowth';
  raw.sources.push({id:'sentry/deploy_regression_report',options:{}});
  const request=preparePilot(raw,q);
  assert.equal(request.plan.sources.length,2);
  const run=request.open();
  assert.equal((await result(invoke(run))).matchedRows,2);
  const one=await result(invoke(run,'smart_query_page'));
  assert.equal(one.rows[0].growth,30);
  const two=await result(invoke(run,'smart_query_page',{cursor:one.next}));
  assert.equal(two.next,null);
  assert.notEqual(one.rows[0].stage,two.rows[0].stage);
  const other=request.open();
  await result(invoke(other));
  assert.equal((await invoke(other,'smart_query_page',{cursor:one.next})).isError,true);
  assert.equal((await invoke(run,'smart_query_page',{fields:['key']})).isError,true);
});
test('first relation preserves repeated keys, compound keys never cross tenants or multiply matches',()=>{
  const q=example();
  q.from[0].on=['project','rows[].stage'];
  q.from[1].on=['project','rows[].label'];
  const compiled=compileProjection(q);
  const cache={project:'a',rows:[{stage:'app',deltaSeconds:4},{stage:'app',deltaSeconds:9}]};
  const assets={project:'a',complete:true,knownGrowth:4,netBytes:0,rows:[{label:'app'}]};
  const run=(a=assets,c=cache)=>project(compiled,[{answer:c},{answer:a}],0).summary;
  assert.equal(run().matchedRows,2);
  assert.equal(run({...assets,project:'b'}).matchedRows,0);
  for (const [change,gap] of [[{rows:[{label:'app'},{label:'app'}]},'ambiguous_key'],
    [{rows:[{label:'unknown'}]},'missing_key'],[{project:null},'missing_key'],
    [{complete:false},'guard_failed'],[{rowSummary:{omittedRows:1}},'incomplete'],[{rows:null},'missing_array']]) {
    const f=run({...assets,...change});
    assert.equal(f.matchedRows,null);
    assert.ok(f.gaps.includes('assets.'+gap),gap);
  }
});

function routes() {
  const q=example('routes');
  const [release,latency,manifest,monitor]=q.from.map(s=>s.source);
  const {start,end}=examples[release].options;
  const counter=[];
  const raw={version:1,bindScope:true,sources:[release,latency].map(id=>({
    id,connection:{region:'global'},options:structuredClone(examples[id].options),
  }))};
  raw.sources[0].options.minimumRequests=1;
  const routePolicy=structuredClone(tasks[manifest].options);
  for (const rule of [routePolicy.approved[0],routePolicy.baseline.rows[0],routePolicy.revised.rows[0]]) rule.route='cart';
  raw.sources.push({id:manifest,options:routePolicy},{id:monitor,options:{
    monitor:'store',window:{start,end},observations:{monitor:'store',coverage:[{start,end}],
      interruptions:[{start:start+10,end:start+70}],interruptionsComplete:true},
  }});
  const deps={clock:()=>examples[release].now*1000,env:{SENTRY_AUTH_TOKEN:'fixture'},async fetchImpl(url) {
    assert.equal(url.hostname,'sentry.io');
    const query=Object.fromEntries(url.searchParams);
    const source=query.dataset==='spans'?latency:release;
    counter.push(source);
    const {body,headers}=await examples[source].mock({query,path:url.pathname});
    return Response.json(body,{headers});
  }};
  return {q,raw,deps,counter};
}
test('MCP joins three collections from Sentry and Vercel with Cloudflare context once',async()=>{
  const {q,raw,deps,counter}=routes();
  const run=preparePilot(raw,q,3,deps).open();
  const server=createLocalServer(run.tools);
  const client=new Client({name:'compose',version:'1'});
  const [left,right]=InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right); await client.connect(left);
    const call=name=>result(client.callTool({name,arguments:{}}));
    assert.equal(counter.length,0);
    const report=await call('smart_query_saved');
    assert.equal(report.matchedRows,1,JSON.stringify(report));
    assert.deepEqual(report.context,['monitor']);
    assert.deepEqual((await call('smart_query_page')).rows,[{
      route:'cart',versionComparison:'higher',sufficientVolume:true,recentSamples:1,
      methodChange:'new',monitorMinutes:1,trace:{release:0,latency:0,manifest:0,monitor:null},
    }]);
    assert.deepEqual(await call('smart_query_saved'),report);
    assert.equal(counter.length,3);
  } finally { run.close(); await client.close(); await server.close(); }
});
test('insufficient read allowance cannot return partial pages or retry a failed collection',async()=>{
  const {q,raw,deps,counter}=routes();
  assert.equal(preparePilot(raw,q,0,deps).plan.ready,false);
  const run=preparePilot(raw,q,2,deps).open();
  assert.equal((await invoke(run)).isError,true);
  assert.equal((await invoke(run,'smart_query_page')).isError,true);
  assert.equal((await invoke(run)).isError,true);
  assert.equal(counter.length,2);
});

test('38 typed aliases share one read-only snapshot and exceed the old six-step limit',async()=>{
  const raw=build(),source=raw.sources[0].id;
  const q={operation:'compose',from:Array.from({length:38},(_,i)=>({
    as:'asset'+i,source,where:[{field:'knownGrowth',op:'gt',value:i-10}],
  })),select:{growth:'asset0.knownGrowth'},limit:1};
  const candidate=preparePilot(raw,q);
  assert.deepEqual(candidate.plan.sources,[source]);
  const run=candidate.open();
  const report=await result(invoke(run));
  assert.equal(report.sources.length,38);
  assert.equal(report.matchedRows,1);
  assert.equal(new Set(report.sources.map(s=>s.sourceSha256)).size,1);
  assert.equal((await result(invoke(run,'smart_query_page'))).rows[0].growth,30);
  q.from.push({as:'extra',source});
  assert.throws(()=>preparePilot(raw,q));
});

test('a second use of a remote source does not refetch it or join an unrelated route',async()=>{
  const {q,raw,deps,counter}=routes();
  q.from.push({source:q.from[0].source,as:'rollout'});
  q.select.excluded='rollout.outsideWindow';
  raw.sources[1].options.routes[0].alias='unrelated';
  const candidate=preparePilot(raw,q,3,deps);
  assert.equal(candidate.plan.sources.length,4);
  const run=candidate.open();
  assert.equal((await result(invoke(run))).matchedRows,0);
  assert.equal(counter.length,3);
});

test('many-to-many expands only by explicit request, counts before paging and preserves both offsets',async()=>{
  const q=example('many'), raw=build();
  const saved=preparePilot(raw,q).save();
  const run=preparePilot(raw,saved).open();
  const summary=await result(invoke(run));
  assert.equal(summary.matchedRows,4);
  assert.deepEqual(summary.join,q.join);
  const first=await result(invoke(run,'smart_query_page'));
  const last=await result(invoke(run,'smart_query_page',{cursor:first.next}));
  assert.equal(first.returned,3);
  assert.equal(last.next,null);
  assert.deepEqual([...first.rows,...last.rows].map(r=>r.trace),[
    {build:0,artifact:0},{build:0,artifact:1},{build:1,artifact:0},{build:1,artifact:1},
  ]);
  q.join.maxRows=4;
  assert.equal((await result(invoke(preparePilot(raw,q).open()))).matchedRows,4);
  q.join.maxRows=3;
  const limited=preparePilot(raw,q).open();
  const summary2=await result(invoke(limited));
  assert.equal(summary2.matchedRows,null);
  assert.deepEqual(summary2.gaps,['join.max_rows']);
  assert.deepEqual((await result(invoke(limited,'smart_query_page'))).rows,[]);
  delete q.join;
  assert.deepEqual((await result(invoke(preparePilot(raw,q).open()))).gaps,['artifact.ambiguous_key']);
  for (const maxRows of [0,-1,1.5,1000001]) {
    q.join={mode:'many_to_many',maxRows};
    assert.throws(()=>preparePilot(raw,q));
  }
});
test('three-way expansion is lazy, bounded, stable, and limited to exact compound keys',()=>{
  const q=example('many');
  q.from.push({...structuredClone(q.from[1]),as:'later'});
  q.from[0].on.push('rows[].stage');
  for (const source of q.from.slice(1)) source.on.push('rows[].label');
  q.select.other='later.rows[].key';
  q.join.maxRows=1_000_000;
  const compiled=compileProjection(q);
  const source=n=>({answer:{project:'a',complete:true,rows:Array.from({length:n},(_,i)=>({
    key:'k'+i,label:'compile',stage:'compile',state:'new',
  }))}});
  const x=source(100);
  const run=project(compiled,[x,x,x],0);
  assert.equal(run.summary.matchedRows,1_000_000);
  assert.deepEqual(run.readPage({fields:['trace'],limit:2}).rows.map(r=>r.trace),
    [{build:0,artifact:0,later:0},{build:0,artifact:0,later:1}]);
  run.close();
  const y=source(101);
  assert.deepEqual(project(compiled,[x,x,y],0).summary.gaps,['join.max_rows']);
  y.answer.project='b';
  assert.equal(project(compiled,[x,x,y],0).summary.matchedRows,0);
  y.answer.project='a';
  for (const row of y.answer.rows) row.label='test';
  assert.equal(project(compiled,[x,x,y],0).summary.matchedRows,0);
  y.answer.rows[0].label=null;
  assert.equal(project(compiled,[x,x,y],0).summary.matchedRows,null);
});

test('MCP publishes a pinned input schema, rejects bad values before reads and refilters the same snapshot',async()=>{
  const {q,raw,deps,counter}=routes();
  q.inputs={threshold:{type:'integer',min:0,max:500,description:'Minimum exclusive sample count'}};
  q.from[1].where[0].value={input:'threshold'};
  const candidate=preparePilot(raw,q,3,deps);
  const saved=candidate.save();
  const run=preparePilot(raw,saved,3,deps).open();
  const server=createLocalServer(run.tools);
  const client=new Client({name:'thresholds',version:'1'});
  const [left,right]=InMemoryTransport.createLinkedPair();
  try {
    await server.connect(right); await client.connect(left);
    const tools=(await client.listTools()).tools;
    const schema=tools.find(t=>t.name==='smart_query_saved').inputSchema;
    assert.equal(schema.properties.threshold.maximum,500);
    assert.deepEqual(schema.required,['threshold']);
    assert.deepEqual(schema.properties,candidate.plan.inputSchema.properties);
    const call=args=>client.callTool({name:'smart_query_saved',arguments:args});
    for (const args of [{},{threshold:'1'},{threshold:501},{threshold:0.5},{threshold:-1},{threshold:0,host:'x'}])
      assert.equal((await call(args)).isError,true);
    assert.equal(counter.length,0);
    const first=await result(call({threshold:0}));
    assert.equal(first.matchedRows,1);
    const second=await result(call({threshold:1}));
    assert.equal(second.matchedRows,0);
    assert.notEqual(second.reportId,first.reportId);
    assert.equal(first.digest,saved.digest);
    assert.equal(second.digest,first.digest);
    assert.deepEqual(await result(call({threshold:1})),second);
    assert.equal(counter.length,3);
    const page=reportId=>client.callTool({name:'smart_query_page',arguments:{reportId}});
    assert.equal((await page(first.reportId)).isError,true);
    assert.equal((await result(page(second.reportId))).total,0);
  } finally { run.close(); await client.close(); await server.close(); }
});

test('changing a bound diagnostic argument recalculates from the same Vercel data within host scope',async()=>{
  const {examples}=await import('../../vercel.examples.mjs');
  const source='vercel/canary_health_snapshot';
  const {options,now,mock}=examples[source];
  const raw={version:1,bindScope:true,sources:[{id:source,options,connection:{}},build().sources[0]]};
  const q={operation:'compose',inputs:{minimum:{type:'integer',min:1,max:1000}},
    from:[{as:'rollout',source,args:{minimumRequests:{input:'minimum'}}},
      {as:'files',source:raw.sources[1].id}],select:{result:'rollout.comparison',project:'files.project'},limit:2};
  let reads=0;
  const deps={env:{VERCEL_TOKEN:'synthetic'},clock:()=>now*1000,async fetchImpl(url) {
    reads++;
    const {body,headers}=await mock({path:url.pathname});
    return Response.json(body,{headers});
  }};
  const run=preparePilot(raw,q,8,deps).open();
  const check=async minimum=>{
    const {reportId}=await result(invoke(run,'smart_query_saved',{minimum}));
    return (await result(invoke(run,'smart_query_page',{reportId}))).rows[0].result;
  };
  const first=await check(100);
  const count=reads;
  assert.ok(count>0);
  assert.notEqual(await check(300),first);
  assert.equal(reads,count);
  run.close();
  for (const definition of [{type:'number',min:1,max:1000},{type:'integer',min:0,max:1000},
    {type:'integer',min:1,max:16_000_001},{type:'boolean'}]) {
    q.inputs.minimum=definition;
    assert.throws(()=>preparePilot(raw,q,8,deps),/incompatible_argument/);
  }
});

function filtered() {
  const q=example('many');
  q.inputs={stage:{type:'string',enum:['compile','install']},complete:{type:'boolean'}};
  q.from[0].where=[{field:'rows[].stage',op:'eq',value:{input:'stage'}}];
  q.from[1].where=[{field:'complete',op:'eq',value:{input:'complete'}}];
  q.limit=1;
  return q;
}

test('a report and its continuation stay paired through input changes, rejection and reuse',async()=>{
  const run=preparePilot(build(),filtered()).open();
  const call=(stage,complete=true)=>invoke(run,'smart_query_saved',{stage,complete});
  const {reportId}=await result(call('compile'));
  const page=args=>invoke(run,'smart_query_page',args);
  const first=await result(page({reportId}));
  assert.ok(first.next);
  assert.equal(first.rows[0].stage,'compile');
  assert.equal((await call('download')).isError,true);
  assert.equal((await call('compile','true')).isError,true);
  assert.equal((await result(page({reportId,cursor:first.next}))).next,null);
  const next=await result(call('install'));
  assert.equal((await page({reportId})).isError,true);
  assert.equal((await page({reportId:next.reportId,cursor:first.next})).isError,true);
  assert.equal((await result(page({reportId:next.reportId}))).rows[0].stage,'install');
  assert.equal((await result(call('install',false))).matchedRows,0);
  assert.notEqual((await result(call('compile'))).reportId,reportId);
  run.close();
  assert.equal((await call('compile')).isError,true);
});

test('the saved digest covers input domains, slots cannot change fixed policy or grammar',()=>{
  const saved=preparePilot(build(),filtered()).save();
  saved.intent.inputs.stage.enum.push('download');
  assert.throws(()=>preparePilot(build(),saved),/saved_digest_mismatch/);
  for (const edit of [
    q=>q.inputs.stage.enum=[],q=>q.inputs.stage.enum.push('compile'),q=>q.inputs.stage={type:'boolean'},
    q=>q.inputs.stage={type:'integer',min:4,max:2},q=>q.inputs.extra={type:'boolean'},
    q=>q.inputs.complete.default=true,q=>q.from[0].where[0].value={input:'missing'},
    q=>q.from[0].where[0].value.extra='x',q=>q.from[1].require[0].value={input:'complete'},
    q=>q.from[0].source={input:'stage'},q=>q.select.project={input:'stage'},
    q=>q.join.maxRows={input:'stage'},q=>q.from[0].on=[{input:'stage'}],
  ]) {
    const q=filtered(); edit(q);
    assert.throws(()=>preparePilot(build(),q),undefined,String(edit));
  }
});

test('re-evaluation cannot extend the original five-minute snapshot lifetime',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()});
  const run=preparePilot(build(),filtered()).open();
  const call=stage=>invoke(run,'smart_query_saved',{stage,complete:true});
  await result(call('install'));
  t.mock.timers.tick(299999);
  const {reportId}=await result(call('compile'));
  t.mock.timers.tick(1);
  assert.equal((await invoke(run,'smart_query_page',{reportId})).isError,true);
  assert.equal((await call('install')).isError,true);
});

test('overlapping calls cannot duplicate a collection or replace an in-flight report',async()=>{
  const {q,raw,deps,counter}=routes();
  q.inputs={minutes:{type:'integer',min:0,max:10}};
  q.from[3].where[0].value={input:'minutes'};
  const run=preparePilot(raw,q,3,deps).open();
  const call=minutes=>invoke(run,'smart_query_saved',{minutes});
  const first=call(0);
  assert.equal((await call(1)).isError,true);
  assert.equal((await result(first)).matchedRows,1);
  assert.equal((await result(call(1))).matchedRows,0);
  assert.equal(counter.length,3);
  run.close();
});
