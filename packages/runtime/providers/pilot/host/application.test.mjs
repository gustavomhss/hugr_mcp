import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { parseDeclaration } from './declaration.mjs';
import { findCapabilities, preparePilot } from './registry.mjs';

const path=name=>fileURLToPath(new URL(name,import.meta.url));
const file=path('../../../examples/pilot/applications.json');
const snapshot=()=>JSON.parse(readFileSync(file));
const example=key=>path('../planner/examples/application-'+key+'.yaml');
const query=(key='payments')=>parseDeclaration(readFileSync(example(key),'utf8'));
const signal=new AbortController().signal;
function api(candidate) {
  const {tools,close}=candidate.open();
  return {summary:(s=signal)=>tools.get('smart_query_saved').invoke({},s),
    page:(args={})=>tools.get('smart_query_page').invoke(args,signal),close};
}
const findings=async request=>(await request).structuredContent.findings;
test('discover and save exactly the chosen capabilities and preserve the 60-second boundary',async()=>{
  const raw=snapshot();
  const found=findCapabilities(raw,'Deploy na nova versão, incidente e falha de pagamento');
  assert.equal(found.correlation.by,'application');
  assert.equal(found.correlation.sequence.minimumSources,3);
  assert.ok(!found.missing.includes('requires_host_evidence:checkout_linkage'));
  assert.match(found.correlation.limits,/only by application and time/);
  const three=preparePilot(raw,query('incidents')).save();
  assert.equal(three.capabilities.length,3);
  assert.doesNotMatch(JSON.stringify(three),/stripe/);
  const fewer=api(preparePilot(raw,three));
  assert.equal((await findings(fewer.summary())).matchedApplications,2);
  const four=query();
  const result=api(preparePilot(raw,four));
  assert.deepEqual((await findings(result.summary())).groups,[{key:'critical',applications:1}]);
  const rows=(await findings(result.page())).rows;
  assert.deepEqual(rows.map(row=>row.ref),['shop']);
  assert.deepEqual(rows[0].trace.map(t=>t.from),four.sequence.map(s=>s.from));
  assert.deepEqual(rows[0].trace.map(t=>t.ref),['d1','q1','q2','p1','i1']);
  four.sequence[3].withinSeconds=61;
  assert.equal((await findings(api(preparePilot(raw,four)).summary())).matchedApplications,2);
  three.intent.sequence[1].withinSeconds++;
  assert.throws(()=>preparePilot(raw,three),/digest_mismatch/);
});

test('incomplete selected source withholds results, omitted source cannot influence a smaller query',async()=>{
  const raw=snapshot();
  raw.evidence.scope.complete.payments=false;
  const four=api(preparePilot(raw,query()));
  const f=await findings(four.summary());
  assert.equal(f.matchedApplications,null);
  assert.deepEqual(f.gaps,['incomplete_payments']);
  assert.equal((await findings(four.page())).total,null);
  const three=await findings(api(preparePilot(raw,query('incidents'))).summary());
  assert.equal(three.matchedApplications,2);
  assert.ok(!Object.hasOwn(three.scope.complete,'payments'));
  raw.selected.pop();
  const reduced=findCapabilities(raw,'Vercel Sentry PagerDuty Stripe');
  assert.deepEqual(reduced.correlation.sequence.availableSources,['deployments','traffic','incidents']);
  assert.equal(reduced.correlation.requiresHost.length,3);
  assert.notEqual(preparePilot(raw,query()).plan.status,'ready');
  assert.equal(preparePilot(raw,query('incidents')).plan.ready,true);
});

test('a shared incident cannot bridge different revisions or applications',async()=>{
  const raw=snapshot(), q=query('incidents');
  const e=raw.evidence;
  q.sequence=[q.sequence[0],{from:'incidents',event:'opened',withinSeconds:200},
    {from:'traffic',result:'error',withinSeconds:300}];
  e.traffic=[{ref:'x',application:'shop',at:1400,result:'error',revision:'rev-b'}];
  assert.equal((await findings(api(preparePilot(raw,q)).summary())).matchedApplications,0);
  e.deployments.push({ref:'late',application:'shop',revision:'rev-b',at:1200,outcome:'succeeded'});
  const r=api(preparePilot(raw,q));
  assert.deepEqual((await findings(r.page())).rows[0].trace.map(t=>t.ref),['late','i1','x']);
  delete e.traffic[0].revision;
  assert.throws(()=>preparePilot(raw,q));
});
test('two streams, extra capabilities and overlong sequences cannot execute',()=>{
  const raw=snapshot(), q=query('incidents');
  assert.throws(()=>preparePilot(raw,{...q,sequence:q.sequence.slice(0,2)}),/invalid_correlation/);
  const lengthy=[...q.sequence,...q.sequence.slice(1),...q.sequence.slice(1)];
  assert.throws(()=>preparePilot(raw,{...q,sequence:lengthy}),/invalid_correlation/);
  assert.notEqual(preparePilot(raw,{...q,use:query().use}).plan.status,'ready');
  assert.notEqual(preparePilot(raw,{...query(),use:q.use}).plan.status,'ready');
});
test('typed MCP summary and projected five-event traces pass the stdio client',async()=>{
  const client=new Client({name:'apps',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,env:{},
    args:[path('../../../bin/local-pilot.mjs'),'serve',file,example('payments')]});
  try {
    await client.connect(transport);
    const call=name=>client.callTool({name,arguments:{}});
    assert.equal((await findings(call('smart_query_saved'))).matchedApplications,1);
    assert.equal((await findings(call('smart_query_page'))).rows[0].trace.length,5);
  } finally { await client.close(); }
});

