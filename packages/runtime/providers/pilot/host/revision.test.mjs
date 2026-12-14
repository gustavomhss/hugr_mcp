import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mappedRelation } from '../catalog/mapped.mjs';
import { findCapabilities,preparePilot } from './registry.mjs';
import { parseDeclaration } from './declaration.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const catalog=JSON.parse(readFileSync(path('../catalog/entities.json')));
const hostFile=path('../../../examples/pilot/revisions.json');
const queryFile=path('../planner/examples/revision-errors.yaml');
const query=()=>parseDeclaration(readFileSync(queryFile,'utf8'));
const snapshot=()=>JSON.parse(readFileSync(hostFile));
const signal=new AbortController().signal;
function open(candidate) {
  const {tools,close}=candidate.open();
  return {summary:()=>tools.get('smart_query_saved').invoke({},signal),
    page:()=>tools.get('smart_query_page').invoke({},signal),close};
}

test('catalog compiles mapped entities and rejects incompatible streams or executable options',()=>{
  const base=catalog.revision;
  const variant=mappedRelation('build',{...base,population:'builds',dimensions:['project','channel']});
  assert.deepEqual(variant.fields,['ref','project','channel','trace']);
  assert.equal(variant.mapping.matched,'matchedBuilds');
  for (const patch of [
    {streams:['deployments','incidents']},{streams:['deployments','deployments']},
    {streams:['deployments','arbitrary']},{identity:'timestamp'},
    {dimensions:['ref','project']},{dimensions:['project','entity']},
    {dimensions:['team']},{url:'https://invalid.example/'},{population:'constructor'},
  ]) assert.throws(()=>mappedRelation('revision',{...base,...patch}));
});
test('the same YAML can be discovered, pinned and reopened under the selected revision binding',async()=>{
  const host=snapshot();
  const found=findCapabilities(host,'Deploy e erros na nova versão');
  assert.equal(found.correlation.by,'revision');
  assert.deepEqual(found.correlation.sequence.traffic.result,['error','ok']);
  const candidate=preparePilot(host,query());
  const saved=candidate.save();
  const api=open(preparePilot(host,saved));
  const result=(await api.summary()).structuredContent.findings;
  assert.equal(result.matchedRevisions,1);
  assert.deepEqual(result.groups,[{key:'shop',revisions:1}]);
  const rows=(await api.page()).structuredContent.findings.rows;
  assert.deepEqual(rows,[{ref:'shop-a',project:'shop',trace:[
    {ref:'d1',at:1100},{ref:'q1',at:1145},{ref:'q2',at:1160}]}]);
  api.close();
  assert.equal(preparePilot({...host,selected:host.selected.slice(1)},saved).plan.status,'missing');
  assert.throws(()=>preparePilot({...host,evidence:{...host.evidence,services:[]}},saved),/mixed_populations/);
  assert.throws(()=>preparePilot(host,{...query(),groupBy:'tier'}),/invalid_correlation/);
});
test('the stdio projection follows the catalog and partial evidence never means zero',async()=>{
  const client=new Client({name:'revision',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,env:{},
    args:[path('../../../bin/local-pilot.mjs'),'serve',hostFile,queryFile]});
  try {
    await client.connect(transport);
    const call=name=>client.callTool({name,arguments:{}});
    assert.equal((await call('smart_query_saved')).structuredContent.findings.selectedRevisions,3);
    const page=(await call('smart_query_page')).structuredContent.findings;
    assert.deepEqual(Object.keys(page.rows[0]).sort(),['project','ref','trace']);
  } finally { await client.close(); }
  const raw=snapshot();
  raw.evidence.scope.complete.traffic=false;
  const api=open(preparePilot(raw,query()));
  assert.equal((await api.summary()).structuredContent.findings.matchedRevisions,null);
  assert.equal((await api.page()).structuredContent.findings.complete,false);
});

