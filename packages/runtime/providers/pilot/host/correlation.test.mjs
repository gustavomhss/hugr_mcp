import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { findCapabilities, preparePilot } from './registry.mjs';
import { parseDeclaration } from './declaration.mjs';
import { matchSequence } from '../correlation.mjs';
import { bindPilot } from './index.mjs';

const path = name=>fileURLToPath(new URL(name,import.meta.url));
const shop = path('../../../examples/pilot/shop.json');
const read = name=>JSON.parse(readFileSync(name,'utf8'));
const example = name=>path('../planner/examples/'+name+'.yaml');
const failed = parseDeclaration(readFileSync(example('failed-after-release'),'utf8'));
const recovered = parseDeclaration(readFileSync(example('recovered-after-retry'),'utf8'));
const report = (intent,raw=read(shop))=>{
  const host = bindPilot(raw);
  return host.open(host.save(intent));
};

test('discover, save, and reuse a typed correlation without leaking identity fields',()=>{
  const raw=read(shop);
  const found=findCapabilities(raw,'Quais pedidos ficaram sem pagamento na nova versão?');
  assert.ok(found.correlation.fields.includes('trace'));
  assert.ok(!found.correlation.fields.includes('order'));
  const candidate=preparePilot(raw,failed);
  assert.deepEqual(candidate.plan.match.sequence,failed.sequence);
  assert.equal(candidate.plan.providerReads,0);
  const saved=candidate.save();
  assert.equal(preparePilot(raw,saved).plan.digest,candidate.plan.digest);
  assert.equal(preparePilot({...raw,selected:raw.selected.slice(1)},saved).plan.status,'missing');
  saved.intent.sequence[1].withinSeconds++;
  assert.throws(()=>preparePilot(raw,saved),/saved_digest_mismatch/);
});
test('unknown joins, unbounded sequences and hidden fields are rejected before collection',()=>{
  const raw=read(shop);
  const [first,next]=failed.sequence;
  for (const patch of [
    {by:'timestamp'}, {groupBy:'order'}, {outcome:'unpaid'}, {checks:[]},
    {sequence:[first]}, {sequence:[first,next,next,next,next]},
    {sequence:[{...first,withinSeconds:10},next]}, {sequence:[first,{...next,sql:'count(*)'}]},
    {sequence:[first,{...next,withinSeconds:0}]}, {sequence:[first,{...next,withinSeconds:1.1}]},
    {sequence:[first,{...next,withinSeconds:2592001}]}, {sequence:[first,{...first,withinSeconds:1}]},
    {sequence:[first,{from:'attempts',state:'failed'}]}, {sequence:[first,{...next,state:'arbitrary'}]},
    {sequence:[{...first,revision:'green'},next]},
  ]) assert.throws(()=>preparePilot(raw,{...failed,...patch}),TypeError);
  const hidden={...failed,output:{...failed.output,fields:['order']}};
  assert.equal(preparePilot(raw,hidden).plan.status,'unsupported');
  const legacy=JSON.parse(readFileSync(example('linked').replace('.yaml','.json'),'utf8'));
  assert.equal(preparePilot(raw,{...legacy,output:failed.output}).plan.status,'unsupported');
});
test('one snapshot, two independent questions and a verifiable path for each order',()=>{
  const a=report(failed), b=report(recovered);
  assert.equal(a.summary.matchedOrders,3);
  assert.equal(a.summary.orderValueMinor,30000);
  assert.deepEqual(a.page().rows.map(r=>r.ref),['o5','o6','o7']);
  assert.deepEqual(b.summary.groups,[{key:'blue',orders:1,orderValueMinor:10000}]);
  assert.deepEqual(b.page().rows,[{ref:'o4',revision:'blue',trace:[
    {ref:'r4',at:105},{ref:'a4',at:110},{ref:'retry_4',at:218}]}]);
  a.close(); b.close();
});
test('later valid paths survive a dead end and many matching attempts count only once',()=>{
  const raw=read(shop);
  const ev=raw.evidence;
  const anchor=ev.requests[3], failure=ev.attempts[3];
  ev.requests.push({...anchor,ref:'later_request',at:190});
  ev.attempts.push({...failure,ref:'later_fail',at:199},{...failure,ref:'later_fail2',at:200});
  ev.attempts.reverse();
  const query=structuredClone(recovered);
  query.sequence[2].withinSeconds=19;
  const result=report(query,raw);
  assert.equal(result.summary.matchedOrders,1);
  assert.equal(result.summary.orderValueMinor,10000);
  assert.deepEqual(result.page().rows[0].trace.map(e=>e.ref),['later_request','later_fail','retry_4']);
  query.sequence[2].withinSeconds=17;
  assert.equal(report(query,raw).summary.matchedOrders,0);
});
test('no cross-order path, same-second ordering or use of events after cutoff',()=>{
  const raw=read(shop);
  raw.evidence.requests[4].at=110;
  raw.evidence.requests[5].at=101;
  const query=structuredClone(failed);
  query.sequence[1].withinSeconds=5;
  assert.deepEqual(report(query,raw).page().rows.map(r=>r.ref),['o7']);
  raw.evidence.attempts.at(-1).at=241;
  assert.equal(report(recovered,raw).summary.matchedOrders,0);
});
test('gaps withhold totals and rows, integer overflow preserves cardinality',()=>{
  for (const name of ['requests','orders','attempts']) {
    const raw=read(shop);
    raw.evidence.scope.complete[name]=false;
    const r=report(failed,raw);
    assert.equal(r.summary.status,'inconclusive');
    assert.equal(r.summary.matchedOrders,null);
    assert.equal(r.summary.orderValueMinor,null);
    assert.deepEqual(r.page(),{rows:[],returned:0,next:null,total:null,complete:false});
  }
  const raw=read(shop);
  raw.evidence.orders[4].amountMinor=Number.MAX_SAFE_INTEGER;
  const r=report(failed,raw);
  assert.equal(r.summary.matchedOrders,3);
  assert.equal(r.summary.orderValueMinor,null);
  assert.ok(r.summary.gaps.includes('minor_sum_overflow'));
});
test('trace projections and cursor positions stay bound to one immutable report',()=>{
  const query={...failed,output:{view:'rows',fields:['trace'],limit:1}};
  const first=report(query),second=report(query);
  const page=first.page();
  page.rows[0].trace[0].ref='altered';
  assert.deepEqual(first.page().rows,[{trace:[{ref:'r5',at:105},{ref:'a5',at:110}]}]);
  assert.throws(()=>second.page(page.next),/invalid_cursor/);
  assert.equal(first.page(page.next).rows[0].trace[0].ref,'r6');
  first.close();
  assert.throws(()=>first.page(),/closed_or_expired/);
});
test('window matcher agrees with exhaustive enumeration over 500 small event histories',()=>{
  let seed=312;
  const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
  const scope={baseline:'old',candidate:'any'};
  for (let trial=0;trial<500;trial++) {
    const make=(n,fn)=>Array.from({length:n},(_,i)=>({at:random(12),ref:String(i),...fn()})).sort((a,b)=>a.at-b.at);
    const streams={requests:make(6,()=>({revision:random(3)?'old':'any'})),
      attempts:make(7,()=>({state:random(3)?'failed':'captured'}))};
    const steps=[{from:'requests',revision:'candidate'},{from:'attempts',state:'failed',withinSeconds:1+random(6)},
      {from:'attempts',state:'captured',withinSeconds:1+random(5)}];
    const found=streams.requests.some(r=>r.revision===scope.candidate && streams.attempts.some(a=>
      a.state==='failed' && a.at>r.at && a.at-r.at<=steps[1].withinSeconds && streams.attempts.some(b=>
        b.state==='captured' && b.at>a.at && b.at-a.at<=steps[2].withinSeconds)));
    assert.equal(Boolean(matchSequence(streams,steps,scope)),found,'trial '+trial);
  }
});
test('stdio MCP validates the declared output and exact evidence projection',async()=>{
  const client=new Client({name:'correlation',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,env:{},
    args:[path('../../../bin/local-pilot.mjs'),'serve',shop,example('recovered-after-retry')]});
  try {
    await client.connect(transport);
    const call=name=>client.callTool({name,arguments:{}});
    const result=await call('smart_query_saved');
    assert.equal(result.structuredContent.findings.matchedOrders,1);
    const page=(await call('smart_query_page')).structuredContent.findings;
    assert.deepEqual(Object.keys(page.rows[0]).sort(),['ref','revision','trace']);
    assert.equal(page.rows[0].trace.length,3);
  } finally { await client.close(); }
});

test('10,000 orders keep exact totals and stable pages beyond the group display limit',()=>{
  const raw=read(shop);
  const {orders,attempts,requests}=raw.evidence;
  orders.length=attempts.length=requests.length=0;
  for (let i=0;i<10000;i++) {
    const order='id'+i;
    orders.push({ref:'o'+i,order,at:101,amountMinor:100,currency:'BRL'});
    requests.push({ref:'r'+i,order,at:102,revision:'green',route:'route'+(i%17)});
    for (let j=0;j<3;j++) attempts.push({ref:'a'+i+'-'+j,order,at:103+j,
      amountMinor:100,currency:'BRL',state:'failed',issuer:null});
  }
  const result=report(failed,raw);
  assert.equal(result.summary.matchedOrders,10000);
  assert.equal(result.summary.orderValueMinor,1000000);
  assert.equal(result.summary.groups.length,12);
  assert.equal(result.summary.omittedGroups,5);
  const ids=new Set();
  let cursor;
  do {
    const page=result.page(cursor);
    assert.ok(page.returned<=failed.output.limit);
    for (const row of page.rows) ids.add(row.ref);
    cursor=page.next;
  } while (cursor);
  assert.equal(ids.size,10000);
  result.close();
});
