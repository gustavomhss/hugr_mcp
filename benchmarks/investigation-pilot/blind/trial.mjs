import {readFileSync} from 'node:fs';
import {isDeepStrictEqual as same} from 'node:util';
import {authoringSchema} from '../../../packages/runtime/providers/pilot/host/authoring.mjs';
import {preparePilot,authoringSelection} from '../../../packages/runtime/providers/pilot/host/registry.mjs';
import {parseDeclaration} from '../../../packages/runtime/providers/pilot/host/declaration.mjs';
import {historicalCatalogEntry as catalogEntry} from '../../../packages/runtime/providers/pilot/catalog/diagnostics.mjs';
import {compilerIssue} from '../../../packages/runtime/providers/pilot/planner/diagnostics.mjs';
import {hash,observe,replay} from './session.mjs';

const guide=name=>readFileSync(new URL('../../../skills/hugr-'+name+'/SKILL.md',import.meta.url),'utf8');
const base=c=>c.fixture(c.variants[0]);

export function authorPrompt(c,guided,fieldContext=false) {
  const {host}=base(c);
  const selected=authoringSelection(host);
  const op=selected.entity?'correlate':'compose';
  const schema=authoringSchema(host,op,{historical:true});
  const fields=selected.sources?.map(id=>{
    const {fields,allowedValues,nullableFields,fieldNotes}=catalogEntry(id);
    if(fieldContext) return {source:id,fields,allowedValues,nullableFields,fieldNotes};
    return {source:id,fields,allowedValues};
  });
  return [
    'Write a reusable HuGR query for this operator. Return only the declaration as one JSON object. Do not answer the question yet. The host binds accounts and diagnostic arguments. Follow the public schema and project the evidence needed to decide.',
    c.question,
    'Declaration schema '+JSON.stringify(schema),
    ...(fields?['Public answer fields '+JSON.stringify(fields)]:[]),
    ...(guided?[guide(op==='correlate'?'compose-correlation':'compose-query')]:[]),
  ].join('\n');
}

export function executionPrompt(c,guided) {
  return [
    'Execute the saved query on the synthetic snapshot using the available MCP tools. Make exactly one tool call per turn until you have read the summary and all matching rows. Finish with just one JSON object with keys decision, count, refs, value. Report refs in ascending order. Do not invent missing evidence.',
    c.question,'Use these saved-query inputs '+JSON.stringify(base(c).args??{}),
    ...(guided?[guide('run-query')]:[]),
  ].join('\n');
}

export async function author(c,guided,request,fieldContext=false) {
  const prompt=authorPrompt(c,guided,fieldContext);
  const trials=[];
  let content=prompt;
  for(let i=0;i<2;i++) {
    const reply=await request([{role:'user',content}],[]);
    const text=reply.message.content;
    const trial={promptHash:hash(content),finish:reply.done_reason};
    trials.push(trial);
    if(reply.done_reason!=='stop') return {trials,error:'author_'+reply.done_reason};
    trial.text=text;
    try {
      const {host,reads,deps}=base(c);
      const declaration=parseDeclaration(text);
      if(!['compose','correlate'].includes(declaration.operation)) throw Error('unexpected_operation');
      const prepared=preparePilot(host,declaration,reads,deps);
      if(prepared.plan.ready&&prepared.save) {
        const saved=prepared.save();
        return {trials,saved,digest:hash(saved)};
      }
      trial.issue={error:'not_ready',status:prepared.plan.status??'missing'};
    } catch(error) {
      trial.issue=compilerIssue(error)??{error:'invalid_declaration',hint:'Supply a single query object conforming to the schema, without fences or prose.'};
    }
    content=prompt+'\nRejected submission '+text+'\nPublic compiler response '+JSON.stringify(trial.issue)+'\nRepair the declaration once.';
  }
  return {trials,error:'rejected'};
}

export async function execute(c,guided,saved,request) {
  return observe(base(c),saved,async({tools,observed,call,pageArgs})=>{
    const content=executionPrompt(c,guided);
    const messages=[{role:'user',content}];
    const details={promptHash:hash({content,tools}),calls:observed.calls};
    const stop=error=>({details:{...details,error},observed});
    for(let i=0;i<12;i++) {
      const {message,done_reason}=await request(messages,tools,pageArgs);
      if(done_reason!=='stop') return stop(done_reason);
      if(message.tool_calls.length>1) return stop('multiple_calls');
      if(!message.tool_calls.length) {
        try {details.answer=JSON.parse(message.content);}
        catch {details.text=message.content;return stop('answer_format');}
        return {details,observed};
      }
      const {name,arguments:args}=message.tool_calls[0].function;
      const {response,error}=await call(name,args);
      if(error) return stop(error);
      messages.push(message,{role:'tool',tool_name:name,content:JSON.stringify(response)});
    }
    return stop('turn_limit');
  });
}

export function evaluate(c,variant,observed,saved,check) {
  const {summary,rows,complete}=observed;
  return !!(summary&&complete&&check(c.id,variant,summary,rows,saved));
}

export async function assess(c,check,saved,execution) {
  const exact=same(execution.details.answer,c.expected(c.variants[0]));
  const evidence=!execution.details.error&&evaluate(c,c.variants[0],execution.observed,saved,check);
  const replays=[];
  for(const variant of c.variants) {
    try {
      const o=await replay(c.fixture(variant),saved);
      replays.push({variant,pass:evaluate(c,variant,o,saved,check),pages:o.calls.length-1,rows:o.rows.length});
    } catch {
      replays.push({variant,pass:false,error:'replay_failed'});
    }
  }
  return {exact,evidence,replays,pass:exact&&evidence&&replays.every(r=>r.pass)};
}
