import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseDeclaration} from './declaration.mjs';
import {preparePilot} from './registry.mjs';
import {examples} from '../../sentry.examples.mjs';
import {savedLibrary} from './discovery.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const plan=name=>parseDeclaration(read('../planner/examples/compose-'+name+'.yaml'));
const signal=new AbortController().signal;
const call=async(library,name,args={})=>(await library.tools.get(name).invoke(args,signal)).structuredContent;
const open=(library,digest)=>call(library,'open_saved',{digest});

function fixture() {
  const host=JSON.parse(read('../../../examples/build-growth.json'));
  host.measurements=JSON.parse(read('../../../examples/recipes/portable.host.json')).measurements;
  const paid=preparePilot(host,plan('paid')).save();
  const build=preparePilot(host,plan('build')).save();
  return {host,paid,build};
}

test('an ambiguous first digest cannot fall through to an unrelated, executable plan',async()=>{
  const {host,paid,build}=fixture();
  delete host.measurements.payments.prefer;
  let checks=0;
  const args={host,reads:0,deps:{clock:()=>{checks++;return 1700000400000;}}};
  const library=savedLibrary(args,[paid,build]);
  try {
    assert.equal((await call(library,'list_saved')).queries.length,2);
    assert.equal(checks,0);
    const [first,second,retry]=await Promise.all([
      open(library,paid.digest),open(library,build.digest),open(library,paid.digest),
    ]);
    assert.equal(first.error,'unavailable_plan');
    assert.equal(first.digest,paid.digest);
    assert.equal(first.terminal,true);
    assert.deepEqual(first.issues,[{source:paid.intent.from[0].source,reason:'ambiguous_provider'}]);
    assert.deepEqual(first,second);
    assert.deepEqual(first,retry);
    assert.deepEqual((await call(library,'list_saved')).queries.map(q=>q.digest),[paid.digest]);
    first.issues.length=0;
    host.measurements.payments.prefer='stripe';
    assert.deepEqual(await open(library,paid.digest),retry);
    assert.deepEqual(await open(library,build.digest),retry);
    assert.equal(checks,1);
    assert.equal(library.accepted,undefined);
    assert.deepEqual([...library.tools.keys()].sort(),['list_saved','open_saved']);
  } finally {library.close();}
  const fresh=savedLibrary(args,[paid,build]);
  try {
    assert.equal((await open(fresh,build.digest)).opened,true);
    const summary=await fresh.accepted.session.tools.get('smart_query_saved').invoke({},signal);
    assert.equal(summary.structuredContent.findings.digest,build.digest);
    assert.equal(summary.structuredContent.findings.matchedRows,1);
  } finally {fresh.close();}
});

test('missing profile, incomplete providers and invalid stored declarations fail closed',async()=>{
  for(const reason of ['missing_profile','no_complete_provider','invalid_plan_or_scope']) {
    const {host,paid,build}=fixture();
    if(reason==='missing_profile') delete host.measurements.payments;
    if(reason==='no_complete_provider') {
      for(const source of Object.values(host.measurements.payments.sources)) source.coverage='partial';
    }
    if(reason==='invalid_plan_or_scope') paid.intent.limit++;
    const library=savedLibrary({host,reads:0},[paid,build]);
    try {
      const failed=await open(library,paid.digest);
      assert.equal(failed.terminal,true);
      assert.equal(failed.issues[0].reason,reason);
      assert.deepEqual(await open(library,build.digest),failed);
      assert.equal(library.accepted,undefined);
      assert.doesNotMatch(JSON.stringify(failed),/stripe\.json|order-A|bill_A|synthetic-shop/);
    } finally {library.close();}
  }
});

test('invalid arguments can be corrected before selection, and success pins a single session',async()=>{
  const {host,paid,build}=fixture();
  const library=savedLibrary({host,reads:0},[paid,build]);
  try {
    assert.equal((await open(library,'0'.repeat(64))).error,'unknown_digest');
    assert.ok((await call(library,'open_saved',{digest:paid.digest,prefer:'stripe'})).error);
    assert.ok((await open(library,'short')).error);
    assert.equal(library.accepted,undefined);
    const [first,second]=await Promise.all([open(library,build.digest),open(library,paid.digest)]);
    assert.deepEqual(first,{opened:true,digest:build.digest});
    assert.deepEqual(second,{error:'already_open',digest:build.digest});
    const bound=library.accepted;
    assert.deepEqual(await open(library,build.digest),second);
    assert.equal(library.accepted,bound);
    assert.deepEqual((await call(library,'list_saved')).queries.map(q=>q.digest),[build.digest]);
  } finally {library.close();}
  assert.deepEqual(await open(library,paid.digest),{error:'session_closed',terminal:true});
});

test('a missing source or zero read budget cannot trigger a fallback or collection',async()=>{
  const {host,build}=fixture();
  const id='sentry/alert_noise_audit';
  host.sources.push({id,options:examples[id].options,connection:{region:'global'}});
  const query=plan('build');
  query.from.push({source:id,as:'alerts'});
  query.select.duplicates='alerts.duplicateSends';
  const saved=preparePilot(host,query,1).save();
  let reads=0;
  const deps={fetchImpl:()=>{reads++;throw Error('unexpected_read');}};
  for(const issue of [{reason:'read_budget_required'},{source:id,reason:'missing_source'}]) {
    const library=savedLibrary({host,reads:0,deps},[saved,build]);
    try {
      const first=await open(library,saved.digest);
      assert.deepEqual(first.issues,[issue]);
      assert.equal(first.terminal,true);
      assert.deepEqual(await open(library,build.digest),first);
      assert.equal(library.accepted,undefined);
      assert.equal(reads,0);
    } finally {library.close();}
    if(issue.reason==='read_budget_required') host.sources.pop();
  }
});
