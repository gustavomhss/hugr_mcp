// Optional text-in / JSON-action benchmark. No model-supplied URLs, paths,
// credentials or provider options. Only the synthetic host can execute.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { prompt, inspect, execute, suggestions } from './authoring.mjs';
import { assess } from './authoring-score.mjs';
import { projectionIssue } from '../../packages/runtime/providers/pilot/planner/compose.mjs';
import { parseDeclaration } from '../../packages/runtime/providers/pilot/host/declaration.mjs';
import { museSession } from '../../packages/runtime/test/utility/muse.ts';

export async function trial(next,{contracts=false,feedback=false}={}) {
  const messages=[{role:'user',content:prompt}], actions=[];
  let run,inspections=0,attempts=0;
  function stop(reason) { return {reason,actions,inspections,attempts}; }
  for (let turn=0;turn<6;turn++) {
    const content=await next(messages);
    let action;
    try {
      action=JSON.parse(content);
      parseDeclaration(content);
    } catch { return {...stop('format'),rejectedText:content}; }
    actions.push(action);
    if (Object.keys(action).length!==1) return stop('invalid_action');
    let reply;
    if (action.inspect && !run && inspections<3) {
      inspections++;
      try { reply=inspect(action.inspect,contracts); }
      catch { reply={error:'invalid_inspection'}; }
    } else if (action.run && inspections && !run && attempts<2) {
      attempts++;
      try {
        reply=(await execute(action.run)).reports;
        run=action.run;
      } catch (error) {
        if (attempts===2) return stop('rejected');
        reply=(feedback?projectionIssue(error):undefined)??{error:'invalid_declaration_or_unavailable_selection'};
      }
    } else if (action.answer && run) {
      const score=await assess({run,answer:action.answer});
      return {...stop('answer'),score};
    } else return stop('out_of_order');
    messages.push({role:'assistant',content},{role:'user',content:JSON.stringify(reply)});
  }
  return stop('turn_limit');
}

// The native arm changes the action transport only. Each tool accepts
// exactly the same action object that the text arm submits to trial().
const strings={type:'array',items:{type:'string'}};
const actions={
  inspect:{...strings,minItems:1,maxItems:6},
  run:{type:'object',additionalProperties:true},
  answer:{type:'object',properties:{at3:strings,at6:strings,monitorMinutes:{type:'number'},
    monitorCauseProven:{type:'boolean'}},required:['at3','at6','monitorMinutes','monitorCauseProven'],
    additionalProperties:false},
};
const tools=Object.entries(actions).map(([name,schema])=>({type:'function',function:{
  name,description:'Submit the '+name+' action described in the question.',
  parameters:{type:'object',properties:{[name]:schema},required:[name],additionalProperties:false},
}}));
// Compare the same trial with the public authoring instructions. Keep all
// worked examples, host data, evaluator files and answers outside the prompt.
const skillURL=new URL('../../skills/hugr-compose-query/SKILL.md',import.meta.url);
export function nativeActions(request,ranked=false,withSkill=false) {
  let previous;
  return async messages=>{
    // museSession retains the original native messages and tool call IDs.
    // Align the public history by length and append the single new result.
    let history;
    if (previous) {
      history=[...messages.slice(0,-1),{role:'tool',tool_name:previous,content:messages.at(-1).content}];
    } else {
      let content=prompt.replace('Respond with exactly one JSON object each turn.',
        'Each turn call exactly one tool with the corresponding JSON action object as its arguments.');
      if (ranked) content+='\nCatalog search matches for the question (unverified): '+JSON.stringify(suggestions());
      if (withSkill) content+='\nUsage skill\n'+readFileSync(skillURL,'utf8');
      history=[{role:'user',content}];
    }
    const reply=await request(history,tools);
    const calls=reply.message.tool_calls;
    if (reply.done_reason!=='stop'||calls.length!==1) return '';
    const {name,arguments:args}=calls[0].function;
    if (!Object.hasOwn(actions,name) || !args || !Object.hasOwn(args,name)) return '';
    previous=name;
    return JSON.stringify(args);
  };
}

export function museRequest(native,limit=2048) {
  const key=process.env.OPENROUTER_API_KEY;
  if (!key) throw Error('Set OPENROUTER_API_KEY for the optional trial');
  const usage=[];
  const session=()=>museSession(async payload=>{
    const {tools,...request}=payload;
    if (native) request.tools=tools;
    const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
      body:JSON.stringify({...request,provider:{...request.provider,only:['meta']}}),
    });
    if (!response.ok) throw Error('OpenRouter HTTP '+response.status);
    return response.json();
  },limit);
  const shared=native?session():null;
  async function request(messages,tools) {
    const {chat,routes}=shared??session();
    const start=performance.now();
    const reply=await chat({messages,tools});
    usage.push({...routes.at(-1),inputTokens:reply.prompt_eval_count,outputTokens:reply.eval_count,
      elapsedMs:Math.round(performance.now()-start),finish:reply.done_reason});
    return reply;
  }
  return {request,usage};
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const modes=['text','native','ranked','contracts','feedback','skill'];
  const mode=process.argv[2]?.slice(2)??'text';
  if (process.argv.length>3 || (process.argv[2] && !process.argv[2].startsWith('--')) || !modes.includes(mode))
    throw Error('Expected --text, --native, --ranked, --contracts, --feedback or --skill');
  const level=modes.indexOf(mode);
  const native=level>=1,ranked=level>=2;
  const {request,usage}=museRequest(native);
  const result=await trial(native?nativeActions(request,ranked,mode==='skill'):async messages=>{
    const reply=await request(messages,[]);
    return reply.done_reason==='stop'?reply.message.content:'';
  },{contracts:level>=3,feedback:level>=4});
  console.log(JSON.stringify({transport:mode,...result,usage},null,2));
}
