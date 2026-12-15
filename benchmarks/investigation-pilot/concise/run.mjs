import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {discovery,savedLibrary,composeWorkspace} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {conversation} from '../autonomous/run.mjs';
import {guides,withTools} from '../autonomous/session.mjs';
import {pool,question,ids} from './cases.mjs';

export function session(arm,reuse,plans,fn){
  const f=pool(reuse);
  const author=reuse?savedLibrary(f,plans,{review:true}):
    arm==='workspace'?composeWorkspace(f,guides):discovery(new Map([['workspace',f]]),guides,{review:true,compact:arm==='compact'});
  return withTools(author,fn,{current:true});
}

export const arms=['standard','compact'];
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const dir=process.argv[2];
  mkdirSync(dir);
  const workspace=process.argv[3]==='--workspace';
  const libraries={standard:[],compact:[],workspace:[]};
  let last=0;
  for(const reuse of [false,true])for(const id of ids)for(const arm of workspace?['workspace']:id===ids[0]?arms:arms.toReversed()){
    const plans=libraries[arm];
    const mode=reuse?'reuse':'author';
    const {request,usage}=museRequest(true,8192);
    const save=r=>writeFileSync(dir+'/'+arm+'-'+id+'-'+mode+'.json',JSON.stringify(r,null,2)+'\n');
    const result=await conversation(question(id,reuse),{usage,async request(...args){
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save,fn=>session(arm,reuse,plans,async api=>{
      const r=await fn(api);
      if(!reuse&&api.author.accepted)plans.push(structuredClone(api.author.accepted.saved));
      return r;
    }));
    save(result);
    console.log(arm,id,mode,result.stop,result.turns.length,plans.length);
  }
}
