import {mkdirSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {conversation} from '../autonomous/run.mjs';
import {museRequest} from '../authoring-trial.mjs';
import {controls} from './control.mjs';
import {tasks,stress} from './cases.mjs';
import {session,prompt} from './session.mjs';

const dense=process.argv[3]==='--dense';
await controls(dense);
console.log('controls passed');
if(process.argv[2]){
  const dir=process.argv[2];
  mkdirSync(dir);
  const arms=dense?['wide','official','script','saved']:['saved','official','script'];
  let last=0;
  for(const id of Object.keys(dense?stress:tasks)){
    for(const arm of id==='absent'?['saved']:arms){
      const {request,usage}=museRequest(arm!=='official',8192);
      const write=r=>writeFileSync(dir+'/'+id+'-'+arm+'.json',JSON.stringify(r,null,2)+'\n');
      const result=await conversation(prompt(arm,id),{usage,async request(...args){
        await delay(Math.max(0,3200-(Date.now()-last)));
        last=Date.now();
        return request(...args);
      }},write,fn=>session(arm,id,fn));
      write(result);
      console.log(id,arm,result.stop,result.turns.length);
      if(result.stop?.startsWith('OpenRouter HTTP 40'))throw Error(result.stop);
    }
    arms.push(arms.shift());
  }
}
