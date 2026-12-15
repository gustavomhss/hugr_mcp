import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { readDeclaration, parseDeclaration, readHost } from './declaration.mjs';
import { preparePilot, findCapabilities } from './registry.mjs';
import { executeOnDemand } from '../../composition/index.mjs';
import { examples as stripe } from '../../stripe.examples.mjs';
import { examples as sentry } from '../../sentry.examples.mjs';

const path = relative => fileURLToPath(new URL(relative,import.meta.url));
const example = name => path('../planner/examples/'+name+'.yaml');
const shop = path('../../../examples/pilot/shop.json');
const build = path('../../../examples/pilot/build.yaml');
const builds = path('../../../examples/build-growth.json');
const signal = new AbortController().signal;
const read = file => JSON.parse(readFileSync(file,'utf8'));

test('the three YAML declarations reproduce the existing JSON plans', async () => {
  for (const name of ['linked','checks','native-composition']) {
    assert.deepEqual(await readDeclaration(example(name)),read(example(name).replace('.yaml','.json')));
  }
});
test('accept data only, one bounded document with unique plain keys', () => {
  for (const text of ['x: 1\nx: 2','x: 1\n---\ny: 2','x: &a 1\ny: *a','x: !!str 1',
    'x: !custom foo','<<: {}','1: a','[1,2]','x: .nan','x: .Inf','x: 9007199254740992',
    'x: '+ 'é'.repeat(17000),'x: '+'['.repeat(17)+'0'+']'.repeat(17)]) {
    assert.throws(()=>parseDeclaration(text),/invalid_declaration/);
  }
});
test('portable saved YAML intent has no host facts and cannot broaden selection on reuse', async () => {
  const raw = await readHost(shop);
  const declaration = await readDeclaration(example('linked'));
  const first = preparePilot(raw,declaration);
  const saved = parseDeclaration(JSON.stringify(first.save()));
  assert.equal(first.plan.providerReads,0);
  assert.ok(!JSON.stringify(saved).includes('order_1'));
  assert.deepEqual(preparePilot(raw,saved).plan,first.plan);
  assert.equal(preparePilot({...raw,selected:raw.selected.slice(1)},saved).plan.status,'missing');
  saved.intent.output.limit++;
  assert.throws(()=>preparePilot(raw,saved),/saved_digest_mismatch/);
  assert.throws(()=>preparePilot({...raw,evidence:{...raw.evidence,scope:{}}},declaration),/invalid_scope/);
});
test('actual stdio client gets typed summary and every authorized row without file arguments', async () => {
  const client = new Client({name:'checkout-smoke',version:'1'});
  const transport = new StdioClientTransport({command:process.execPath,env:{},
    args:[path('../../../bin/local-pilot.mjs'),'serve',shop,example('linked')]});
  try {
    await client.connect(transport);
    const {tools}=await client.listTools();
    assert.deepEqual(tools.map(t=>t.name).sort(),['smart_query_page','smart_query_saved']);
    const call=(name,args={})=>client.callTool({name,arguments:args});
    const summary=await call('smart_query_saved');
    assert.deepEqual(JSON.parse(summary.content[0].text),summary.structuredContent);
    assert.equal(summary.structuredContent.findings.metrics.atRiskMinor,40000);
    const page=await call('smart_query_page');
    assert.deepEqual(page.structuredContent.findings.rows.map(r=>r.ref),['o1','o5','o6','o7']);
    assert.equal((await call('smart_query_page',{fields:['order']})).isError,true);
  } finally { await client.close(); }
});
test('a native graph runs from YAML with no remote reads', async () => {
  const candidate=preparePilot(await readHost(builds),await readDeclaration(build));
  const reply=await candidate.open().tools.get('smart_query_saved').invoke({},signal);
  const f=reply.structuredContent.findings;
  assert.equal(f.providerReads,0);
  assert.equal(f.result.outcome,'observed');
  assert.equal(f.result.evidence[1].checks[0].matches,1);
});
const payment='stripe/payment_failure_triage', release='sentry/deploy_regression_report';
const config={version:1,bindScope:true,sources:[
  {id:payment,options:{live:false,paymentIntent:'pi_A'}},
  {id:release,options:sentry[release].options,connection:{region:'global'}},
]};
const deps={env:{STRIPE_SECRET_KEY:'fixture',SENTRY_AUTH_TOKEN:'fixture'},clock:()=>stripe[payment].now*1000};
const two = () => ({plan:{version:2,match:'all',steps:[
  {id:payment,checks:[{field:'failedOnly',op:'gt',value:0}]},
  {id:release,checks:[{field:'state',op:'eq',value:'observed'}]},
]}});
test('independent simulated Stripe and Sentry reads overlap and consume one session budget', async () => {
  const calls=[];
  const gate=Promise.withResolvers();
  const candidate=preparePilot(config,two(),3,{...deps,async fetchImpl(url) {
    calls.push(url.hostname);
    if (url.hostname==='sentry.io') gate.resolve();
    else {
      assert.equal(url.hostname,'api.stripe.com');
      await gate.promise;
    }
    const source=url.hostname==='sentry.io'?sentry[release]:stripe[payment];
    const {body,headers}=await source.mock({path:url.pathname,query:Object.fromEntries(url.searchParams)});
    return Response.json(body,{headers});
  }});
  assert.equal(calls.length,0);
  const tool=candidate.open().tools.get('smart_query_saved');
  const timer=setTimeout(()=>gate.reject(Error('serialized')),5000);
  try {
    const reply=await tool.invoke({},signal);
    assert.equal(reply.isError,undefined,JSON.stringify(reply.content));
    const f=reply.structuredContent.findings;
    assert.equal(f.providerReads,3);
    assert.deepEqual(f.collected,[payment,release]);
    assert.equal(f.remainingReads,0);
    assert.equal((await tool.invoke({},signal)).isError,true);
    assert.equal(calls.length,3);
  } finally { clearTimeout(timer); }
});
test('false prerequisite suppresses the dependent provider before its first read',async()=>{
  const query=two();
  query.plan.steps[1].dependsOn=[payment];
  const calls=[];
  const host=preparePilot(config,query,3,{...deps,async fetchImpl(url) {
    calls.push(url.hostname);
    const {body,headers}=await stripe[payment].mock({path:url.pathname,query:Object.fromEntries(url.searchParams)});
    return Response.json(body,{headers});
  }});
  const r=await host.open().tools.get('smart_query_saved').invoke({},signal);
  assert.deepEqual(r.structuredContent.findings.result.blocked,[{id:release,by:[payment]}]);
  assert.deepEqual(calls,['api.stripe.com','api.stripe.com']);
});
test('a failed load cancels and drains its wave, and a provider is never its own sibling', async()=>{
  let drained=false;
  await assert.rejects(executeOnDemand(two(),async (id,active)=>{
    if (id===payment) throw Error('primary_failure');
    await new Promise(resolve=>active.addEventListener('abort',resolve,{once:true}));
    await Promise.resolve();
    drained=true;
    throw Error('sibling_aborted');
  },signal,{parallel:true}),/primary_failure/);
  assert.ok(drained);
  const calls=[];
  await assert.rejects(executeOnDemand(await readDeclaration(build),async id=>{
    calls.push(id); throw Error('first_read');
  },signal,{parallel:true}),/first_read/);
  assert.equal(calls.length,1);
});
test('parallel providers share the last read and never retry an exhausted budget',async()=>{
  const calls=[];
  const candidate=preparePilot(config,two(),1,{...deps,async fetchImpl(url) {
    calls.push(url.hostname);
    return Response.json({});
  }});
  const tool=candidate.open().tools.get('smart_query_saved');
  assert.equal(candidate.plan.maxProviderReads,1);
  assert.equal((await tool.invoke({},signal)).isError,true);
  assert.equal((await tool.invoke({},signal)).isError,true);
  assert.equal(calls.length,1);
});
test('discovery stays host scoped and summary-only declarations cannot open a page',async()=>{
  const raw=await readHost(shop);
  const {cards}=findCapabilities(raw,'Quais pedidos ficaram sem pagamento na nova versão?');
  assert.ok(cards.some(c=>c.id==='payment_outcome'));
  assert.ok(cards.every(c=>raw.selected.includes(c.source)));
  const intent=await readDeclaration(example('linked'));
  intent.output={view:'summary'};
  const {tools,close}=preparePilot(raw,intent).open();
  assert.deepEqual([...tools.keys()],['smart_query_saved']);
  const tool=tools.get('smart_query_saved');
  assert.equal((await tool.invoke({},signal)).structuredContent.findings.action,'review_candidate');
  close();
  assert.equal((await tool.invoke({},signal)).isError,true);
  assert.throws(()=>preparePilot({...raw,evidence:{...raw.evidence,question:'investigate_payment_failure'}},intent));
});