const start=1750000000;
const iso=n=>new Date((start+n)*1000).toISOString();
const sha='a'.repeat(40);
function fixture() {
  const raw={revisionHistory:{
    scope:{start,end:start+1200,environment:'production',complete:{deployments:true,traffic:true}},
    sentry:{region:'de'},mappings:['shop','docs'].map((project,i)=>({
      project,team:'store',teamId:'team_demo',projectId:'prj_'+project,organization:'store',
      sentryProjectId:String(51+i),projectSlug:project,
    })),
  }};
  const calls=[],settings={};
  async function fetchImpl(url,opts) {
    calls.push(url.hostname);
    assert.equal(opts.method,'GET');
    const q=url.searchParams;
    if (url.hostname==='api.vercel.com') {
      assert.equal(url.pathname,'/v7/deployments');
      const projectId=q.get('projectId');
      const rows=projectId==='prj_docs'?[]:[{id:'dpl_private',projectId,ownerId:'team_demo',
        target:'production',createdAt:start*1000,ready:(start+40)*1000,
        gitSource:{sha},readyState:'READY'}];
      return Response.json({deployments:rows,pagination:{count:rows.length,next:null}});
    }
    assert.equal(url.hostname,'de.sentry.io');
    assert.equal(url.pathname,'/api/0/organizations/store/events/');
    assert.equal(q.get('dataset'),'logs');
    assert.equal(q.get('environment'),'production');
    assert.equal(q.get('start'),iso(0));
    assert.equal(q.get('end'),iso(1200));
    assert.equal(q.get('query'),'release_event:"served"');
    assert.ok(q.getAll('field').includes('tag[revision, string]'));
    const project=q.get('project')==='51'?'shop':'docs';
    const row=(id,at,revision,error)=>({
      project:settings.mixed?'other':project,environment:'production',timestamp:iso(at),
      'tag[release_event, string]':'served','tag[revision, string]':revision,
      'tag[request_id, string]':'req_private_'+id,'tag[with_error, string]':error,
    });
    const more=project==='shop'&&!q.get('cursor');
    const data=project==='docs'?[row(1,70,sha,'true')]:more?
      [row(1,60,sha.toUpperCase(),'false')]:
      [row(2,80,settings.revision??sha,'true')];
    return Response.json({data,meta:{dataScanned:'full'}},{headers:{
      link:'<https://ignored.invalid/?cursor=next>; rel="next"; results="'+more+'"'}});
  }
  const deps={env:{SENTRY_AUTH_TOKEN:'fixture-sentry',VERCEL_TOKEN:'fixture-vercel'},
    clock:()=>(start+1800)*1000,fetchImpl};
  return {raw,calls,deps,settings};
}
test('provider pages bind on project and full SHA, preserve aliases, and share one allowance',async()=>{
  const {raw,calls,deps}=fixture();
  const candidate=preparePilot(raw,query(),5,deps);
  assert.equal(candidate.plan.minProviderReads,4);
  assert.equal(calls.length,0);
  const api=open(candidate);
  const reply=await api.summary();
  assert.equal(reply.isError,undefined);
  const f=reply.structuredContent.findings;
  assert.equal(f.selectedRevisions,2);
  assert.equal(f.matchedRevisions,1);
  assert.deepEqual(f.collection.byProvider,{vercel:2,sentry:3});
  assert.equal(f.collection.traffic,3);
  const page=(await api.page()).structuredContent.findings;
  assert.deepEqual(page.rows[0].trace.map(e=>e.at),[start+40,start+60,start+80]);
  assert.doesNotMatch(JSON.stringify([page,f,candidate.save()]),/aaaaaaaa|req_private|dpl_private|fixture-|prj_/i);
  assert.equal(calls.length,5);
});
test('the wrong SHA in the same project and the same SHA in another project cannot finish a path',async()=>{
  const {raw,deps,settings}=fixture();
  settings.revision='b'.repeat(40);
  const api=open(preparePilot(raw,query(),5,deps));
  const f=(await api.summary()).structuredContent.findings;
  assert.equal(f.selectedRevisions,3);
  assert.equal(f.matchedRevisions,0);
  assert.equal((await api.page()).structuredContent.findings.total,0);
});
test('short SHAs, mismatched scope, duplicate mappings and budget exhaustion fail closed',async()=>{
  for (const kind of ['mixed','revision','cap']) {
    const {raw,calls,deps,settings}=fixture();
    settings[kind]=kind==='revision'?'abc1234':true;
    const cap=kind==='cap'?4:5;
    const api=open(preparePilot(raw,query(),cap,deps));
    assert.equal((await api.summary()).isError,true);
    assert.equal((await api.page()).isError,true);
    assert.ok(calls.length<=cap);
  }
  for (const key of ['project','sentryProjectId','projectId','projectSlug']) {
    const {raw,deps,calls}=fixture();
    const mappings=raw.revisionHistory.mappings;
    mappings[1][key]=mappings[0][key];
    assert.throws(()=>preparePilot(raw,query(),6,deps));
    assert.equal(calls.length,0);
  }
});
