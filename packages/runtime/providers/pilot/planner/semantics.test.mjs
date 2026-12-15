import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tasks} from '../../tasks/stripe.examples.mjs';
import {catalogEntry,historicalCatalogEntry} from '../catalog/diagnostics.mjs';
import {portable} from '../catalog/portable.mjs';
import {preparePilot} from '../host/registry.mjs';
import {compileProjection,historicalProjection} from './compose.mjs';
import {compilerIssue} from './diagnostics.mjs';

const price='stripe/price_migration_verifier',balance='stripe/balance_fund_flow_reconciliation';
const guard=value=>({field:'currency',op:'eq',value});
const query=value=>({operation:'compose',limit:1,from:[
  {source:price,as:'billing',require:[guard(value)]},
  {source:balance,as:'ledger',require:[guard('usd')]},
],select:{currency:'billing.currency',price:'billing.price',balance:'ledger.opening.balanceMinor'}});

test('catalog publishes casing for exact, nullable and union currency fields',()=>{
  const {sources,capabilities}=catalogEntry();
  const ids=sources.filter(id=>catalogEntry(id).fields.currency);
  assert.equal(ids.length,10);
  for(const id of ids) {
    const entry=catalogEntry(id);
    const lower=id.startsWith('stripe/');
    assert.equal(entry.currencyFormat,lower?'lowercase':'uppercase');
    assert.match(entry.fieldNotes.currency,lower?/usd/:/USD/);
    const intent=query(lower?'USD':'usd');
    intent.from[0].source=id;
    delete intent.select.price;
    const {saved}=compileProjection(intent);
    assert.equal(saved.intent.from[0].require[0].value,lower?'usd':'USD');
  }
  for(const id of capabilities) {
    const info=catalogEntry(id);
    assert.match(info.fieldNotes.synthetic,/production environment/);
    if(info.fields.environment) assert.match(info.fieldNotes.environment,/synthetic/);
    if(info.fields.currency) assert.equal(info.currencyFormat,info.profile==='focus'?'uppercase':'BRL');
    assert.deepEqual(historicalCatalogEntry(id),portable.get(id));
    assert.equal(portable.get(id).fieldNotes,undefined);
  }
});

test('a literal gets canonicalized before saving, no other string changes, and existing pins remain immutable',()=>{
  const q=query('UsD');
  q.from[0].where=[guard('uSD'),{field:'price',op:'eq',value:'USD'}];
  const {saved,steps}=compileProjection(q);
  assert.equal(q.from[0].require[0].value,'UsD');
  assert.deepEqual(steps[0].where.map(p=>p.value),['usd','USD']);
  assert.equal(steps[0].require[0].value,'usd');
  assert.deepEqual(compileProjection(saved).saved,saved);
  const old=historicalProjection(q).saved;
  assert.notEqual(old.digest,saved.digest);
  assert.equal(old.contracts,saved.contracts);
  assert.deepEqual(compileProjection(old).saved,old);
  old.intent.from[0].require[0].value='usd';
  assert.throws(()=>compileProjection(old),/saved_digest_mismatch/);
});

test('the same query guards synthetic Stripe reports by currency without widening the guard',async()=>{
  const host={version:1,sources:[price,balance].map(id=>({id,options:structuredClone(tasks[id].options)}))};
  const run=async raw=>{
    const prepared=preparePilot(host,raw,0,{clock:()=>1700000000000});
    const session=prepared.open();
    try {
      const response=await session.tools.get('smart_query_saved').invoke({},new AbortController().signal);
      assert.equal(response.isError,undefined);
      return response.structuredContent.findings;
    } finally { session.close(); }
  };
  const original=query('USD');
  const old=await run(historicalProjection(original).saved);
  assert.equal(old.status,'inconclusive');
  assert.deepEqual(old.gaps,['billing.guard_failed']);
  const corrected=await run(original);
  assert.equal(corrected.matchedRows,1);
  assert.equal(corrected.providerReads,0);
  assert.equal((await run(query('GBP'))).status,'inconclusive');
});

test('invalid currency codes and incompatible enum references produce safe targeted hints before collection',()=>{
  const rejected=(intent,path)=>assert.throws(()=>compileProjection(intent),error=>{
    const issue=compilerIssue(error);
    assert.equal(issue.error,'invalid_currency');
    assert.equal(issue.path,path);
    assert.doesNotMatch(JSON.stringify(issue),/privateMarker/);
    return true;
  });
  for(const code of ['US',' US','privateMarker','u$d','UＳD','u5d'])
    rejected(query(code),'from[0].require[0].value');
  const dynamic=query('usd');
  dynamic.inputs={code:{type:'string',enum:['USD','eur']}};
  dynamic.from[0].where=[guard({input:'code'})];
  rejected(dynamic,'from[0].where[0].value.input');
  dynamic.inputs.code.enum=['usd','eur'];
  assert.deepEqual(compileProjection(dynamic).saved.intent,dynamic);
  const onlyBRL={operation:'compose',limit:1,from:[{as:'sales',source:'commerce.posted_brl_sales.v1',
    require:[guard('usd'),{field:'synthetic',op:'eq',value:false}]}],select:{sum:'sales.before'}};
  rejected(onlyBRL,'from[0].require[0].value');
  onlyBRL.from[0].require[0].value='brl';
  assert.deepEqual(compileProjection(onlyBRL).saved.intent.from[0].require,
    [guard('BRL'),{field:'synthetic',op:'eq',value:false}]);
});
