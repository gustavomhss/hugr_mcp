import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { parseDeclaration } from './declaration.mjs';
import { preparePilot, findCapabilities } from './registry.mjs';
import { outputInfo } from '../catalog/index.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const hostFile=path('../../../examples/pilot/services.json');
const queryFile=path('../planner/examples/service-incidents.yaml');
const host=()=>JSON.parse(readFileSync(hostFile,'utf8'));
const query=()=>parseDeclaration(readFileSync(queryFile,'utf8'));
const signal=new AbortController().signal;
function tools(candidate) {
  const {tools,close}=candidate.open();
  return {close,summary:()=>tools.get('smart_query_saved').invoke({},signal),
    page:(args={})=>tools.get('smart_query_page').invoke(args,signal)};
}
test('discovery advertises the scoped service relation and saved plans require both permissions',()=>{
  const input=host(), q=query();
  for (const text of ['Incidentes após deploy','Incidents after deployments']) {
    const info=findCapabilities(input,text);
    assert.equal(info.correlation.by,'service');
    assert.deepEqual(info.correlation.sequence.requiredSources,['deployments','incidents']);
    assert.ok(!info.correlation.fields.includes('amountMinor'));
  }
  assert.equal(outputInfo('service_impact').correlations[0].by,'service');
  const pilot=preparePilot(input,q);
  const saved=pilot.save();
  assert.deepEqual(preparePilot(input,saved).plan,pilot.plan);
  input.selected.pop();
  assert.equal(preparePilot(input,saved).plan.status,'missing');
  assert.ok(!findCapabilities(input,'Incidentes após deploy').correlation);
  saved.intent.sequence[1].withinSeconds=800;
  assert.throws(()=>preparePilot(host(),saved),/digest_mismatch/);
});
test('strict domain boundaries reject fields, predicates, joins and mixed sources',()=>{
  const raw=host();
  for (const patch of [{outcome:'recovered'},{groupBy:'route'},{by:'order'},
    {sequence:[{from:'deployments',outcome:'succeeded'},{from:'attempts',state:'failed',withinSeconds:10}]}]) {
    assert.throws(()=>preparePilot(raw,{...query(),...patch}),/invalid_correlation/);
  }
  for (const patch of [{output:{view:'rows',fields:['amountMinor'],limit:10}},
    {question:'investigate_payment_failure'},{use:['service_impact','payment_outcome']}]) {
    assert.notEqual(preparePilot(raw,{...query(),...patch}).plan.status,'ready');
  }
  for (const change of [
    e=>e.services.push(e.services[0]),e=>e.incidents[0].service='other',
    e=>e.incidents[0].ref=e.deployments[0].ref,e=>e.incidents[0].at=e.scope.end,
    e=>e.scope.environment='staging',e=>e.orders=[],
  ]) {
    const input=host();
    change(input.evidence);
    assert.throws(()=>preparePilot(input,query()));
  }
});
test('service paths require the same entity, time order and inclusive maximum gap',async()=>{
  const q=query(),raw=host();
  q.output.limit=1;
  const api=tools(preparePilot(raw,q));
  const f=(await api.summary()).structuredContent.findings;
  assert.equal(f.selectedServices,3);
  assert.equal(f.matchedServices,2);
  assert.equal(f.orderValueMinor,undefined);
  const first=(await api.page()).structuredContent.findings;
  assert.equal(first.rows[0].ref,'billing');
  assert.equal(first.rows[0].trace[1].at-first.rows[0].trace[0].at,900);
  const last=(await api.page({cursor:first.next})).structuredContent.findings;
  assert.deepEqual(last.rows,[{ref:'catalog',tier:'critical',trace:[{ref:'d2',at:1400},{ref:'i1',at:1420}]}]);
  assert.equal(last.next,null);
  api.close();
  q.sequence[1].withinSeconds=899;
  q.groupBy='tier';
  const changed=tools(preparePilot(raw,q));
  assert.deepEqual((await changed.summary()).structuredContent.findings.groups,[{key:'critical',services:1}]);
  raw.evidence.incidents=raw.evidence.incidents.filter(i=>i.service!=='catalog');
  assert.equal((await tools(preparePilot(raw,q)).summary()).structuredContent.findings.matchedServices,0);
});
test('a three-step query on the same data works in either event direction',async()=>{
  const q=query();
  q.sequence.unshift({from:'deployments',outcome:'failed'});
  q.sequence[1].withinSeconds=300;
  const api=tools(preparePilot(host(),q));
  assert.deepEqual((await api.page()).structuredContent.findings.rows[0].trace.map(e=>e.ref),['d1','d2','i1']);
  q.sequence=[{from:'incidents',event:'opened'},{from:'deployments',outcome:'succeeded',withinSeconds:60}];
  const reversed=tools(preparePilot(host(),q));
  assert.equal((await reversed.page()).structuredContent.findings.rows[0].ref,'search');
});
test('incomplete histories withhold totals and pages',async()=>{
  const input=host();
  input.evidence.scope.complete.incidents=false;
  const api=tools(preparePilot(input,query()));
  const f=(await api.summary()).structuredContent.findings;
  assert.equal(f.status,'inconclusive');
  assert.equal(f.matchedServices,null);
  assert.deepEqual(f.gaps,['incomplete_incidents']);
  assert.deepEqual((await api.page()).structuredContent.findings,{rows:[],total:null,returned:0,next:null,complete:false});
});
test('stdio uses the service output contract and only the pinned projection',async()=>{
  const client=new Client({name:'service-test',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,env:{},
    args:[path('../../../bin/local-pilot.mjs'),'serve',hostFile,queryFile]});
  try {
    await client.connect(transport);
    const call=name=>client.callTool({name,arguments:{}});
    const f=(await call('smart_query_saved')).structuredContent.findings;
    assert.equal(f.matchedServices,2);
    assert.deepEqual(Object.keys((await call('smart_query_page')).structuredContent.findings.rows[0]).sort(),
      ['ref','tier','trace']);
  } finally { await client.close(); }
});

