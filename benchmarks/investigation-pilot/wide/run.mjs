import {mkdirSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {savedLibrary} from '../../../packages/runtime/providers/pilot/host/discovery.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {conversation} from '../autonomous/run.mjs';
import {connect,withTools} from '../autonomous/session.mjs';
import {questions,tie} from './questions.mjs';
import {pool} from './pool.mjs';

export function session(mode,library,fn) {
  const f=pool(mode==='clean'?'base':mode==='author'?'base':mode);
  return mode==='author'?connect(new Map([['workspace',f]]),fn):withTools(savedLibrary(f,library),fn);
}

export async function attempt(question,mode,library,client,checkpoint=()=>{}) {
  let saved;
  const result=await conversation(question,client,checkpoint,fn=>session(mode,library,async api=>{
    const result=await fn(api);
    saved=api.author.accepted?.saved;
    return result;
  }));
  return {result,saved};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const dir=process.argv[2];
  mkdirSync(dir);
  const library=[];
  let last=0;
  for(const mode of ['author','clean','shift','tie']) for(const [id,task] of Object.entries(questions)) {
    if(mode==='tie'&&id!=='pulse') continue;
    const {request,usage}=museRequest(true,8192);
    const save=r=>writeFileSync(dir+'/'+id+'-'+mode+'.json',JSON.stringify(r,null,2)+'\n');
    const {result,saved}=await attempt(mode==='tie'?tie:task[mode],mode,library,{usage,async request(...args) {
      await delay(Math.max(0,3200-(Date.now()-last)));
      last=Date.now();
      return request(...args);
    }},save);
    save(result);
    if(mode==='author'&&saved) library.push(structuredClone(saved));
    console.log(id,mode,result.stop,result.turns.length,library.length);
  }
}
