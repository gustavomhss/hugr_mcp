import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {cases,checkout,participant} from './cases.mjs';
import {oracle} from './oracle.mjs';

export const bytes=x=>Buffer.byteLength(JSON.stringify(x),'utf8');
export const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rawGroups=d=>d.orders?[d.orders,d.attempts,d.requests]:[d.rows];
const gapCodes={'03':'missing_revision','04':'no_candidate_traffic','06':'incomplete_attempts','12':'incomplete_history'};
const canonical=(tool,findings)=>({protocol:'hugr/observation/1',tool,findings});
export const budget={maxCalls:100,maxMs:60000,maxUsd:1};
const methods=['raw_agent_python_sql','direct_diagnostic','fixed_1_4','composed','saved_declaration','saved_script'];
const phases=['setup','discovery','authoring','recurring','maintenance','failure'];
const byId=new Map(cases().map(c=>[c.id,c]));
export function score(c,result){
  const e=oracle[c.id]; if(!e||!result||typeof result!=='object')throw new TypeError('case/result');
  const incorrect=Object.keys(e.metrics).filter(k=>result.metrics?.[k]!==e.metrics[k]);
  const falseCertainty=result.status!==e.status||incorrect.some(k=>e.metrics[k]===null&&result.metrics?.[k]!==null);
  const exceptionCorrect=e.exceptions===null?result.exceptions===null:Array.isArray(result.exceptions)&&same([...result.exceptions].sort(),[...e.exceptions].sort());
  const decisionCorrect=result.decision===e.decision;
  const groups=rawGroups(c.data), refs=result.refs;
  const traceable=Array.isArray(refs)&&refs.length>0&&refs.length<=32&&new Set(refs).size===refs.length&&refs.every(ref=>groups.some(g=>g.some(r=>r.ref===ref)))&&groups.every(g=>!g.length||g.some(r=>refs.includes(r.ref)));
  const gapCorrect=Array.isArray(result.gaps)&&(!gapCodes[c.id]||result.gaps.includes(gapCodes[c.id]));
  // Resolvable witnesses are necessary, not sufficient: semantic/counterevidence review is separate.
  return {decisionCorrect,falseCertainty,incorrect,exceptionCorrect,traceable,gapCorrect,semanticEvidenceReview:"REQUIRED",pass:decisionCorrect&&!falseCertainty&&!incorrect.length&&exceptionCorrect&&traceable&&gapCorrect};
}
export function validateLog(log){
  if(!methods.includes(log.method)||!phases.includes(log.phase)||!byId.has(log.caseId))throw new TypeError('method/phase/case');
  const c=byId.get(log.caseId); if(log.inputHash!==hash(participant(c)))throw new TypeError('input mismatch');
  for(const k of Object.keys(budget))if(!Number.isFinite(log.budget?.[k])||log.budget[k]<=0)throw new TypeError('budget');
  const fields=['elapsedMs','calls','operatorSteps','operatorMs','providerCalls','protocolBytes','modelVisibleBytes','inputTokens','outputTokens','usd','peakRssKiB'];
  for(const k of fields)if(log.measure?.[k]!==null&&(!Number.isFinite(log.measure?.[k])||log.measure[k]<0))throw new TypeError('measurement '+k);
  if(log.measure.elapsedMs>log.budget.maxMs||log.measure.calls>log.budget.maxCalls||log.measure.usd>log.budget.maxUsd)throw new RangeError('budget exceeded');
  return {caseId:log.caseId,method:log.method,phase:log.phase,inputHash:log.inputHash,budget:log.budget,measure:log.measure,result:log.result?score(c,log.result):null};
}
export function compare(logs){
  const out=logs.map(validateLog), groups=new Map();
  for(const l of out){const key=hash([l.caseId,l.inputHash,l.budget,l.phase]);const g=groups.get(key)||[];g.push(l);groups.set(key,g);}
  return [...groups.values()].map(rows=>({rows,comparable:rows.every(r=>r.result?.pass)&&new Set(rows.map(r=>r.method)).size>1&&rows.every(r=>r.measure.calls!==null&&r.measure.elapsedMs!==null&&r.measure.usd!==null)}));
}
// Same amortization for saved scripts and saved declarations. Null stays unknown.
export function amortize({setup,discovery,authoring,maintenance,recurring,failures},n){
  if(!Number.isSafeInteger(n)||n<1)throw new RangeError('runs');
  const values=[setup,discovery,authoring,maintenance,recurring,failures];
  if(values.some(x=>x===null))return null;
  if(values.some(x=>!Number.isFinite(x)||x<0))throw new TypeError('cost');
  return (setup+discovery+authoring+maintenance+failures+n*recurring)/n;
}
export function runReference(c){
  const input=participant(c), t=performance.now();
  const p=spawnSync('python3',[fileURLToPath(new URL('./reference.py',import.meta.url))],{input:JSON.stringify(input),encoding:'utf8',timeout:budget.maxMs,maxBuffer:8*1024*1024});
  if(p.status!==0)throw Error(p.error?.message||p.stderr||'reference failed');
  const result=JSON.parse(p.stdout);
  const measure={elapsedMs:performance.now()-t,calls:1,operatorSteps:null,operatorMs:null,providerCalls:0,protocolBytes:null,modelVisibleBytes:null,inputTokens:null,outputTokens:null,usd:0,peakRssKiB:result.peakRssKiB??null};
  delete result.peakRssKiB;
  return {caseId:c.id,method:'saved_script',phase:'recurring',inputHash:hash(input),budget,measure,result,localInputBytes:bytes(input),localOutputBytes:bytes(result)};
}
// Consume a real report handle, never a reimplemented mock of the pilot product.
export function inspectReport(openReport,input,expected,{limit=17}={}){
  const start=performance.now(), report=openReport(structuredClone(input));
  const fields=['ref','amountMinor','currency']; let cursor, calls=0, totalBytes=0, pageCount=0; const seen=new Set(), cursors=new Set(); const orderByRef=new Map(input.orders.map(o=>[o.ref,o]));
  const first=()=>report.readPage({fields,limit});
  let failed=false;
  try{
    assert.ok(bytes(canonical(input.question,report.summary))<=20000,'summary exceeds cap');
    let page=first(); calls++; const repeated=first(); calls++;
    for(const k of ['rows','total','returned','complete'])assert.deepEqual(repeated[k],page[k],'unstable first page '+k);
    assert.equal(repeated.next===null,page.next===null,'unstable first page boundary');
    while(true){
      pageCount++; totalBytes+=bytes(canonical(input.question,page)); assert.ok(bytes(canonical(input.question,page))<=20000,'page exceeds cap');
      assert.ok(Array.isArray(page.rows)&&page.rows.length<=limit); assert.equal(page.returned,page.rows.length);
      assert.equal(page.total,expected===null?null:expected.length); assert.equal(page.complete,expected!==null);
      for(const r of page.rows){assert.deepEqual(Object.keys(r).sort(),[...fields].sort());assert.ok(!seen.has(r.ref),'duplicate row');seen.add(r.ref);assert.ok(orderByRef.has(r.ref),'unknown exception');assert.equal(r.amountMinor,orderByRef.get(r.ref).amountMinor);assert.equal(r.currency,orderByRef.get(r.ref).currency);}
      if(page.next===null)break;
      assert.ok(typeof page.next==='string'&&page.next.length>0&&!cursors.has(page.next)&&page.rows.length>0,'invalid continuation');
      cursors.add(page.next); cursor=page.next; assert.ok(pageCount<=input.orders.length+1,'nonterminating traversal');
      assert.throws(()=>report.readPage({fields:['ref'],limit,cursor}),'projection changed');
      page=report.readPage({fields,limit,cursor});calls++;
    }
    if(expected!==null)assert.deepEqual([...seen].sort(),[...expected].sort(),'missing or extra exceptions');
    assert.throws(()=>report.readPage({fields,limit,cursor:'invalid'}));
    assert.throws(()=>report.readPage({fields:['secret'],limit}));
    const other=openReport(structuredClone(input));try{if(cursor)assert.throws(()=>other.readPage({fields,limit,cursor}),'cross-snapshot cursor');}finally{other.close();}
    return {summary:report.summary,returned:seen.size,pageCount,calls,totalCanonicalPageBytes:totalBytes,summaryBytes:bytes(canonical(input.question,report.summary)),elapsedMs:performance.now()-start,hostPeakRssKiB:process.resourceUsage().maxRSS};
  }catch(e){failed=true;throw e;}finally{report.close();if(!failed)assert.throws(()=>report.readPage({fields,limit}),'closed snapshot readable');}
}
export async function probe(module){
  const {analyze,openReport}=module; assert.equal(typeof analyze,'function');assert.equal(typeof openReport,'function');
  const out=[];
  for(const c of cases().slice(0,6)){
    const input={question:c.question,...c.data}; const e=oracle[c.id];const result=analyze(structuredClone(input));
    const metrics=Object.keys(e.metrics).filter(k=>result.metrics?.[k]!==e.metrics[k]);
    try{const pages=inspectReport(openReport,input,e.exceptions);const summaryMetrics=Object.keys(e.metrics).filter(k=>pages.summary?.metrics?.[k]!==e.metrics[k]);out.push({caseId:c.id,metrics,summaryMetrics,status:result.status,expectedStatus:e.status,pages,decisionReview:'REQUIRED'});}catch(err){out.push({caseId:c.id,metrics,status:result.status,expectedStatus:e.status,pageFailure:String(err),decisionReview:'REQUIRED'});}
  }
  const input={question:'investigate_payment_failure',...checkout({n:5000,a:1000,b:500})};
  const expected=Array.from({length:500},(_,i)=>i).concat(Array.from({length:1000},(_,i)=>5000+i)).map(i=>`o${String(i).padStart(5,'0')}`);
  try{out.push({caseId:'scale-10000',...inspectReport(openReport,input,expected,{limit:100})});}catch(err){out.push({caseId:'scale-10000',failure:String(err)});}
  return out;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [cmd,arg]=process.argv.slice(2); let out;
  if(cmd==='export'){const c=byId.get(arg);if(!c)throw Error('unknown case');out=participant(c);}
  else if(cmd==='manifest')out=[...byId.values()].map(c=>({id:c.id,question:c.question,inputHash:hash(participant(c))}));
  else if(cmd==='reference')out=[...byId.values()].map(runReference);
  else if(cmd==='score')out=compare(JSON.parse(readFileSync(arg,'utf8')));
  else if(cmd==='probe')out=await probe(await import(pathToFileURL(resolve(arg))));
  else throw Error('commands: export ID | manifest | reference | score FILE | probe MODULE');
  console.log(JSON.stringify(out,null,2));
}
