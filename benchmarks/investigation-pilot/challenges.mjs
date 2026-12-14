// Evaluator-only adversarial variations on the frozen checkout seam.
import {checkout} from './cases.mjs';
import {bytes,inspectReport} from './evaluation.mjs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
const question='investigate_deployment_regression';
const input=()=>({question,...checkout()});
function capture(x,minor,at){const o=x.orders[0];x.attempts.push({ref:'new-capture',order:o.order,at,state:'captured',amountMinor:minor,currency:o.currency,issuer:'i0'});}
export function challenges(){
 const changed=input();for(const r of changed.requests.slice(1500))r.revision='r0';
 const late=input();capture(late,10000,late.scope.cutoff+1);
 const partial=input();capture(partial,5000,partial.scope.cutoff);
 const mixed=input();mixed.requests.push({...mixed.requests[0],ref:'other-request',revision:'r1'});
 const duplicate=input();duplicate.attempts.push({...duplicate.attempts[0]});
 const absent=input();absent.attempts=[];absent.scope.complete.attempts=false;
 return [
  {id:'changed-denominators',input:changed,metrics:{failedOnly:30,recovered:70,candidateFailed:27,baselineFailed:3,excessOrders:26}},
  {id:'late-capture',input:late,metrics:{failedOnly:30,recovered:70,atRiskMinor:300000}},
  {id:'partial-capture',input:partial,metrics:{failedOnly:29,recovered:70,unresolved:1}},
  {id:'crossed-revisions',input:mixed,metrics:{failedOnly:30,excessOrders:null}},
  {id:'duplicate-reference',input:duplicate,reject:true},
  {id:'attempts-unavailable',input:absent,metrics:{failedOnly:null,atRiskMinor:null}}
 ];
}
export function reference(input){
 const {question,...data}=input, payload={question,data};const start=performance.now();
 const p=spawnSync('python3',[fileURLToPath(new URL('./reference.py',import.meta.url))],{input:JSON.stringify(payload),encoding:'utf8',timeout:60000,maxBuffer:8*1024*1024});
 if(p.status!==0)throw Error(p.error?.message||p.stderr||'script failed');
 const result=JSON.parse(p.stdout);return {result,elapsedMs:performance.now()-start,inputBytes:bytes(payload),outputBytes:bytes(result)};
}
export function check(challenge,analyze){
 let result;try{result=analyze(structuredClone(challenge.input));}catch(e){if(challenge.reject&&e instanceof TypeError)return {status:'rejected'};throw e;}
 if(challenge.reject){assert.equal(result.metrics?.failedOnly,30,'duplicate counted twice');assert.ok(result.gaps?.length,'duplicate silently accepted');}
 else for(const [k,v] of Object.entries(challenge.metrics))assert.equal(result.metrics?.[k],v,k);
 return {status:'checked',metrics:result.metrics};
}
export function scaleInput(){return {question:'investigate_payment_failure',...checkout({n:5000,a:1000,b:500})};}
export function scaleIds(){return Array.from({length:500},(_,i)=>i).concat(Array.from({length:1000},(_,i)=>5000+i)).map(i=>`o${String(i).padStart(5,'0')}`);}
// Synthetic seam only: a replacement must match the observable semantic contract.
export function compatible(a,b){return ['measure','grain','unit','clock','population'].every(k=>typeof a[k]==='string'&&a[k]===b[k])&&a.keys.every(k=>b.keys.includes(k));}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const arg=process.argv[2];
 if(arg==='reference-scale'){
  const r=reference(scaleInput());assert.equal(r.result.metrics.failedOnly,1500);assert.equal(r.result.metrics.atRiskMinor,15000000);assert.deepEqual(r.result.exceptions,scaleIds());
  console.log(JSON.stringify({...r,result:{...r.result,exceptions:r.result.exceptions.length}},null,2));
 }else{
  const {analyze,openReport}=await import(pathToFileURL(resolve(arg)));const results=[];
  for(const c of challenges()){try{results.push({id:c.id,...check(c,analyze)});}catch(e){results.push({id:c.id,failure:String(e)});}}
  try{results.push({id:'scale-10000',...inspectReport(openReport,scaleInput(),scaleIds(),{limit:100})});}catch(e){results.push({id:'scale-10000',failure:String(e)});}
  console.log(JSON.stringify(results,null,2));if(results.some(r=>r.failure))process.exitCode=1;
 }
}
