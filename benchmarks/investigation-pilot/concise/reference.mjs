// Deterministic controls only. No model session imports these declarations.
import assert from 'node:assert/strict';
import {session} from './run.mjs';
import {savedLibrary} from "../../../packages/runtime/providers/pilot/host/discovery.mjs";
import {withTools} from "../autonomous/session.mjs";
import {pool} from "./cases.mjs";
const eq=(field,value)=>({field,op:'eq',value});
const gt=(field,value)=>({field,op:'gt',value});
const lt=(field,value)=>({field,op:'lt',value});
const complete=[eq('complete',true)];
const row=(as,source,on,where,require)=>({as,source,on:[on],...where?{where}:{},...require?{require}:{}});
export const controls={
  handover:{operation:'compose',inputs:{floor:{type:'integer',min:0,max:600}},from:[
    row('q','aws-lambda/event_source_triage','rows[].id',[eq('rows[].beforeResidual',0),eq('rows[].afterResidual',0),gt('rows[].boundaryDifference',4)]),
    row('b','vercel/build_cache_health','rows[].stage',[gt('rows[].deltaSeconds',20)]),
    row('a','vercel/artifact_storage_audit','rows[].key',[lt('rows[].delta',-80)],complete),
    row('p','pagerduty/escalation_resolver','transfers[].transfer',[eq('transfers[].state','acknowledged'),gt('transfers[].lateSeconds',{input:'floor'})],[eq('coverage','complete')]),
  ],select:{worker:'q.rows[].id',fronteira:'q.rows[].boundaryDifference',duracao:'b.rows[].deltaSeconds',bytes:'a.rows[].delta',atraso:'p.transfers[].lateSeconds'},
    output:{pageSize:12,coverage:'verified',auditKeys:true}},
  billing:{operation:'compose',from:[
    row('m','stripe/price_migration_verifier','items[].item',[eq('items[].result','wrong_subtotal'),lt('items[].differenceMinor',-29)],[eq('currency','usd')]),
    row('d','stripe/transaction_dispute_evidence_chain','verified[].transaction'),
    row('r','sentry/replay_evidence_harvest','checks[].issue',[eq('checks[].result','confirmed')]),
    row('e','vercel/edge_config_investigation','rows[].key',[eq('rows[].state','changed')],complete),
  ],select:{compra:'m.items[].item',disputa:'d.verified[].dispute',autorizacao:'d.verified[].authorization',erro:'r.checks[].error',desvio:'m.items[].differenceMinor'},
    join:{mode:'many_to_many',maxRows:7},output:{pageSize:2}},
};
export const checks={
  handover:[{metric:'q.openingChange',op:'lt',value:-4},{metric:'b.stageChange',op:'gt',value:20},{metric:'a.artifactChange',op:'lt',value:-80}],
  billing:[{metric:'m.subtotalChange',op:'lt',value:-29}],
};

export async function reference(id,reuse,cap=7){
  const declaration=structuredClone(controls[id]);
  if(declaration.join)declaration.join.maxRows=cap;
  const expect=checks[id];
  const plan=await session('compact',false,[],async({call,author})=>{
    const draft=await call('preview_query',{scope:'workspace',declaration});
    assert.ok(draft.review,JSON.stringify(draft));
    const result=await call('confirm_query',{digest:draft.review.digest,expect});
    assert.ok(result.saved,JSON.stringify(result));
    return author.accepted.saved;
  });
  return withTools(savedLibrary(pool(reuse),[plan],{review:true}),async({call})=>{
    assert.ok((await call('open_saved',{digest:plan.digest,expect})).opened);
    const actions=[];
    async function read(name,args){
      const data=await call(name,args);
      assert.ok(data.findings,JSON.stringify(data));
      actions.push({name,args,data});
      return data.findings;
    }
    const s=await read('smart_query_saved',id==='handover'?{floor:reuse?150:124}:{});
    for(const [name,count] of [['smart_query_page',s.verifiedRows??s.matchedRows],['smart_query_audit',s.auditRows]]){
      if(!count)continue;
      let cursor;
      do{
        assert.ok(actions.length<12);
        ({next:cursor}=await read(name,{...s.reportId?{reportId:s.reportId}:{},...cursor?{cursor}:{}}));
      }while(cursor);
    }
    return {plan,actions};
  },{current:true});
}
