import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {discovery,savedLibrary} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {conversation} from '../autonomous/run.mjs';
import {guides,withTools} from '../autonomous/session.mjs';
import {mirrored as pool,nextQuestion as question,ids} from './cases.mjs';

export function session(reuse,plans,fn,{retryExpectations=true}={}){
  const f=pool(reuse);
  const host=reuse?savedLibrary(f,plans,{review:true}):
    discovery(new Map([['workspace',f]]),guides,{review:true,retryExpectations});
  return withTools(host,fn,{current:true});
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const dir=process.argv[2];
  mkdirSync(dir);
  const plans=[];
  let last=0;
  for(const reuse of [false,true])for(const id of ids){
    const {usage,request}=museRequest(true,8192);
    const mode=reuse?'reuse':'author';
    const save=r=>writeFileSync(dir+'/'+id+'-'+mode+'.json',JSON.stringify(r,null,2)+'\n');
    const result=await conversation(question(id,reuse),{usage,async request(...args){
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save,fn=>session(reuse,plans,async api=>{
      const r=await fn(api);
      if(!reuse&&api.author.accepted)plans.push(structuredClone(api.author.accepted.saved));
      return r;
    }));
    save(result);
    console.log(id,mode,result.stop,result.turns.length,plans.length);
  }
}
