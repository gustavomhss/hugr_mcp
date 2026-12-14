// Optional text-in / JSON-action benchmark. No model-supplied URLs, paths,
// credentials or provider options. Only the synthetic host can execute.
import { pathToFileURL } from 'node:url';
import { prompt, inspect, execute } from './authoring.mjs';
import { assess } from './authoring-score.mjs';
import { parseDeclaration } from '../../packages/runtime/providers/pilot/host/declaration.mjs';
import { museSession } from '../../packages/runtime/test/utility/muse.ts';

export async function trial(next) {
  const messages=[{role:'user',content:prompt}], actions=[];
  let run,inspections=0,attempts=0;
  function stop(reason) { return {reason,actions,inspections,attempts}; }
  for (let turn=0;turn<6;turn++) {
    const content=await next(messages);
    let action;
    try {
      action=JSON.parse(content);
      parseDeclaration(content);
    } catch { return stop('format'); }
    actions.push(action);
    if (Object.keys(action).length!==1) return stop('invalid_action');
    let reply;
    if (action.inspect && !run && inspections<3) {
      inspections++;
      try { reply=inspect(action.inspect); }
      catch { reply={error:'invalid_inspection'}; }
    } else if (action.run && inspections && !run && attempts<2) {
      attempts++;
      try {
        reply=(await execute(action.run)).reports;
        run=action.run;
      } catch {
        if (attempts===2) return stop('rejected');
        reply={error:'invalid_declaration_or_unavailable_selection'};
      }
    } else if (action.answer && run) {
      const score=await assess({run,answer:action.answer});
      return {...stop('answer'),score};
    } else return stop('out_of_order');
    messages.push({role:'assistant',content},{role:'user',content:JSON.stringify(reply)});
  }
  return stop('turn_limit');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const key=process.env.OPENROUTER_API_KEY;
  if (!key) throw Error('Set OPENROUTER_API_KEY for the optional trial');
  const usage=[];
  const result=await trial(async messages=>{
    // Each round supplies the complete public conversation. No scoring data.
    const {chat,routes}=museSession(async payload=>{
      const {tools,...request}=payload;
      const response=await fetch('https://openrouter.ai/api/v1/chat/completions',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(120000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
        body:JSON.stringify({...request,provider:{...request.provider,only:['meta']}}),
      });
      if (!response.ok) throw Error('OpenRouter HTTP '+response.status);
      return response.json();
    },2048);
    const start=performance.now();
    const reply=await chat({messages,tools:[]});
    usage.push({...routes[0],inputTokens:reply.prompt_eval_count,outputTokens:reply.eval_count,
      elapsedMs:Math.round(performance.now()-start),finish:reply.done_reason});
    return reply.done_reason==='stop'?reply.message.content:'';
  });
  console.log(JSON.stringify({...result,usage},null,2));
}
