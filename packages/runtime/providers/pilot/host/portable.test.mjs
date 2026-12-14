import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { catalogEntry } from '../catalog/diagnostics.mjs';
import { parseDeclaration } from './declaration.mjs';
import { preparePilot } from './registry.mjs';

const directory=fileURLToPath(new URL('../../../examples/recipes/',import.meta.url));
const read=name=>JSON.parse(readFileSync(directory+name+'.json'));
const paid=()=>parseDeclaration(readFileSync(new URL('../planner/examples/compose-paid.yaml',import.meta.url),'utf8'));
const call=async (run,name='smart_query_saved')=>run.tools.get(name).invoke({},new AbortController().signal);
const findings=async (run,name)=>{
  const reply=await call(run,name);
  assert.equal(reply.isError,undefined,JSON.stringify(reply.content));
  return reply.structuredContent.findings;
};
async function evaluate(candidate) {
  assert.equal(candidate.plan.ready,true,JSON.stringify(candidate.plan));
  const run=candidate.open();
  try {
    const summary=await findings(run);
    const page=await findings(run,'smart_query_page');
    assert.deepEqual(await findings(run),summary);
    return {summary,page,row:page.rows[0]};
  } finally { run.close(); }
}
function measurement(key,profile) {
  const group=read(key+'.host');
  delete group.bindings;
  return {version:1,measurements:{[profile]:group}};
}
test('same saved declaration resolves one complete host-authorized source and never guesses a tie',async()=>{
  const raw=read('portable.host'),group=raw.measurements.payments;
  const first=preparePilot(raw,paid(),0,{directory});
  const saved=first.save();
  assert.doesNotMatch(JSON.stringify(saved),/stripe|abacatepay|order-A|bill_A|\.json/);
  assert.equal(first.plan.bindings[0].provider,'abacatepay');
  for (const provider of ['abacatepay','stripe']) {
    group.prefer=provider;
    const candidate=preparePilot(raw,saved,0,{directory});
    assert.equal(candidate.plan.digest,saved.digest);
    const {row,summary}=await evaluate(candidate);
    assert.equal(summary.sources[0].provider,provider);
    assert.deepEqual(row,{beforeMinor:1200,afterMinor:2300,currency:'BRL',provider,trace:{paid:null}});
  }
  delete group.prefer;
  const ambiguous=preparePilot(raw,saved);
  assert.equal(ambiguous.plan.ready,false);
  assert.equal(ambiguous.plan.issues[0].reason,'ambiguous_provider');
  group.sources.stripe.coverage='partial';
  group.sources.stripe.file='must-not-read.json';
  assert.equal((await evaluate(preparePilot(raw,saved,0,{directory}))).row.provider,'abacatepay');
  group.sources.abacatepay.coverage='partial';
  assert.equal(preparePilot(raw,saved).plan.issues[0].reason,'no_complete_provider');
  assert.equal(preparePilot({version:1,measurements:{}},saved).plan.ready,false);
});
test('FOCUS preserves billing currency and the complete two-period workload mapping',async()=>{
  const raw=measurement('cloud','focus'),group=raw.measurements.focus;
  const q=paid();
  q.from[0].source='cost.selected_resource_usage_billed.v1';
  q.select={provider:'paid.provider',unit:'paid.unit',before:'paid.before',after:'paid.after'};
  assert.throws(()=>preparePilot(raw,q),/currency_required/);
  q.from[0].require=[{field:'currency',op:'eq',value:'USD'}];
  group.prefer='aws';
  const saved=preparePilot(raw,q).save();
  for (const [provider,before,after] of [['aws',120250000,104125000],['azure',105500000,96250000]]) {
    group.prefer=provider;
    const {row}=await evaluate(preparePilot(raw,saved,0,{directory}));
    assert.deepEqual(row,{provider,before,after,unit:'microcurrency',trace:{paid:null}});
  }
  group.currency='BRL';
  assert.throws(()=>preparePilot(raw,saved),/incompatible_currency/);
  group.currency='USD';
  group.equivalentWorkloadAttested=false;
  assert.throws(()=>preparePilot(raw,saved));
});
test('seven reviewed capabilities travel across provider pairs, never by diagnostic field name',async()=>{
  const capabilities=catalogEntry().capabilities;
  assert.equal(capabilities.length,7);
  for (const source of capabilities) {
    const {profile,providers,role}=catalogEntry(source);
    if (['focus','payments'].includes(profile)) continue;
    const raw=measurement(role?'checkout':'shop',profile);
    const q={operation:'compose',from:[{as:'metric',source}],
      select:{provider:'metric.provider',before:'metric.before',after:'metric.after',unit:'metric.unit'},limit:1};
    let saved,first;
    for (const provider of providers.slice(0,2)) {
      if (role) raw.measurements.checkout.sources[role]={provider,coverage:'complete',file:'checkout/'+role+'-'+provider+'.json'};
      else raw.measurements.work.prefer=provider;
      const candidate=preparePilot(raw,saved??q,0,{directory});
      saved??=candidate.save();
      const {row,summary}=await evaluate(candidate);
      assert.equal(summary.status,'evaluated',source);
      assert.equal(row.provider,provider);
      const current=[row.before,row.after,row.unit];
      first??=current;
      assert.deepEqual(current,first,source);
      if (role==='failures') assert.ok(row.after>0 && row.after<=1);
    }
  }
  const raw=read('portable.host');
  raw.measurements.payments.sources.azure={file:'file',coverage:'complete'};
  assert.throws(()=>preparePilot(raw,paid()),/invalid_provider/);
});
test('API binding charges every read once and never retries another provider after evidence or transport failure',async()=>{
  for (const mode of ['success','partial','budget','http']) {
    const raw=read('portable.host'),g=raw.measurements.payments,requests=[];
    const now=g.asOf;
    Object.assign(g,{synthetic:false,asOf:'now',prefer:'stripe'});
    for (const key of ['stripe','abacatepay']) g.sources[key]={api:{},coverage:'complete'};
    const deps={clock:()=>now*1000,env:{STRIPE_SECRET_KEY:'synthetic'},async fetchImpl(url,opts) {
      requests.push(url.hostname);
      assert.equal(opts.method,'GET');
      if (mode==='http') return new Response('',{status:400});
      const row=read('stripe').rows.find(r=>url.pathname.endsWith('/'+r.id));
      if (mode==='partial') row.amount_refunded=1;
      return Response.json(row);
    }};
    assert.equal(preparePilot(raw,paid(),0,deps).plan.ready,false);
    const candidate=preparePilot(raw,paid(),mode==='budget'?1:2,deps);
    assert.deepEqual(requests,[]);
    if (mode==='http'||mode==='budget') {
      const run=candidate.open();
      assert.equal((await call(run)).isError,true);
      assert.equal((await call(run,'smart_query_page')).isError,true);
      assert.equal((await call(run)).isError,true);
      assert.equal(requests.length,1);
    } else {
      const {summary,page}=await evaluate(candidate);
      assert.equal(summary.providerReads,2);
      assert.equal(summary.matchedRows,mode==='success'?1:null);
      assert.equal(page.rows.length,mode==='success'?1:0);
    }
    assert.ok(requests.every(host=>host==='api.stripe.com'));
  }
});

