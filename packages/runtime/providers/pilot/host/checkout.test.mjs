import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { preparePilot } from './registry.mjs';
import { parseDeclaration } from './declaration.mjs';

const intent = parseDeclaration(readFileSync(new URL('../planner/examples/linked.yaml',import.meta.url),'utf8'));
const base = 1750000000;
const clock = () => (base+600)*1000;
const env = {STRIPE_SECRET_KEY:'fixture-stripe',SENTRY_AUTH_TOKEN:'fixture-sentry'};
const signal = new AbortController().signal;
const iso = seconds => new Date((base+seconds)*1000).toISOString();
function host() {
  return {checkout:{
    stripe:{live:false,connectedAccount:'acct_demo',dedicatedCheckout:true},
    sentry:{organization:'store',projectSlug:'shop',projectId:'42',region:'de'},
    scope:{service:'checkout',environment:'test',currency:'BRL',baseline:'blue',candidate:'green',
      start:base,end:base+200,cutoff:base+300,complete:{orders:true,requests:true,attempts:true}},
  }};
}
function log(i,served) {
  const attributes = {checkout_event:served?'served':'order',checkout_service:'checkout',order_id:'private-'+i,
    ...(served?{request_id:'req-'+i,route:'card',revision:i===1?'blue':'green'}:
      {amount_minor:'10000',currency:'BRL'})};
  return {project:'shop',environment:'test',timestamp:iso(served?12:10),
    ...Object.fromEntries(Object.entries(attributes).map(([k,v])=>['tag['+k+', string]',v]))};
}
function event(i,state,at) {
  return {id:'evt_'+i+'_'+at,object:'event',created:base+at,livemode:false,
    type:'payment_intent.'+state,data:{object:{
      object:'payment_intent',id:'pi_'+i,metadata:{order_id:'private-'+i},amount:10000,
      currency:'brl',amount_received:state==='succeeded'?10000:0,livemode:false,
      status:state==='payment_failed'?'requires_payment_method':state,
    }}};
}
function fixture() {
  const data={orders:[1,2,3].map(i=>log(i,false)),requests:[1,2,3].map(i=>log(i,true)),
    events:[event(1,'succeeded',300),event(1,'payment_failed',22),
      event(2,'payment_failed',21),event(3,'payment_failed',20)]};
  const calls=[];
  async function fetchImpl(url,options) {
    assert.equal(options.method,'GET');
    assert.equal(options.redirect,'error');
    assert.ok(!url.href.includes('private-'));
    const q=url.searchParams;
    calls.push(url.hostname);
    if (url.hostname==='api.stripe.com') {
      assert.equal(url.pathname,'/v1/events');
      assert.equal(options.headers['stripe-account'],'acct_demo');
      assert.equal(q.get('created[gte]'),String(base));
      assert.equal(q.get('created[lte]'),String(base+300));
      assert.ok(q.getAll('types[]').includes('payment_intent.succeeded'));
      const next=q.get('starting_after');
      if (next) assert.equal(next,data.events[0].id);
      return Response.json({object:'list',url:'/v1/events',has_more:!next,
        data:next?data.events.slice(1):data.events.slice(0,1)});
    }
    assert.equal(url.hostname,'de.sentry.io');
    assert.equal(url.pathname,'/api/0/organizations/store/events/');
    assert.equal(q.get('project'),'42');
    assert.equal(q.get('environment'),'test');
    assert.equal(q.get('dataset'),'logs');
    assert.ok(q.getAll('field').includes('tag[order_id, string]'));
    const served=q.get('query')==='checkout_event:"served" checkout_service:"checkout"';
    if (!served) assert.equal(q.get('query'),'checkout_event:"order" checkout_service:"checkout"');
    assert.equal(q.get('start'),iso(0));
    assert.equal(q.get('end'),iso(served?301:200));
    const cursor=q.get('cursor');
    if (cursor) assert.equal(cursor,'abc');
    const more=served && !cursor;
    return Response.json({meta:{dataScanned:'full'},data:!served?data.orders:
      more?data.requests.slice(0,1):data.requests.slice(1)},
      {headers:{link:'<https://ignored.invalid/?cursor=abc>; rel="next"; results="'+more+'"'}});
  }
  return {data,calls,deps:{clock,env,fetchImpl}};
}
function tools(candidate) {
  const {tools,close}=candidate.open();
  return {close,summary:(s=signal)=>tools.get('smart_query_saved').invoke({},s),
    page:(args={})=>tools.get('smart_query_page').invoke(args,signal)};
}

