import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {contract,save} from './pilot.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {generate} from './cases.mjs';

export const policy=`A checkout release review uses synthetic BRL order logs. Count each order created in [start,end) once by its original face amount in centavos. Match only within the exact order ID. Use events through cutoff inclusive in UTC seconds. Require a candidate served request followed by a failure 1..23 seconds later, another failure 1..41 seconds after that failure, then a capture 1..67 seconds after the second failure. Other events may intervene. Any valid path qualifies, even a later retry. In addition, the whole order must have recovered by cutoff: the first failure strictly precedes the first time cumulative captured amounts reach face value. A partial capture can witness the sequence. Never count a repeated path twice. Group by route.
If any source coverage flag is false or any in-scope order has conflicting served revisions or routes through cutoff, withhold the whole result. Each order otherwise has a served request before or at the first payment. Refs and order IDs are unique within each stream except for the intended one-to-many links. There are no ties between the first failure and full recovery. Review if the total qualifying face value is at least 110000 centavos, otherwise monitor.`;
// Preserve the original checkout prompt after the live authoring guide split.
const guide=id=>readFileSync(new URL(id==='compose'?'./receipts/compose-guide.md':
  '../../../skills/hugr-run-query/SKILL.md',import.meta.url),'utf8');
export const digest=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
export const schema=`Return only one JSON object with exactly these keys: decision ("review", "monitor" or "unknown"), count (distinct qualifying orders), minor (total face value in centavos), routes (object mapping each qualifying route to its face value sum), orders (all qualifying order refs in ascending order). Withhold using "unknown" and null for all four other fields. A known empty result uses zero totals, {} and [].`;
export const authorPrompt=arm=>policy+'\n'+(arm==='sql'?
  `Write a reusable read-only SQLite SELECT. Tables scope(start,end,cutoff,candidate,complete) one row with complete = 1 iff all sources complete, orders(ref,oid,at,amountMinor), requests(ref,oid,at,revision,route), attempts(ref,oid,at,state,amountMinor). All times and amounts are integers. Payment states are failed, captured and pending. Return one row per qualifying order with exactly ref, route, amountMinor (the host computes totals and decision). Return a single all-NULL row to withhold, no rows for evaluated empty. Output only {"sql":"..."}.`:
  `Write a reusable HuGR declaration for this ordered event history. The checkout host is bound. Output ONLY a JSON declaration with question ("investigate_payment_failure" or "investigate_deployment_regression"), use (list of capability IDs from payment_outcome and release_exposure), operation, by, sequence (list of steps with from, the stream-specific filter field and optional withinSeconds), outcome, groupBy, output ({view:"rows", fields:[...],limit:1..100}). Include order refs, route and face amount for reconciliation. The engine handles coverage and conflicts. The host handles the final decision. Catalog contract: `+JSON.stringify(contract())+(arm==='guided'?'\n'+guide('compose'):''));
export function answerPrompt(arm,scope,data) {
  const context=arm==='official'?
    'Official stdio tool results from two Sentry search_logs calls (order and served, see results[].values) and Stripe list_payment_intents. Order ref = order_id. Join metadata.order_id and use metadata.event_at for payments. In this synthetic checkout requires_payment_method means failed, processing means pending, succeeded means captured for amount_received. All times UTC. Data may be out of order.':
    'HuGR saved summary and all requested pages.'+(arm==='guided'?'\n'+guide('run'):'');
  return [policy,schema,context,JSON.stringify(scope),JSON.stringify(data)].join('\n');
}
export function sqlRows(sql,evidence) {
  if(typeof sql!=='string'||!/^\s*(SELECT|WITH)\b/i.test(sql)) throw Error('expected SELECT or WITH');
  return JSON.parse(execFileSync('python3',['-I',fileURLToPath(new URL('script.py',import.meta.url))],
    {input:JSON.stringify([sql,evidence]),timeout:6000,env:{PATH:process.env.PATH},stdio:['pipe','pipe','pipe'],maxBuffer:4000000}));
}
export async function ask(prompt) {
  const {request,usage}=museRequest(false,Number(process.env.CHECKOUT_LIMIT??2048));
  const reply=await request([{role:'user',content:prompt}],[]);
  const response={promptHash:digest(prompt),usage:usage[0]};
  if(reply.done_reason!=='stop') return {...response,error:'length'};
  try {return {...response,value:JSON.parse(reply.message.content)};}
  catch {return {...response,error:'format',text:reply.message.content.slice(0,600)};}
}
export async function prepare(arm) {
  const trials=[];
  let prompt=authorPrompt(arm);
  for(let i=0;i<2;i++) {
    const response=await ask(prompt);
    trials.push(response);
    try {
      if(!response.value) throw Error('strict JSON required');
      if(arm==='sql') sqlRows(response.value.sql,generate(71));
      else save(response.value);
      return {arm,trials,valid:true};
    } catch(e) {
      const reason=e.stderr?String(e.stderr).trim().split('\n').at(-1):e.message.slice(0,200);
      response.rejection=reason;
      prompt+='\nPrevious submission: '+JSON.stringify(response.value??null)+'\nRejected: '+reason+'. Repair once.';
    }
  }
  return {arm,trials,valid:false};
}
