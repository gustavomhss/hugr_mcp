import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {museRequest} from '../authoring-trial.mjs';
import {hash} from '../blind/session.mjs';
import {questions} from './questions.mjs';
import {world} from './world.mjs';
import {connect} from './session.mjs';

export async function trial(question,{request,usage},checkpoint=()=>{}) {
  return conversation(question,{request,usage},checkpoint,fn=>connect(world(),fn));
}

export async function conversation(question,{request,usage},checkpoint,session) {
  const messages=[{role:'user',content:question}];
  const result={question,turns:[],usage};
  return session(async({tools,call})=>{
    for(let i=0;i<16;i++) {
      const step={tools:hash(tools),calls:[]};
      result.turns.push(step);
      let reply;
      try { reply=await request(messages,[...tools]); }
      catch(e) {
        result.stop=/^OpenRouter HTTP \d{3}$/.test(e.message)?e.message:'transport_error';
        return result;
      }
      const {message,done_reason}=reply;
      if(done_reason!=='stop') return {...result,stop:done_reason};
      if(!message.tool_calls.length) return {...result,stop:'answer',answer:message.content};
      messages.push(message);
      for(const {function:{name,arguments:args}} of message.tool_calls) {
        const data=await call(name,args);
        const show=name==='run_script'||name==='run_saved'||name==='next_saved'||name==='find_saved'||name==='smart_query_saved'||name==='smart_query_page'||name==='smart_query_audit'||name==='save_query'||name==='revise_query'||name==='confirm_query'||name==='preview_query'||data.error;
        step.calls.push({name,args,...show?{data}:{sha256:hash(data)}});
        messages.push({role:'tool',tool_name:name,content:JSON.stringify(data)});
      }
      checkpoint(result);
    }
    return {...result,stop:'turn_limit'};
  });
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const dir=process.argv[2];
  mkdirSync(dir);
  let last=0;
  for(const [id,question] of Object.entries(questions)) {
    const {request,usage}=museRequest(true,8192);
    const save=result=>writeFileSync(dir+'/'+id+'.json',JSON.stringify(result,null,2)+'\n');
    const result=await trial(question,{usage,async request(...args) {
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save);
    save(result);
    console.log(id,result.stop,result.turns.length);
  }
}