test('saved query collects two APIs once, follows both page contracts and returns projected aliases',async()=>{
  const {calls,deps}=fixture();
  const raw=host();
  const saved=preparePilot(raw,{...intent,output:{...intent.output,limit:1}},5,deps).save();
  assert.doesNotMatch(JSON.stringify(saved),/acct_demo|fixture-|private-/);
  const candidate=preparePilot(raw,saved,5,deps);
  const api=tools(candidate);
  assert.equal((await api.page()).isError,true);
  assert.equal(calls.length,0);
  const reply=await api.summary();
  assert.equal(reply.isError,undefined);
  const f=reply.structuredContent.findings;
  assert.equal(f.action,'review_candidate');
  assert.equal(f.metrics.recovered,1);
  assert.equal(f.metrics.atRiskMinor,20000);
  assert.equal(f.metrics.excessOrders,2);
  assert.equal(f.collection.providerReads,5);
  assert.deepEqual(f.collection.byProvider,{stripe:2,sentry:3});
  assert.equal(f.collection.requests,3);
  assert.match(f.collection.evidenceSha256,/^[a-f0-9]{64}$/);
  assert.deepEqual((await api.summary()).structuredContent,reply.structuredContent);
  const first=(await api.page()).structuredContent.findings;
  assert.equal(first.returned,1);
  const last=(await api.page({cursor:first.next})).structuredContent.findings;
  assert.equal(last.next,null);
  assert.notEqual(first.rows[0].ref,last.rows[0].ref);
  assert.doesNotMatch(JSON.stringify([f,first,last]),/private-|fixture-|acct_demo|evt_|pi_/);
  assert.equal(calls.length,5);
  api.close();
  assert.equal((await api.page()).isError,true);
});

test('incomplete or absent links cannot support attribution even with coincident timestamps',async()=>{
  for (const kind of ['missing','partial','mismatch']) {
    const {data,deps}=fixture();
    const raw=host();
    if (kind==='missing') data.requests.pop();
    if (kind==='partial') raw.checkout.scope.complete.requests=false;
    if (kind==='mismatch') data.requests[2]['tag[order_id, string]']='different';
    const reply=await tools(preparePilot(raw,intent,5,deps)).summary();
    const f=reply.structuredContent.findings;
    assert.equal(f.action,'withhold_revision');
    assert.equal(f.metrics.excessOrders,null);
    assert.equal(f.metrics.atRiskMinor,20000);
    assert.equal(f.metrics.coverage.linkComplete,false);
  }
});
test('pending retries, orphan payments and incomplete payment coverage suppress unsupported totals',async()=>{
  for (const kind of ['pending','orphan','partial']) {
    const {data,deps}=fixture();
    const raw=host();
    if (kind==='pending') data.events.unshift(event(2,'processing',25));
    if (kind==='orphan') data.events.push(event(7,'payment_failed',18));
    if (kind==='partial') raw.checkout.scope.complete.attempts=false;
    const f=(await tools(preparePilot(raw,intent,5,deps)).summary()).structuredContent.findings;
    if (kind==='pending') {
      assert.equal(f.metrics.unresolved,1);
      assert.equal(f.metrics.atRiskMinor,10000);
    } else {
      assert.equal(f.action,'withhold_total');
      assert.equal(f.metrics.atRiskMinor,null);
    }
  }
});
test('budget, declaration, retention, host and credential checks happen before provider I/O',async()=>{
  const {calls,deps}=fixture();
  assert.equal(preparePilot(host(),intent,2,deps).plan.ready,false);
  assert.equal(preparePilot(host(),intent,192,deps).plan.maxProviderReads,32);
  assert.throws(()=>preparePilot(host(),intent,5,{...deps,clock:()=>clock()+31*86400000}));
  assert.throws(()=>preparePilot(host(),intent,5,{...deps,clock:()=>base*1000}));
  assert.throws(()=>preparePilot({...host(),evidence:{}},intent,5,deps));
  assert.throws(()=>preparePilot(host(),{...intent,checkout:{}},5,deps));
  const result=await tools(preparePilot(host(),intent,5,{...deps,env:{STRIPE_SECRET_KEY:'only'}})).summary();
  assert.equal(result.isError,true);
  assert.equal(calls.length,0);
});
test('malformed, mixed-scope or truncated provider evidence never produces a report or a silent retry',async()=>{
  for (const mutate of [
    d=>delete d.events[1].data.object.metadata.order_id,
    d=>d.events[0].livemode=true,
    d=>d.events[0].account="acct_other",
    d=>d.events[0].created++,
    d=>d.events[0].data.object.metadata.order_id='other',
    d=>d.events[1].data.object.currency='usd',
    d=>d.events.push(d.events[0]),
    d=>d.requests[1].project='other',
    d=>d.orders[0]['tag[checkout_service, string]']='different',
    d=>d.requests[0].environment='prod',
    null,
  ]) {
    const {calls,deps,data}=fixture();
    mutate?.(data);
    const api=tools(preparePilot(host(),intent,mutate?5:4,deps));
    const result=await api.summary();
    assert.equal(result.isError,true);
    assert.doesNotMatch(JSON.stringify(result),/fixture-|private-|acct_demo/);
    const n=calls.length;
    assert.ok(n>0 && n<=(mutate?5:4));
    assert.equal((await api.summary()).isError,true);
    assert.equal((await api.page()).isError,true);
    assert.equal(calls.length,n);
  }
});
test('both providers start together and cancellation drains outstanding requests',async()=>{
  const controller=new AbortController();
  const calls=[],stopped=[];
  const api=tools(preparePilot(host(),intent,5,{clock,env,async fetchImpl(url,{signal}) {
    calls.push(url.hostname);
    return new Promise((resolve,reject)=>{
      signal.addEventListener('abort',()=>{stopped.push(url.hostname);reject(Error('abort'));},{once:true});
      if (calls.length===2) controller.abort();
    });
  }}));
  const result=await api.summary(controller.signal);
  assert.equal(result.isError,true);
  assert.deepEqual(calls.sort(),['api.stripe.com','de.sentry.io']);
  assert.deepEqual(stopped.sort(),calls);
});