test('one-shot CLI passes a separate JSON input file and pairs the checkout summary with its page', async () => {
  const {execFile}=await import('node:child_process');
  const {promisify}=await import('node:util');
  const {stdout}=await promisify(execFile)(process.execPath,[
    path('../../../bin/local-pilot.mjs'),'run',path('../../../examples/recipes/checkout.host.json'),
    example('compose-thresholds'),'0','--inputs',path('../../../examples/pilot/thresholds.json'),
  ]);
  const {summary,page}=JSON.parse(stdout);
  assert.equal(summary.matchedRows,1);
  assert.equal(summary.providerReads,0);
  assert.ok(summary.reportId);
  assert.equal(page.reportId,summary.reportId);
  assert.equal(page.rows[0].p95AfterMs,720);
  assert.equal(page.hasMore,false);
});

test('plan explains invalid cross-source keys without reflecting private data or accepting the query',async()=>{
  const {execFile}=await import('node:child_process');
  const {promisify}=await import('node:util');
  const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const dir=await mkdtemp(join(tmpdir(),'pilot-key-'));
  try {
    const q=await readDeclaration(example('compose-build'));
    q.from[1].on=['privateField'];
    const file=join(dir,'query.json');
    await writeFile(file,JSON.stringify(q));
    await assert.rejects(promisify(execFile)(process.execPath,[
      path('../../../bin/local-pilot.mjs'),'plan',builds,file,
    ]),error=>{
      assert.equal(error.code,1);
      assert.doesNotMatch(error.stdout+error.stderr,/privateField|job4|store/);
      const issue=JSON.parse(error.stdout);
      assert.equal(issue.ready,false);
      assert.equal(issue.error,'unknown_key_field');
      assert.match(issue.hint,/local field paths/);
      return true;
    });
  } finally { await rm(dir,{recursive:true,force:true}); }
});