test('one pinned checkout query covers all 16 combinations and preserves units, keys and provider receipts',async()=>{
  const q=parseDeclaration(readFileSync(new URL('../planner/examples/compose-checkout.yaml',import.meta.url),'utf8'));
  let saved,expected;
  for (let mask=0;mask<16;mask++) {
    const raw=measurement('checkout','checkout'),g=raw.measurements.checkout;
    const expectedProviders=q.from.map(({source},i)=>{
      const {role,providers}=catalogEntry(source);
      const provider=providers[(mask>>i)&1];
      g.sources[role]={provider,coverage:'complete',file:'checkout/'+role+'-'+provider+'.json'};
      return provider;
    });
    const candidate=preparePilot(raw,saved??q,0,{directory});
    saved??=candidate.save();
    const {row,summary}=await evaluate(candidate);
    assert.equal(summary.matchedRows,1);
    assert.deepEqual(summary.sources.map(s=>s.provider),expectedProviders);
    assert.deepEqual(summary.sources.map(s=>s.unit),['BRL_minor','reports','ms','failure_rate']);
    expected??=row;
    assert.deepEqual(row,expected);
    assert.equal(row.salesAfter,84000);
    assert.ok(row.p95AfterMs>row.p95BeforeMs);
    assert.equal(summary.providerReads,0);
  }
});
test('explicit host candidates choose only fully mapped orders and decline ambiguous checkout evidence',async()=>{
  const raw=read('portable.host'),g=raw.measurements.payments;
  delete g.orders[0].ids.abacatepay;
  assert.equal((await evaluate(preparePilot(raw,paid(),0,{directory}))).row.provider,'stripe');
  const checkout=measurement('checkout','checkout');
  const group=checkout.measurements.checkout, sources=group.sources;
  sources.deploy=[sources.deploy,{provider:'github',coverage:'complete',file:'checkout/deploy-github.json'}];
  const q={operation:'compose',from:[{as:'d',source:'release.success_report.v1'}],select:{total:'d.after'},limit:1};
  assert.equal(preparePilot(checkout,q).plan.issues[0].reason,'ambiguous_provider');
  group.prefer={deploy:'github'};
  assert.equal((await evaluate(preparePilot(checkout,q,0,{directory}))).summary.sources[0].provider,'github');
  group.sameCheckoutAttested=false;
  assert.throws(()=>preparePilot(checkout,q));
});
test('existing checkout host works directly, and host-only mappings never enter a saved declaration',async()=>{
  const q=parseDeclaration(readFileSync(new URL('../planner/examples/compose-checkout.yaml',import.meta.url),'utf8'));
  const candidate=preparePilot(read('checkout.host'),q,0,{directory});
  const {summary}=await evaluate(candidate);
  assert.equal(summary.matchedRows,1);
  assert.doesNotMatch(JSON.stringify([candidate.save(),summary]),/ch_A|bill_A|checkout\/|order-A/);
});
test('portable measurements and fixed diagnostics share a single paginated composition',async()=>{
  const raw=read('portable.host');
  const build=JSON.parse(readFileSync(new URL('../../../examples/build-growth.json',import.meta.url)));
  raw.sources=build.sources;
  const q=parseDeclaration(readFileSync(new URL('../planner/examples/compose-many.yaml',import.meta.url),'utf8'));
  q.from.push(paid().from[0]);
  q.select.paidContext='paid.after';
  const {summary,page}=await evaluate(preparePilot(raw,q,0,{directory}));
  assert.equal(summary.matchedRows,4);
  assert.deepEqual(summary.context,['paid']);
  assert.equal(page.rows[0].paidContext,2300);
});