test('MCP validates the live receipt and keeps provider options out of client inputs',async()=>{
  const {Client}=await import('@modelcontextprotocol/sdk/client/index.js');
  const {InMemoryTransport}=await import('@modelcontextprotocol/sdk/inMemory.js');
  const {createLocalServer}=await import('../../../src/server.ts');
  const {deps,calls}=fixture();
  const session=preparePilot(host(),intent,5,deps).open();
  const server=createLocalServer(session.tools);
  const client=new Client({name:'checkout',version:'1'});
  const [left,right]=InMemoryTransport.createLinkedPair();
  try {
    await server.connect(left);
    await client.connect(right);
    const {tools}=await client.listTools();
    assert.equal(tools.length,2);
    assert.equal((await client.callTool({name:'smart_query_saved',arguments:{stripe:{live:true}}})).isError,true);
    assert.equal(calls.length,0);
    const result=await client.callTool({name:'smart_query_saved',arguments:{}});
    assert.deepEqual(JSON.parse(result.content[0].text),result.structuredContent);
    assert.equal(result.structuredContent.findings.collection.providerReads,5);
    const page=await client.callTool({name:'smart_query_page',arguments:{}});
    assert.equal(page.structuredContent.findings.total,2);
    assert.equal(calls.length,5);
  } finally {
    session.close();
    await client.close();
    await server.close();
  }
});

test('the same provider binding runs either declared sequence without changing the adapters',async()=>{
  for (const [name,matchedOrders,orderValueMinor] of [['failed-after-release',2,20000],['recovered-after-retry',1,10000]]) {
    const query=parseDeclaration(readFileSync(new URL('../planner/examples/'+name+'.yaml',import.meta.url),'utf8'));
    if (name==='recovered-after-retry') query.sequence[2].withinSeconds=278;
    const {deps,calls}=fixture();
    const api=tools(preparePilot(host(),query,5,deps));
    const f=(await api.summary()).structuredContent.findings;
    assert.equal(f.matchedOrders,matchedOrders);
    assert.equal(f.orderValueMinor,orderValueMinor);
    assert.equal(f.collection.providerReads,5);
    const page=(await api.page()).structuredContent.findings;
    assert.equal(page.total,matchedOrders);
    assert.equal(page.rows[0].trace.length,query.sequence.length);
    assert.doesNotMatch(JSON.stringify(page),/private-|evt_|pi_/);
    assert.equal(calls.length,5);
    api.close();
  }
});