const start=1750000000;
const iso=n=>new Date((start+n)*1000).toISOString();
function fixture() {
  const raw={serviceHistory:{
    scope:{environment:'production',start,end:start+1000,complete:{deployments:true,incidents:true}},
    pagerduty:{region:'eu'},mappings:[
      {ref:'shop',team:'sales',tier:'critical',teamId:'team_demo',projectId:'prj_shop',serviceId:'PSHOP'},
      {ref:'search',team:'sales',tier:'standard',teamId:'team_demo',projectId:'prj_search',serviceId:'PSEARCH'},
    ],
  }};
  const calls=[],settings={};
  async function fetchImpl(url,options) {
    calls.push(url.hostname);
    assert.equal(options.method,'GET');
    const q=url.searchParams;
    if (url.hostname==='api.vercel.com') {
      assert.equal(url.pathname,'/v7/deployments');
      assert.equal(q.get('teamId'),'team_demo');
      assert.equal(q.get('target'),'production');
      const projectId=q.get('projectId');
      const row={id:'dpl_'+projectId,projectId,ownerId:'team_demo',target:'production',
        createdAt:start*1000,ready:(start+(projectId==='prj_shop'?10:100))*1000,
        gitSource:{sha:'a'.repeat(40)},readyState:'READY'};
      if (settings.partial) delete row.ready;
      return Response.json({deployments:[row],pagination:{count:1,next:null}});
    }
    assert.equal(url.hostname,'api.eu.pagerduty.com');
    assert.equal(url.pathname,'/incidents');
    assert.equal(q.get('since'),iso(0));
    assert.equal(q.get('until'),iso(1000));
    const id=q.get('service_ids[]');
    assert.ok(['PSHOP','PSEARCH'].includes(id));
    const offset=Number(q.get('offset'));
    return Response.json({offset,limit:1,more:!offset,total:2,incidents:[{
      id:'case_'+id+offset,service:{id:settings.mixed?'POUTSIDE':id},created_at:iso(offset?1000:50),
    }]});
  }
  const deps={clock:()=>(start+2000)*1000,env:{VERCEL_TOKEN:'fixture-v',PAGERDUTY_API_TOKEN:'fixture-p'},fetchImpl};
  return {raw,calls,settings,deps};
}
test('two mapped projects use one read cap, private cursors and a reusable service snapshot',async()=>{
  const {raw,calls,deps}=fixture();
  const candidate=preparePilot(raw,query(),6,deps);
  assert.equal(candidate.plan.minProviderReads,4);
  assert.doesNotMatch(JSON.stringify([candidate.plan,candidate.save()]),/PSHOP|prj_shop|fixture-/);
  const api=tools(candidate);
  assert.equal(calls.length,0);
  const result=await api.summary();
  assert.equal(result.isError,undefined);
  const f=result.structuredContent.findings;
  assert.equal(f.matchedServices,1);
  assert.equal(f.collection.incidents,2);
  assert.deepEqual(f.collection.byProvider,{pagerduty:4,vercel:2});
  const page=(await api.page()).structuredContent.findings;
  assert.equal(page.rows[0].ref,'shop');
  assert.doesNotMatch(JSON.stringify([page,f]),/PSHOP|dpl_|prj_|case_|fixture-/);
  assert.deepEqual((await api.summary()).structuredContent,result.structuredContent);
  assert.equal(calls.length,6);
});
test('invalid mappings, missing credentials and future windows block all I/O',async()=>{
  const {raw,calls,deps}=fixture();
  assert.equal(preparePilot(raw,query(),3,deps).plan.ready,false);
  for (const key of ['ref','serviceId','projectId']) {
    const copy=structuredClone(raw);
    copy.serviceHistory.mappings[0][key]=copy.serviceHistory.mappings[1][key];
    assert.throws(()=>preparePilot(copy,query(),6,deps));
  }
  assert.throws(()=>preparePilot(raw,query(),6,{...deps,clock:()=>start*1000}),/invalid_window/);
  const api=tools(preparePilot(raw,query(),6,{...deps,env:{VERCEL_TOKEN:'fixture'}}));
  assert.equal((await api.summary()).isError,true);
  assert.equal(calls.length,0);
});
test('partial deployment history, excess pages and scope mismatch cannot establish a total',async()=>{
  for (const kind of ['partial','limited','mixed']) {
    const {raw,settings,deps,calls}=fixture();
    settings[kind]=true;
    const api=tools(preparePilot(raw,query(),kind==='limited'?5:6,deps));
    const r=await api.summary();
    if (kind==='partial') {
      assert.equal(r.structuredContent.findings.matchedServices,null);
      assert.deepEqual(r.structuredContent.findings.gaps,['incomplete_deployments']);
    } else {
      assert.equal(r.isError,true);
      assert.equal((await api.page()).isError,true);
    }
    assert.ok(calls.length<=(kind==='limited'?5:6));
  }
});