test('saved four-provider thresholds compare the same checkout at different tolerances',async()=>{
  const q=parseDeclaration(readFileSync(new URL('../planner/examples/compose-thresholds.yaml',import.meta.url),'utf8'));
  const values=JSON.parse(readFileSync(new URL('../../../examples/pilot/thresholds.json',import.meta.url)));
  const raw=read('checkout.host');
  const saved=preparePilot(raw,q,0,{directory}).save();
  const run=preparePilot(raw,saved,0,{directory}).open();
  const invoke=async (args,tool='smart_query_saved')=>{
    const reply=await run.tools.get(tool).invoke(args,new AbortController().signal);
    assert.equal(reply.isError,undefined,JSON.stringify(reply.content));
    return reply.structuredContent.findings;
  };
  try {
    const first=await invoke(values);
    assert.equal(first.matchedRows,1);
    const {rows:[row]}=await invoke({reportId:first.reportId},'smart_query_page');
    assert.deepEqual([row.p95AfterMs,row.failureShareAfter,row.attemptsAfter],[720,0.2,20]);
    for (const change of [{failureShare:0.2},{latencyMs:720}]) {
      const second=await invoke({...values,...change});
      assert.equal(second.matchedRows,0);
      assert.deepEqual(second.sources.map(s=>s.sourceSha256),first.sources.map(s=>s.sourceSha256));
    }
  } finally { run.close(); }
});
