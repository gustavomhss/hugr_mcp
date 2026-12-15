import {readFileSync} from 'node:fs';
import {bindPilot} from '../../../packages/runtime/providers/pilot/host/index.mjs';
import {savedWorkspace} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {withTools} from '../autonomous/session.mjs';
import {normalize} from '../checkout/pilot.mjs';
import {batch} from './batch.mjs';
import {stress,snapshot,question} from './cases.mjs';
import {combine} from './dense.mjs';
import {script} from './script.mjs';

const selected=['stripe/payment_failure_triage','sentry/deploy_regression_report'];
const author=bindPilot({selected,deferred:true});
const load=name=>readFileSync(new URL(name,import.meta.url),'utf8').trim().split('\n').map(line=>JSON.parse(line));
export const records=load('./captures.jsonl');
export const exportsData=load('./dense.jsonl');
export function data(id){
  if(stress[id]){
    const evidence=combine(exportsData.map(r=>normalize(r,batch('coast').scope)));
    return {raw:{partitions:exportsData.map(({order,served,payments})=>({order,served,payments}))},evidence};
  }
  const raw=records.find(x=>x.id===snapshot(id));
  const evidence=normalize(raw,batch(raw.id).scope);
  return {raw,evidence};
}

export function saved({revision,middle,windows:[a,b,c]},limit=1){
  return author.save({question:'investigate_payment_failure',use:['payment_outcome','release_exposure'],
    operation:'correlate',by:'order',sequence:[{from:'requests',revision},
      {from:'attempts',state:'failed',withinSeconds:a},{from:'attempts',state:middle,withinSeconds:b},
      {from:'attempts',state:'captured',withinSeconds:c}],
    outcome:'recovered',groupBy:'route',output:{view:'rows',fields:['ref','route','amountMinor','trace'],limit}});
}
function catalog(limit){
  const plans=[];
  for(const a of [11,12,13,14])for(const b of [26,28,29,30])for(const c of [59,61,62])
    for(const revision of ['candidate','baseline'])for(const middle of ['failed','pending'])
      plans.push(saved({revision,middle,windows:[a,b,c]},limit));
  return plans;
}
export const plans=catalog(1);
let wide;
export const widePlans=()=>wide??=catalog(25);

export function prompt(arm,id){
  const {raw:{order,served,payments,partitions},evidence}=data(id);
  const q=question(id,evidence.scope);
  if(arm!=='official')return q;
  return q+' Os resultados completos já foram coletados. Logs em results[].values. Cruze order_id com metadata.order_id e use metadata.event_at para o instante da tentativa. Neste lote sintético cada intento é uma observação imutável. requires_payment_method significa falha, processing significa pendente e succeeded significa captura de amount_received centavos. '+JSON.stringify(partitions??{order,served,payments});
}

function program(evidence){
  const properties={revision:{type:'string',enum:['candidate','baseline']},
    middle:{type:'string',enum:['failed','pending']},
    windows:{type:'array',items:{type:'integer',minimum:1},minItems:3,maxItems:3}};
  const name='run_script';
  const descriptor={name,description:'Run a reusable recovered-order script. Served revision, failed, middle state, captured. Supply three consecutive maximum gaps in seconds. One original face value per order grouped by route. Withhold on incomplete or conflicting attribution.',
    inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false}};
  const tool={descriptor,async invoke(args){
    const result=script(evidence,args);
    return {content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result};
  }};
  return {tools:new Map([[name,tool]]),close(){}};
}

export function session(arm,id,fn){
  const {evidence}=data(id);
  if(arm==='official')return fn({author:{},tools:[],call:async()=>({error:'no_tools'})});
  const host=arm==='script'?program(evidence):savedWorkspace({host:{selected,evidence},reads:0},arm==='wide'?widePlans():plans);
  return withTools(host,fn,{current:true});
}
