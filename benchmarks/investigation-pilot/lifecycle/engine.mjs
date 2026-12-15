import * as fourth from './fourth/cases.mjs';
import * as third from './third/cases.mjs';
import {problems} from './second/cases.mjs';
import {getQuickJS} from 'quickjs-emscripten';
import {isDeepStrictEqual as same} from 'node:util';
import {preparePilot} from '../../../packages/runtime/providers/pilot/host/registry.mjs';
import {parseDeclaration} from '../../../packages/runtime/providers/pilot/host/declaration.mjs';
import {compilerIssue} from '../../../packages/runtime/providers/pilot/planner/diagnostics.mjs';
import {withTools} from '../autonomous/session.mjs';
import {hash} from '../blind/session.mjs';
import {fields,pageSize} from './contract.mjs';
import {world,sources} from './world.mjs';
import {readings} from './acquire.mjs';

// A fresh WASM guest sees only JSON and JS built-ins. Never load a model
// response as a Node module or share a context across inputs.
export async function executeJS(text,data){
  if(Buffer.byteLength(text)>32768)throw Error('script_too_large');
  const mod=await getQuickJS();
  const vm=mod.newContext();
  try{
    vm.runtime.setMemoryLimit(16*1024*1024);
    vm.runtime.setMaxStackSize(256*1024);
    let ticks=0;
    vm.runtime.setInterruptHandler(()=>++ticks>300);
    const source='"use strict"; JSON.stringify((\n'+text+'\n)('+JSON.stringify(data)+'))';
    const r=vm.evalCode(source,'report.js');
    if(r.error){
      try{throw Error(('JS: '+vm.getString(r.error)).slice(0,240));}
      finally{r.error.dispose();}
    }
    try{
      if(vm.typeof(r.value)!=='string')throw Error('expected_json_result');
      const raw=vm.getString(r.value);
      if(Buffer.byteLength(raw)>100000)throw Error('result_too_large');
      return JSON.parse(raw);
    }finally{r.value.dispose();}
  }finally{vm.dispose();}
}

function output(id,i,rows){
  if(rows===null)return {status:'withheld'};
  const names=fields(id,i).sort();
  if(!Array.isArray(rows)||rows.length>200||rows.some(row=>!row||!same(Object.keys(row).sort(),names)))
    throw Error('expected array of rows with exact keys: '+names.join(', '));
  const pages=[];
  for(let n=0;n<rows.length;n+=pageSize(i))pages.push(rows.slice(n,n+pageSize(i)));
  return {status:'reported',pages};
}

export function artifact(arm,raw){
  const text=raw.trim().replace(/^```(?:yaml|json|js|javascript|ts|typescript)?\s*\n/i,'').replace(/\n```$/,'').trim();
  if(arm==='ts'||arm==='js')return text.replace(/;$/,'');
  const query=parseDeclaration(text);
  if(query.operation!=='compose'||query.inputs||query.contracts)throw Error('expected unpinned compose with no inputs');
  return text;
}

export async function execute(arm,id,i,v,text,pin){
  const {provider}= (await readings(id,i,v))[sources(id).at(-1)];
  if(arm==='js'){
    const rows=await executeJS(text,await readings(id,i,v));
    return {digest:hash(text),provider,output:output(id,i,rows)};
  }
  const f=world(id,i,v);
  try{
    const prepared=preparePilot(f.host,pin??(arm==='ts'?(await import('../../../sdk/compile.mjs')).compileSdk(text):parseDeclaration(text)),0,{...f.deps,inferOutput:true,inferKeys:fourth.problems.includes(id)||problems.includes(id)||third.problems.includes(id),semanticReview:fourth.problems.includes(id)||third.problems.includes(id)});
    if(!prepared.plan.ready)throw Error('not_ready '+JSON.stringify(prepared.plan.issues??prepared.plan.missing));
    const saved=prepared.save();
    if(saved.intent.limit!==pageSize(i))throw Error('page size must be '+pageSize(i));
    if(!same(Object.keys(saved.intent.select).sort(),fields(id,i).sort()))throw Error('check projected column names');
    const session=prepared.open();
    return await withTools(session,async({call})=>{
      const result=await call('smart_query_saved',{});
      if(!result.findings)throw Error(result.error??'summary_failed');
      const summary=result.findings;
      const pages=[];
      // Only the pipeline question explicitly requests a verified subset.
      const subset=id==='pipeline'&&summary.status==='partial';
      const count=subset?summary.verifiedRows:summary.matchedRows;
      if(count){
        let cursor;
        do{
          const reply=await call('smart_query_page',cursor?{cursor}:{});
          if(!reply.findings||pages.length>100)throw Error('page_failed');
          const {next,...page}=reply.findings;
          pages.push(page);
          cursor=next;
        }while(cursor);
      }
      const rows=pages.flatMap(p=>p.rows.map(({trace,...row})=>row));
      if((summary.status==='evaluated'||subset)&&rows.length!==count)throw Error('incomplete_pages');
      const receipt={summary,pages};
      return {digest:saved.digest,provider,output:output(id,i,summary.status==='evaluated'||subset?rows:null),receipt,saved};
    },{current:true});
  }finally{f.cleanup?.();}
}
export function issue(e,id){
  if(fourth.problems.includes(id)||third.problems.includes(id)||problems.includes(id))return (JSON.stringify(compilerIssue(e,{all:true}))??String(e.message)).slice(0,4096);
  return (JSON.stringify(compilerIssue(e))??String(e.message)).slice(0,450);
}
