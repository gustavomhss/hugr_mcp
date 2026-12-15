import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {discovery} from './legacy.mjs';
import {savedLibrary} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {conversation} from '../autonomous/run.mjs';
import {guides,withTools} from '../autonomous/session.mjs';
import {pool} from './pool.mjs';
import {questions} from './questions.mjs';

export function session(mode,plans,fn) {
  const f=pool(['shift','tie','partial'].includes(mode)?mode:'base');
  const host=mode==='author'?discovery(new Map([['workspace',f]]),guides):savedLibrary(f,plans,{completion:false});
  return withTools(host,fn,{current:true});
}

export async function attempt(question,mode,plans,client,checkpoint=()=>{}) {
  let saved;
  const result=await conversation(question,client,checkpoint,fn=>session(mode,plans,async api=>{
    const result=await fn(api);
    saved=api.author.accepted?.saved;
    return result;
  }));
  return {saved,result};
}

export const batches={author:Object.keys(questions),clean:Object.keys(questions),shift:Object.keys(questions),
  tie:['pressure'],partial:['conflicts']};
export const promptFor=(id,mode)=>questions[id][mode]??questions[id].clean;
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const dir=process.argv[2];
  mkdirSync(dir);
  const plans=[];
  let last=0;
  for(const [mode,ids] of Object.entries(batches)) for(const id of ids) {
    const {usage,request}=museRequest(true,8192);
    const save=result=>writeFileSync(dir+'/'+id+'-'+mode+'.json',JSON.stringify(result,null,2)+'\n');
    const {result,saved}=await attempt(promptFor(id,mode),mode,plans,{usage,async request(...args){
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save);
    save(result);
    if(mode==='author'&&saved) plans.push(structuredClone(saved));
    console.log(id,mode,result.stop,result.turns.length,plans.length);
  }
}