const base=1750000000, iso=n=>new Date((base+n)*1000).toISOString();
const env={VERCEL_TOKEN:'fixture-v',SENTRY_AUTH_TOKEN:'fixture-s',PAGERDUTY_API_TOKEN:'fixture-p',STRIPE_SECRET_KEY:'fixture-b'};
const sha='a'.repeat(40);
function fixture() {
  const raw={applicationHistory:{
    scope:{start:base,end:base+1000,environment:'production',complete:{
      deployments:true,traffic:true,incidents:true,payments:true}},
    pagerduty:{region:'eu'},sentry:{region:'de'},
    mappings:[{ref:'shop',team:'store',tier:'critical',teamId:'team_demo',projectId:'prj_demo',
      serviceId:'PSHOP',organization:'store',projectSlug:'shop',sentryProjectId:'51',
      stripe:{connectedAccount:'acct_demo',dedicatedCheckout:true,live:true,currency:'BRL'}}],
  }};
  const calls=[];
  const settings={};
  async function fetchImpl(url,options) {
    const q=url.searchParams;
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    calls.push(url.hostname);
    if (url.hostname==='api.vercel.com') {
      assert.equal(q.get('projectId'),'prj_demo');
      return Response.json({deployments:[{id:'dpl_private',ownerId:'team_demo',projectId:'prj_demo',
        target:'production',readyState:'READY',createdAt:base*1000,ready:(base+10)*1000,gitSource:{sha}}],
        pagination:{count:1,next:null}});
    }
    if (url.hostname==='de.sentry.io') {
      assert.equal(q.get('project'),'51');
      return Response.json({meta:{dataScanned:'full'},data:[20,30].map(t=>({
        project:'shop',environment:'production',timestamp:iso(t),'tag[release_event, string]':'served',
        'tag[request_id, string]':'request_private_'+t,'tag[revision, string]':settings.revision??sha,
        'tag[with_error, string]':String(t===30),
      }))},{headers:{link:'<https://ignored.invalid/>; rel="next"; results="false"'}});
    }
    if (url.hostname==='api.eu.pagerduty.com') {
      assert.equal(q.get('service_ids[]'),'PSHOP');
      return Response.json({offset:0,limit:25,more:false,incidents:[{
        id:'PINTERNAL',service:{id:'PSHOP'},created_at:iso(100),
      }]});
    }
    assert.equal(url.hostname,'api.stripe.com');
    assert.equal(q.get('created[lte]'),String(base+999));
    assert.equal(options.headers['stripe-account'],'acct_demo');
    const next=q.get('starting_after');
    if (next) assert.equal(next,'evt_50');
    const t=next?40:50;
    return Response.json({object:'list',url:'/v1/events',has_more:!next,data:[{
      id:'evt_'+t,object:'event',type:'payment_intent.payment_failed',created:base+t,
      livemode:true,account:settings.account??'acct_demo',data:{object:{
        object:'payment_intent',id:'pi_'+t,amount:10000,amount_received:0,status:'requires_payment_method',
        metadata:next?{}:{order_id:'private-order'},livemode:true,currency:'brl',
      }},
    }]});
  }
  return {raw,deps:{env:{...env},clock:()=>(base+2000)*1000,fetchImpl},settings,calls};
}
test('four providers share one cap and one reusable evidence snapshot across all pages',async()=>{
  const {raw,deps,calls}=fixture();
  const candidate=preparePilot(raw,query(),5,deps);
  assert.equal(candidate.plan.minProviderReads,4);
  assert.equal(candidate.plan.providerSources.length,4);
  const run=api(candidate);
  assert.equal(calls.length,0);
  const f=await findings(run.summary());
  assert.equal(f.matchedApplications,1);
  assert.deepEqual(f.collection.byProvider,{vercel:1,sentry:1,pagerduty:1,stripe:2});
  const rows=(await findings(run.page())).rows;
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].trace.map(e=>e.at-base),[10,20,30,40,100]);
  assert.equal(rows[0].trace[0].revision,rows[0].trace[2].revision);
  assert.ok(!Object.hasOwn(rows[0].trace[3],'revision'));
  assert.doesNotMatch(JSON.stringify([rows,f]),/fixture-|acct_demo|prj_demo|PSHOP|private|aaaaaaaaaa/);
  assert.deepEqual(await findings(run.summary()),f);
  assert.equal(calls.length,5);
});
test('any three of four providers work without credentials or reads for the omitted provider',async()=>{
  const omitted=[
    ['deployments','deployment_outcome','VERCEL_TOKEN','api.vercel.com'],
    ['traffic','release_exposure','SENTRY_AUTH_TOKEN','de.sentry.io'],
    ['payments','payment_outcome','STRIPE_SECRET_KEY','api.stripe.com'],
    ['incidents','service_impact','PAGERDUTY_API_TOKEN','api.eu.pagerduty.com'],
  ];
  for (const [stream,card,secret,hostname] of omitted) {
    const {raw,deps,calls}=fixture(),q=query();
    delete deps.env[secret];
    q.use=q.use.filter(name=>name!==card);
    q.sequence=q.sequence.filter(s=>s.from!==stream);
    delete q.sequence[0].withinSeconds;
    const plan=preparePilot(raw,q,4,deps);
    assert.equal(plan.plan.minProviderReads,3);
    const result=await findings(api(plan).summary());
    assert.equal(result.matchedApplications,1,stream);
    assert.equal(Object.keys(result.collection.byProvider).length,3);
    assert.ok(!calls.includes(hostname));
    assert.ok(!Object.hasOwn(result.scope.complete,stream));
  }
});
test('three-source host needs no Stripe mapping and cannot reopen a four-source query',async()=>{
  const {raw,deps,calls}=fixture();
  const saved=preparePilot(raw,query(),5,deps).save();
  delete raw.applicationHistory.scope.complete.payments;
  delete raw.applicationHistory.mappings[0].stripe;
  assert.equal(preparePilot(raw,saved,5,deps).plan.status,'missing');
  assert.equal(calls.length,0);
  const result=await findings(api(preparePilot(raw,query('incidents'),3,deps)).summary());
  assert.equal(result.matchedApplications,1);
  assert.equal(calls.length,3);
});
test('no silent fallback on a missing secret, wrong account, short budget, or mismatched revision',async()=>{
  for (const kind of ['secret','account','budget','revision']) {
    const {raw,deps,calls,settings}=fixture();
    if (kind==='secret') delete deps.env.STRIPE_SECRET_KEY;
    if (kind==='account') settings.account='acct_other';
    if (kind==='revision') settings.revision='b'.repeat(40);
    const run=api(preparePilot(raw,query(),kind==='budget'?4:5,deps));
    const reply=await run.summary();
    if (kind==='revision') assert.equal(reply.structuredContent.findings.matchedApplications,0);
    else {
      assert.equal(reply.isError,true);
      assert.equal((await run.page()).isError,true);
      const used=calls.length;
      assert.equal((await run.summary()).isError,true);
      assert.equal(calls.length,used);
    }
    if (kind==='secret') assert.equal(calls.length,0);
    if (kind==='budget') assert.equal(calls.length,4);
  }
});
test('all four providers start concurrently and cancellation stops all pending reads',async()=>{
  const {raw,deps,calls}=fixture(),stopped=[];
  const controller=new AbortController();
  deps.fetchImpl=(url,{signal})=>new Promise((resolve,reject)=>{
    calls.push(url.hostname);
    signal.addEventListener('abort',()=>{stopped.push(url.hostname);reject(Error('abort'));},{once:true});
    if (calls.length===4) controller.abort();
  });
  const run=api(preparePilot(raw,query(),5,deps));
  const timeout=setTimeout(()=>controller.abort(),2000);
  try {
    assert.equal((await run.summary(controller.signal)).isError,true);
    assert.deepEqual(calls.sort(),['api.eu.pagerduty.com','api.stripe.com','api.vercel.com','de.sentry.io']);
    assert.deepEqual(stopped.sort(),calls);
    assert.equal((await run.page()).isError,true);
  } finally { clearTimeout(timeout); run.close(); }
});

test('a six-step query can request repeated failures without counting an application twice',async()=>{
  const q=query();
  q.sequence.splice(4,0,{from:'payments',state:'failed',withinSeconds:10});
  const run=api(preparePilot(snapshot(),q));
  assert.equal((await findings(run.summary())).matchedApplications,1);
  assert.deepEqual((await findings(run.page())).rows[0].trace.map(t=>t.ref),['d1','q1','q2','p1','p2','i1']);
});

test('excessive per-revision work stops the report instead of returning a partial match',()=>{
  const raw=snapshot(),e=raw.evidence,q=query('incidents');
  for (let i=0;i<201;i++) {
    const key={application:'billing',revision:'r'+i};
    e.deployments.push({...key,ref:'deploy'+i,at:1100,outcome:'succeeded'});
    e.traffic.push({...key,ref:'request'+i,at:1120,result:'error'});
  }
  e.incidents=Array.from({length:10000},(_,i)=>({
    ref:'incident'+i,application:'billing',at:1050,event:'opened',
  }));
  assert.throws(()=>preparePilot(raw,q).open(),/correlation_work_limit/);
});
