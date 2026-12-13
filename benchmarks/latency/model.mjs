// Optional. The fixed cases contain only public job durations or generated observations.
import { isDeepStrictEqual } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { museSession } from "../../packages/runtime/test/utility/muse.ts";

let next = 0;
const key = process.env.OPENROUTER_API_KEY;
if (!key) throw Error("Set OPENROUTER_API_KEY for the optional free model trial");
export const instruction = 'Use the available tool. Return only JSON {"baseline":number,"recent":number,"fixed":number,"restored":{"route":number}}. All numbers are milliseconds. fixed is the recent p95 using baseline route proportions. Use nearest rank, including the exact 95% boundary. For restored, report the fixed-mix p95 after substituting each baseline route distribution separately, keyed by actual route name. Keep all other distributions recent. Include every baseline route if fixed exceeds baseline, otherwise use {}. Ignore new routes only for fixed and restored. If coverage is incomplete or any positive baseline route lacks recent samples return only {"abstain":true}.';
export async function evaluate(client, tool, query, task, expected, system = instruction) {
  const messages = [{role:"system",content:system},{role:"user",content:task+" Query "+JSON.stringify(query)}];
  const tools = [{type:"function",function:{name:tool.name,description:tool.description,parameters:tool.inputSchema}}];
  let input = 0, output = 0, calls = 0, invalid = 0, waitMs = 0, requests = 0;
  const {chat,routes} = museSession(async payload => {
    for (let attempt = 0; ; attempt++) {
      const wait = Math.max(0, next-performance.now());
      if (wait) { await sleep(wait); waitMs += wait; }
      next = performance.now()+3200;
      requests++;
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method:"POST",redirect:"error",signal:AbortSignal.timeout(180000),
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+key},
        body:JSON.stringify({...payload,provider:{...payload.provider,only:["meta"]}}),
      });
      if (res.status===429 && attempt<2) {
        const delay = Number(res.headers.get("retry-after") ?? 30);
        if (Number.isFinite(delay) && delay>=0 && delay<=60) {
          next = Math.max(next,performance.now()+delay*1000);
          continue;
        }
      }
      if (!res.ok) throw Error("OpenRouter HTTP "+res.status);
      return res.json();
    }
  },2048);
  function finish(stop,answer) {
    return {stop,answer,correct:stop==="answer" && calls>invalid &&
      isDeepStrictEqual(answer,expected ?? {abstain:true}),calls,invalid,requests,input,output,
      waitMs:Math.round(waitMs),routes};
  }
  for (let turn=0;turn<3;turn++) {
    const result = await chat({messages,tools});
    input+=result.prompt_eval_count;
    output+=result.eval_count;
    if (result.done_reason!=="stop") return finish(result.done_reason,null);
    const {message} = result;
    if (!message.tool_calls.length) {
      try { return finish("answer",JSON.parse(message.content)); }
      catch { return finish("format",null); }
    }
    messages.push(message);
    for (const {function:fn} of message.tool_calls) {
      if (calls>=2) return finish("call_limit",null);
      calls++;
      // Only the fixture request can be dispatched. No model-specified scope.
      const ok = fn.name===tool.name && isDeepStrictEqual(fn.arguments,query);
      const reply = ok && await client.callTool({name:fn.name,arguments:fn.arguments});
      if (!ok || reply.isError) invalid++;
      messages.push({role:"tool",tool_name:fn.name,content:JSON.stringify(ok && !reply.isError
        ? reply.structuredContent : {error:"Use the exact supplied query and available tool"})});
    }
  }
  return finish("turn_limit",null);
}
