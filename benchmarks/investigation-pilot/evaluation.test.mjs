import test from 'node:test';
import assert from 'node:assert/strict';
import {cases,participant,checkout,mockReads} from './cases.mjs';
import {oracle} from './oracle.mjs';
import {runReference,score,validateLog,compare,amortize,bytes,inspectReport} from './evaluation.mjs';
const all=cases();
for(const c of all)test('independent SQL/Python reference '+c.id,()=>{const log=runReference(c);assert.equal(validateLog(log).result.pass,true,JSON.stringify(validateLog(log)));});
test('participant never receives case ID or oracle',()=>{const p=participant(all[0]);assert.deepEqual(Object.keys(p),['question','prompt','data']);assert.equal(p.data.orders.length,2000);assert.ok(!JSON.stringify(p).includes('review_candidate'));});
test('wrong decisions, false certainty, missed amount and duplicated identity fail',()=>{
 const e=runReference(all[0]).result;assert.equal(score(all[0],{...e,decision:'review_issuer'}).pass,false);
 assert.equal(score(all[2],{...oracle['03'],metrics:{...oracle['03'].metrics,excessOrders:24}}).falseCertainty,true);
 assert.equal(score(all[0],{...e,metrics:{...e.metrics,atRiskMinor:0}}).pass,false);
 assert.equal(score(all[0],{...e,exceptions:[...e.exceptions.slice(1),e.exceptions[1]]}).pass,false);
 assert.equal(score(all[5],{...oracle['06'],status:'observed'}).pass,false);
});
test('logs cannot compare mismatched data, budget or failures',()=>{
 const log=runReference(all[0]);assert.throws(()=>validateLog({...log,inputHash:'wrong'}));assert.throws(()=>validateLog({...log,measure:{...log.measure,calls:101}}));
 assert.equal(compare([log,{...log,method:'composed',budget:{...log.budget,maxCalls:99}}]).length,2);
 assert.equal(compare([log,{...log,method:'composed',result:{...log.result,decision:'wrong'}}])[0].comparable,false);
});
test('equal amortization and unknown cost',()=>{assert.equal(amortize({setup:10,discovery:2,authoring:20,maintenance:3,recurring:4,failures:5},10),8);assert.equal(amortize({setup:null,discovery:2,authoring:20,maintenance:3,recurring:4,failures:5},10),null);});
test('UTF-8 is not characters or tokens',()=>assert.equal(bytes('é'),4));
test('independent and dependent host reads; only final summary leaves host',async()=>{
 let release;const ready=new Promise(r=>release=r), calls=[];
 const published=[]; const p=mockReads(async(name,args)=>{calls.push({name,args});if(name==='stripe'){await ready;return [{order:'o1'}];}if(name==='cloudflare'){release();return [];}return [{order:args.orders[0],revision:'r1'}];},x=>published.push(x));
 const local=await p;assert.deepEqual(calls,[{name:'stripe',args:{}},{name:'cloudflare',args:{}},{name:'datadog',args:{orders:['o1']}}]);
 assert.deepEqual(local,{linked:1,interruptions:0});assert.deepEqual(published,[local]);
});
test('scale fixtures remain separate and bounded',()=>{const x=checkout({n:5000,a:1000,b:500});assert.equal(x.orders.length,10000);assert.equal(x.attempts.filter(a=>a.state==='failed').length,1500);assert.throws(()=>checkout({n:10001}));});
// A test double for the checker itself; no claim about the product implementation.
function fakeReport(input,mode='good'){
 const known=input.scope.complete.attempts, ids=oracle['01'].exceptions, rows=input.orders.filter(o=>ids.includes(o.ref)).map(({ref,amountMinor,currency})=>({ref,amountMinor,currency}));
 let serial=0; const opens=()=>{const id=++serial;let closed=false,nonce=0;const cache=new Map();
  return {summary:{note:mode==='oversize'?'é'.repeat(12000):'synthetic'},close(){closed=true;},readPage({fields,limit,cursor}){
   if(closed||fields.includes('secret'))throw Error('invalid'); let offset=0;
   if(cursor){const state=cache.get(cursor);if(!state||state.fields!==JSON.stringify(fields))throw Error('invalid cursor');offset=state.offset;}
   const selected=mode==='missing'?[]:rows.slice(offset,offset+limit).map(r=>Object.fromEntries(fields.map(f=>[f,r[f]])));
   if(mode==='duplicate'&&offset>0&&selected.length)selected[0]=rows[0];
   const end=offset+selected.length; const next=selected.length&&end<rows.length?`${id}:${end}:${++nonce}`:null;
   if(next)cache.set(next,{fields:JSON.stringify(fields),offset:end});
   return {rows:selected,next,returned:selected.length,total:known?rows.length:null,complete:known};
  }};
 };return opens;
}
const input={question:all[0].question,...all[0].data};
test('page checker traverses exact rows and detects missing, duplicate and oversized results',()=>{
 const got=inspectReport(fakeReport(input),input,oracle['01'].exceptions,{limit:7});assert.equal(got.returned,30);assert.equal(got.pageCount,5);
 for(const [mode,msg] of [['missing',/missing or extra/],['duplicate',/duplicate row/],['oversize',/exceeds cap/]])assert.throws(()=>inspectReport(fakeReport(input,mode),input,oracle['01'].exceptions),msg);
});
test('partial coverage is distinct from page completion',()=>{
 const incomplete=structuredClone(input);incomplete.scope.complete.attempts=false;
 assert.equal(inspectReport(fakeReport(incomplete),incomplete,null).returned,30);
 assert.throws(()=>inspectReport(fakeReport(input),incomplete,null));
});
test('traceability and gaps are mandatory in scored answers',()=>{
 const log=runReference(all[2]);assert.equal(score(all[2],log.result).pass,true);
 assert.equal(score(all[2],{...log.result,refs:['unknown']}).traceable,false);
 assert.equal(score(all[2],{...log.result,gaps:[]}).gapCorrect,false);
});
